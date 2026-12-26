/**
 * Les cahiers dans Google Drive, derrière la même interface que l'ancien serveur : le moteur de
 * synchronisation (`lib/sync/engine.js`) ne sait pas où ils sont rangés.
 *
 * Drive n'a pas d'écriture conditionnelle. On n'écrit donc jamais PAR-DESSUS un cahier : chaque envoi
 * crée un nouveau fichier « révision » qui nomme ses ancêtres. La tête est la révision qu'aucune autre
 * ne nomme. Deux appareils qui envoient en même temps laissent deux têtes : la plus récente reste le
 * cahier, l'autre devient une « copie en conflit ». Les anciennes révisions sont effacées ensuite
 * (la précédente est gardée en secours).
 */
import { SyncError } from '../sync/engine';
import { HIDDEN } from './client';

const KINDS = { notebooks: 'nb', folders: 'fd' };
const ANCESTORS = 10;
/** Une liste Drive peut être en retard sur une écriture : on se souvient des nôtres un court moment. */
const FRESH_MS = 60_000;
/** Une image sans cahier n'est effacée qu'après ce délai (son cahier peut être en route). */
export const IMAGE_GRACE_MS = 24 * 3600_000;

export const contentHash = (value) => {
  const s = JSON.stringify(value) || '';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${h.toString(36)}-${s.length.toString(36)}`;
};

const randomId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);

const toRev = (f) => {
  const p = f.appProperties || {};
  return {
    fileId: f.id,
    sid: p.sid,
    rid: p.rid,
    anc: p.anc ? p.anc.split(',') : [],
    cu: Number(p.cu || 0),
    trashed: p.tr === '1',
    deleted: p.del === '1',
    h: p.h || '',
  };
};

/** Têtes d'un cahier, la gagnante d'abord : un contenu l'emporte sur une suppression, puis le plus récent. */
export const headsOf = (revs) => {
  const named = new Set();
  revs.forEach((r) => r.anc.forEach((a) => named.add(a)));
  return revs
    .filter((r) => !named.has(r.rid))
    .sort((a, b) => Number(a.deleted) - Number(b.deleted) || b.cu - a.cu || (a.rid < b.rid ? 1 : -1));
};

export const createDriveRepo = ({ client, local, emit = () => {}, now = Date.now, newRid = randomId }) => {
  const dirs = {}; // id des dossiers SeNote
  const written = { nb: new Map(), fd: new Map() }; // rid -> { rev, at }
  const snapshots = {}; // dernière liste par genre
  let imageFiles = null; // clé -> fichier Drive

  /* ── Où sont rangées les données techniques ─────────────────────── */

  // Dans l'espace privé si l'autorisation le permet ; sinon (ancienne connexion) sous SeNote/.
  let hidden = null;
  const canHide = async () => {
    if (hidden === null) hidden = await client.canHide();
    return hidden;
  };

  /** Fichiers techniques : les deux emplacements comptent (un ancien appareil écrit encore en visible). */
  const listData = async (props) => {
    const visible = await client.list(props);
    if (!(await canHide())) return visible;
    return [...(await client.list(props, HIDDEN)), ...visible];
  };

  /* ── Dossiers ───────────────────────────────────────────────────── */

  const folder = async (role, name, parent) => {
    if (dirs[role]) return dirs[role];
    const found = await client.list({ sn: role });
    found.sort((a, b) => String(a.createdTime).localeCompare(String(b.createdTime)));
    const file = found[0] || (await client.createFolder({ name, appProperties: { sn: role }, ...(parent ? { parents: [parent] } : {}) }));
    dirs[role] = file.id;
    return file.id;
  };
  const rootFolder = () => folder('root', 'SeNote');
  const notebooksFolder = async () => ((await canHide()) ? HIDDEN : folder('dirn', 'Cahiers', await rootFolder()));
  const imagesFolder = async () => ((await canHide()) ? HIDDEN : folder('diri', 'Images', await rootFolder()));
  const dataRoot = async () => ((await canHide()) ? HIDDEN : rootFolder());

  /** Écrit dans un dossier SeNote ; s'il a été effacé entre-temps, on le recrée et on recommence. */
  const inFolder = async (getParent, write) => {
    try {
      return await write(await getParent());
    } catch (e) {
      if (e.kind !== 'notfound') throw e;
      Object.keys(dirs).forEach((k) => delete dirs[k]);
      return write(await getParent());
    }
  };

  /* ── Révisions ───────────────────────────────────────────────────── */

  const fileName = (sn, id, value) => {
    const title = safeName(sn === 'nb' ? value?.data?.title : value?.data?.name) || (sn === 'nb' ? 'Cahier' : 'Dossier');
    return `${sn === 'nb' ? '' : 'Dossier — '}${title} (${String(id).slice(-4)}).json`;
  };

  const properties = (sn, id, { rid, anc, cu, trashed, deleted, h }) => ({
    sn,
    sid: id,
    rid,
    anc: anc.slice(0, ANCESTORS).join(','),
    cu: String(cu || 0),
    tr: trashed ? '1' : '0',
    del: deleted ? '1' : '0',
    h,
  });

  const remember = (sn, file) => {
    const rev = toRev(file);
    written[sn].set(rev.rid, { rev, at: now() });
    return rev;
  };

  /** Écrit une nouvelle révision. `value` = { data, trashed, trashedAt, clientUpdated, deleted }. */
  const create = async (sn, id, value, anc) => {
    const rid = newRid();
    const meta = {
      name: fileName(sn, id, value),
      appProperties: properties(sn, id, { rid, anc, cu: value.clientUpdated, trashed: value.trashed, deleted: value.deleted, h: value.deleted ? '' : contentHash(value.data) }),
    };
    const file = await inFolder(notebooksFolder, (parent) => client.createJson({ ...meta, parents: [parent] }, value));
    return remember(sn, file);
  };

  /** Toutes les révisions connues d'un genre (ou d'un seul cahier), groupées par identifiant. */
  const revisions = async (sn, id) => {
    const byRid = new Map();
    (await listData(id ? { sn, sid: id } : { sn })).map(toRev).forEach((r) => byRid.has(r.rid) || byRid.set(r.rid, r));
    const listed = [...byRid.values()];
    const seen = new Set(byRid.keys());
    for (const [rid, { rev, at }] of written[sn]) {
      if (now() - at > FRESH_MS) written[sn].delete(rid);
      else if (!seen.has(rid) && (!id || rev.sid === id)) listed.push(rev);
    }
    const groups = new Map();
    listed.forEach((r) => r.sid && r.rid && groups.set(r.sid, [...(groups.get(r.sid) || []), r]));
    return groups;
  };

  const erase = async (sn, rev) => {
    written[sn].delete(rev.rid);
    await client.remove(rev.fileId);
  };

  /** Efface les ancêtres de la tête, sauf le précédent (tous pour une suppression définitive). */
  const prune = async (sn, revs, head) => {
    const rank = new Map(head.anc.map((rid, i) => [rid, i]));
    const old = revs.filter((r) => rank.has(r.rid)).sort((a, b) => rank.get(a.rid) - rank.get(b.rid));
    const drop = head.deleted ? old : old.slice(1);
    for (const r of drop.reverse()) await erase(sn, r).catch(() => {}); // ménage : jamais bloquant
  };

  const copyIdOf = (id, rev) => `${String(id).slice(0, 80)}-c-${rev.h.split('-')[0]}`;

  /**
   * Deux têtes ou plus : les versions écartées deviennent des cahiers, puis une révision de fusion
   * reprend la gagnante. Identifiants déduits du contenu : deux appareils qui résolvent en même temps
   * obtiennent le même résultat.
   */
  const resolve = async (sn, id, revs, groups) => {
    const heads = headsOf(revs);
    if (heads.length < 2) return heads[0];
    const [winner, ...losers] = heads;
    if (sn === 'nb') {
      for (const loser of losers) {
        if (loser.deleted || (loser.h === winner.h && loser.trashed === winner.trashed)) continue;
        const copyId = copyIdOf(id, loser);
        const existing = groups?.get(copyId) || (await revisions(sn, copyId)).get(copyId);
        if (existing?.length) continue;
        const value = await client.readJson(loser.fileId);
        const title = value.data?.title || 'Cahier';
        const date = new Date(loser.cu || now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        const copyTitle = `${title} (copie en conflit, ${date})`;
        const rev = await create(sn, copyId, { ...value, data: { ...value.data, id: copyId, title: copyTitle, pinned: false }, trashed: false, trashedAt: null }, []);
        groups?.set(copyId, [rev]);
        emit({ type: 'conflict', title, copyTitle });
      }
    }
    const anc = [...new Set([...heads.map((h) => h.rid), ...winner.anc])];
    const rid = newRid();
    const appProperties = properties(sn, id, { ...winner, rid, anc });
    // Dans l'espace privé, on relit et on réécrit ; une copie garderait l'emplacement d'origine.
    const file = (await canHide())
      ? await (async () => {
          const value = await client.readJson(winner.fileId);
          return client.createJson({ name: fileName(sn, id, value), parents: [HIDDEN], appProperties }, value);
        })()
      : await inFolder(notebooksFolder, async () => client.copy(winner.fileId, { appProperties }));
    const merged = remember(sn, file);
    await prune(sn, [...revs, merged], merged);
    return merged;
  };

  const asRow = (rev, value) => ({
    id: rev.sid,
    version: rev.rid,
    data: rev.deleted ? null : value?.data ?? null,
    trashed: rev.trashed,
    trashed_at: value?.trashedAt ?? null,
    client_updated: rev.cu,
    deleted: rev.deleted,
  });

  const read = async (rev) => asRow(rev, rev.deleted ? null : await client.readJson(rev.fileId));

  /** Résultat d'une écriture demandée sur une version dépassée : on renvoie la tête, rien n'est écrit. */
  const conflict = async (head) => ({ status: 'conflict', ...(await read(head)) });

  const headFor = async (sn, id) => {
    const groups = await revisions(sn, id);
    const revs = groups.get(id) || [];
    const head = revs.length ? await resolve(sn, id, revs, groups.size > 1 ? groups : null) : undefined;
    return { head, revs };
  };

  const snapshot = async (kind) => {
    const sn = KINDS[kind];
    const groups = await revisions(sn);
    const out = new Map();
    const queue = [...groups.keys()];
    for (let i = 0; i < queue.length; i += 1) {
      const id = queue[i];
      const revs = groups.get(id);
      let head;
      let frozen = false;
      const before = groups.size;
      try {
        head = await resolve(sn, id, revs, groups);
      } catch (e) {
        if (e.kind === 'network' || e.kind === 'auth') throw e;
        head = headsOf(revs)[0];
        frozen = true; // conflit non résolu (Drive plein…) : ce cahier attend, rien n'est touché
      }
      if (groups.size > before) queue.push(...[...groups.keys()].slice(before)); // copies créées à l'instant
      out.set(id, { id, version: head.rid, trashed: head.trashed, client_updated: head.cu, deleted: head.deleted, server_ms: 0, frozen, rev: head });
    }
    snapshots[kind] = out;
    return out;
  };

  const api = {
    /** La liste est toujours complète : un identifiant absent n'existe plus dans Drive. */
    complete: true,

    async list(kind, since, offset, limit) {
      const snap = offset === 0 || !snapshots[kind] ? await snapshot(kind) : snapshots[kind];
      return [...snap.values()].slice(offset, offset + limit).map(({ rev, ...meta }) => meta);
    },

    async get(kind, ids) {
      const out = [];
      for (const id of ids) {
        const rev = snapshots[kind]?.get(id)?.rev;
        try {
          if (rev) out.push(await read(rev));
        } catch (e) {
          if (e.kind !== 'notfound') throw e; // remplacée entre-temps : au prochain cycle
        }
      }
      return out;
    },

    async push(kind, item) {
      const sn = KINDS[kind];
      const { head, revs } = await headFor(sn, item.id);
      if (head && head.rid !== item.base) return conflict(head);
      const value = { id: item.id, data: item.data, trashed: Boolean(item.trashed), trashedAt: item.trashedAt ?? null, clientUpdated: item.clientUpdated };
      const rev = await create(sn, item.id, value, head ? [head.rid, ...head.anc] : []);
      await prune(sn, [...revs, rev], rev);
      return { status: 'ok', version: rev.rid };
    },

    async remove(kind, id, base) {
      const sn = KINDS[kind];
      const { head, revs } = await headFor(sn, id);
      if (!head || head.deleted) return { status: 'ok', version: head?.rid || 0 };
      if (head.rid !== base) return conflict(head);
      const rev = await create(sn, id, { id, data: null, deleted: true, clientUpdated: now() }, [head.rid, ...head.anc]);
      await prune(sn, [...revs, rev], rev);
      return { status: 'ok', version: rev.rid };
    },
  };

  /* ── Images et PDF ───────────────────────────────────────────────── */

  const remoteImages = async () => {
    const files = await listData({ sn: 'img' });
    imageFiles = new Map();
    files.forEach((f) => imageFiles.has(f.appProperties?.sk) || imageFiles.set(f.appProperties?.sk, f));
    return imageFiles;
  };
  const imageFile = async (key) => (imageFiles || (await remoteImages())).get(key);

  const images = {
    remoteKeys: async () => new Set((await remoteImages()).keys()),
    localKeys: async () => {
      const [imgs, srcs] = await Promise.all([local.listImageIds(), local.listSourceIds()]);
      return new Set([...imgs.map((id) => `i:${id}`), ...srcs.map((id) => `s:${id}`)]);
    },
    has: async (key) => (await local.get(key)) != null,
    upload: async (key) => {
      if (await imageFile(key)) return;
      const blob = await local.get(key);
      if (!blob) return;
      const ext = blob.type === 'application/pdf' ? '.pdf' : blob.type === 'image/png' ? '.png' : blob.type === 'image/jpeg' ? '.jpg' : '';
      const file = await inFolder(imagesFolder, (parent) =>
        client.createBlob({ name: `${key.replace(':', '-')}${ext}`, parents: [parent], appProperties: { sn: 'img', sk: key } }, blob)
      );
      imageFiles?.set(key, file);
    },
    download: async (key) => {
      const file = await imageFile(key);
      if (!file) throw new SyncError('notfound', key);
      await local.put(key, await client.readBlob(file.id));
    },
  };

  return {
    api,
    images,
    about: () => client.about(),
    rootFolderId: () => dirs.root || null,
    /** Le dossier SeNote visible, créé au besoin. */
    visibleRoot: rootFolder,
    canHide,

    /**
     * Sort du Drive visible tout ce qui est technique : copie dans l'espace privé, contrôle de la
     * taille, puis seulement effacement de l'original. Les dossiers vidés vont à la Corbeille de Drive.
     */
    async hide() {
      if (!(await canHide())) return 0;
      let moved = 0;
      for (const sn of ['nb', 'fd', 'img', 'mg']) {
        const visible = await client.list({ sn });
        if (!visible.length) continue;
        const keyOf = (f) => f.appProperties?.rid || f.appProperties?.sk || `${f.name}:${f.size}`;
        const there = new Map((await client.list({ sn }, HIDDEN)).map((f) => [keyOf(f), f]));
        for (const f of visible) {
          const known = there.get(keyOf(f));
          if (!known || known.size !== f.size) {
            const meta = { name: f.name, parents: [HIDDEN], appProperties: f.appProperties };
            const copy = sn === 'img' ? await client.createBlob(meta, await client.readBlob(f.id)) : await client.createJson(meta, await client.readJson(f.id));
            if (copy.size !== undefined && f.size !== undefined && Number(copy.size) !== Number(f.size)) {
              await client.remove(copy.id);
              continue; // copie douteuse : l'original reste
            }
          }
          await client.remove(f.id);
          moved += 1;
        }
      }
      for (const role of ['dirn', 'diri']) {
        for (const dir of await client.list({ sn: role })) await client.patch(dir.id, { trashed: true });
        delete dirs[role];
      }
      if (moved) imageFiles = null;
      return moved;
    },

    /** Efface de Drive les images qu'aucun cahier ne cite plus (libère de la place après une suppression). */
    async collectGarbage(referenced) {
      const files = await remoteImages();
      let removed = 0;
      for (const [key, f] of files) {
        if (referenced.has(key) || now() - Date.parse(f.createdTime) < IMAGE_GRACE_MS) continue;
        await client.remove(f.id);
        files.delete(key);
        removed += 1;
      }
      return removed;
    },

    /** Vérification après migration : le cahier et ses images sont bien dans Drive, à l'identique. */
    async verifier() {
      const [groups, files] = [{ nb: await revisions('nb'), fd: await revisions('fd') }, await remoteImages()];
      return async (kind, id, data, imageKeys = []) => {
        const head = headsOf(groups[KINDS[kind]].get(id) || [])[0];
        if (!head) return false;
        if (head.deleted) return true;
        if (data && head.h !== contentHash(data)) return false;
        for (const key of imageKeys) {
          const blob = await local.get(key);
          const file = files.get(key);
          if (!file || (blob && Number(file.size) !== blob.size)) return false;
        }
        return true;
      };
    },

    /* Trace de la migration, partagée entre les appareils : versions de l'ancien serveur déjà sur Drive. */
    async readMigrated() {
      const out = { notebooks: {}, folders: {} };
      for (const f of await listData({ sn: 'mg' })) {
        const value = await client.readJson(f.id);
        Object.keys(out).forEach((kind) =>
          Object.entries(value[kind] || {}).forEach(([id, v]) => {
            out[kind][id] = Math.max(out[kind][id] || 0, v);
          })
        );
      }
      return out;
    },
    async writeMigrated(value) {
      const old = await listData({ sn: 'mg' });
      await inFolder(dataRoot, (parent) => client.createJson({ name: 'migration.json', parents: [parent], appProperties: { sn: 'mg' } }, value));
      for (const f of old) await client.remove(f.id).catch(() => {});
    },
  };
};
