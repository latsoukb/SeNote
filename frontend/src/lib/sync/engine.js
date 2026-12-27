/**
 * Moteur de synchronisation des cahiers (édition publique), sans dépendance à React ni au stockage distant
 * (Google Drive : `lib/drive/repo.js` ; ancien serveur, lu pour la migration : `lib/sync/api.js`).
 *
 * Principes :
 * - Hors ligne d'abord : l'application lit et écrit en local ; ce moteur rattrape quand le réseau est là.
 * - Un cahier est « modifié » quand son empreinte (tout sauf les sections, plus sa date de modification)
 *   diffère de celle qu'il avait à la dernière synchronisation. Aucune action de l'interface n'a à le déclarer.
 * - Conflit (modifié ici ET ailleurs depuis la dernière synchronisation) : la version la plus récente
 *   reste le cahier ; l'autre est conservée comme un nouveau cahier « copie en conflit ». Jamais de perte silencieuse.
 * - Suppression définitive : propagée par une trace côté serveur. Une suppression massive suspecte
 *   (état local vide ou corrompu) n'est jamais envoyée : les cahiers sont restaurés depuis le compte.
 */

/** Marge de relecture des changements récents : un enregistrement tardif d'un autre appareil n'est pas manqué. */
export const OVERLAP_MS = 60_000;
const LIST_PAGE = 100;
const FETCH_CHUNK = 5;
/** Au-delà, le cahier n'est pas envoyé (limite par défaut, réglable par `maxNotebookJson`). */
export const MAX_NOTEBOOK_JSON = 2_400_000;

const EMPTY_STATE = () => ({
  v: 1,
  notebooks: {}, // id -> { version, fp, deleted? }
  folders: {},
  cursor: { notebooks: 0, folders: 0 },
  uploaded: {}, // clés d'images déjà envoyées
  touched: {}, // dossiers : date de la dernière modification vue ici
  lastSyncAt: 0,
});

const withoutSections = (nb) => {
  // eslint-disable-next-line no-unused-vars
  const { sections, ...rest } = nb || {};
  return rest;
};

/** Empreinte d'un cahier : tout sauf le contenu des sections (suivi par `updatedAt`). */
export const notebookFingerprint = (nb, trashed) => `${trashed ? 'T' : 'L'}|${JSON.stringify(withoutSections(nb))}`;
export const folderFingerprint = (folder) => JSON.stringify(folder || {});

/** Clés des images d'un cahier : `i:<id>` (fond de page) et `s:<id>` (PDF d'origine). */
export const imageKeys = (nb) => {
  const keys = new Set();
  [...(nb?.sections || []), nb?.sujet || {}].forEach((s) =>
    (s.pages || []).forEach((p) => {
      if (typeof p?.pdfBackground === 'string' && p.pdfBackground.startsWith('img:')) keys.add(`i:${p.pdfBackground.slice(4)}`);
      (p?.images || []).forEach((im) => {
        if (typeof im?.src === 'string' && im.src.startsWith('img:')) keys.add(`i:${im.src.slice(4)}`);
      });
      if (p?.pdfSource?.id) keys.add(`s:${p.pdfSource.id}`);
    })
  );
  return [...keys];
};

/** Erreur du moteur : `kind` = network | auth | quota | notfound | server | limit | too_large. */
export class SyncError extends Error {
  constructor(kind, message) {
    super(message || kind);
    this.kind = kind;
  }
}

export const createSyncEngine = ({ api, workspace, store, images, now = Date.now, newId, emit = () => {}, maxNotebookJson = MAX_NOTEBOOK_JSON }) => {
  let state = { ...EMPTY_STATE(), ...(store.load() || {}) };
  state.cursor = { ...EMPTY_STATE().cursor, ...state.cursor };
  const seenFp = {}; // dossiers : dernière empreinte vue (non persistée)
  let running = null;
  let again = false;
  let lastStatus = 'idle';

  const persist = () => store.save(state);

  /* ── Lecture de l'état local ─────────────────────────────────────── */

  const localNotebooks = () => {
    const w = workspace.read();
    const map = new Map();
    (w.trash?.notebooks || []).forEach((e) => e?.id && map.set(e.id, { nb: e, trashed: true }));
    (w.notebooks || []).forEach((n) => n?.id && map.set(n.id, { nb: n, trashed: false })); // le cahier vivant prime
    return map;
  };
  const localFolders = () => new Map((workspace.read().folders || []).filter((f) => f?.id).map((f) => [f.id, f]));

  const scanFolders = () => {
    const t = now();
    for (const [id, f] of localFolders()) {
      const fp = folderFingerprint(f);
      if (seenFp[id] !== fp) {
        seenFp[id] = fp;
        if (state.folders[id]?.fp !== fp) state.touched[id] = t;
      }
    }
  };

  /** Ce qui reste à envoyer. */
  const scan = () => {
    const nbs = localNotebooks();
    const dirtyNotebooks = [];
    for (const [id, { nb, trashed }] of nbs) {
      const k = state.notebooks[id];
      if (!k || k.fp !== notebookFingerprint(nb, trashed)) dirtyNotebooks.push(id);
    }
    const deletedNotebooks = Object.keys(state.notebooks).filter((id) => !nbs.has(id) && !state.notebooks[id].deleted);
    scanFolders();
    const fl = localFolders();
    const dirtyFolders = [...fl].filter(([id, f]) => state.folders[id]?.fp !== folderFingerprint(f)).map(([id]) => id);
    const deletedFolders = Object.keys(state.folders).filter((id) => !fl.has(id) && !state.folders[id].deleted);
    return { dirtyNotebooks, deletedNotebooks, dirtyFolders, deletedFolders };
  };

  const pending = () => {
    const s = scan();
    return s.dirtyNotebooks.length + s.deletedNotebooks.length + s.dirtyFolders.length + s.deletedFolders.length;
  };

  const status = (value, extra = {}) => {
    lastStatus = value;
    emit({ type: 'status', status: value, pending: pending(), lastSyncAt: state.lastSyncAt, ...extra });
  };

  /* ── Réception ───────────────────────────────────────────────────── */

  const copyOf = (nb, trashed) => {
    const date = new Date(now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const { deletedAt, ...rest } = nb; // eslint-disable-line no-unused-vars
    return {
      nb: { ...rest, id: newId(), title: `${nb.title || 'Cahier'} (copie en conflit, ${date})`, updatedAt: now(), pinned: false },
      trashed: false,
      wasTrashed: trashed,
    };
  };

  const remoteEntry = (row) => {
    const nb = workspace.normalize(row.data);
    return row.trashed ? { ...nb, deletedAt: row.trashed_at || now() } : nb;
  };

  /**
   * Applique une série de lignes reçues du serveur. Entièrement synchrone entre la lecture de l'état
   * local et son application : une modification de l'utilisateur ne peut pas s'intercaler.
   */
  const reconcileNotebooks = (rows) => {
    const changes = { upsert: [], trash: [], remove: [], copies: [] };
    const local = localNotebooks();
    let blocked = 0;
    const conflicts = [];
    rows.forEach((row) => {
      const id = row.id;
      const mine = local.get(id);
      const k = state.notebooks[id];
      const dirty = mine && (!k || k.fp !== notebookFingerprint(mine.nb, mine.trashed));
      if (row.deleted) {
        if (!mine) state.notebooks[id] = { version: row.version, fp: null, deleted: true };
        else if (!dirty) {
          changes.remove.push(id);
          state.notebooks[id] = { version: row.version, fp: null, deleted: true };
        } else state.notebooks[id] = { version: row.version, fp: null }; // modifié ici depuis : on le ressuscite
        return;
      }
      const entry = remoteEntry(row);
      const entryFp = notebookFingerprint(entry, row.trashed);
      const place = (target) => (row.trashed ? changes.trash.push(target) : changes.upsert.push(target));
      if (mine && dirty && entryFp === notebookFingerprint(mine.nb, mine.trashed) && (mine.nb.updatedAt || 0) === (row.client_updated || 0)) {
        state.notebooks[id] = { version: row.version, fp: entryFp }; // déjà identique (réponse perdue d'un envoi précédent)
        return;
      }
      if (!mine || !dirty) {
        if (!workspace.canFit(entry, mine?.nb)) {
          blocked += 1;
          return;
        }
        place(entry);
        state.notebooks[id] = { version: row.version, fp: entryFp };
        return;
      }
      // Dans la Corbeille ici sans avoir jamais été synchronisé (cahier retrouvé), et la version
      // distante n'est pas plus récente : la Corbeille l'emporte, elle sera envoyée.
      if (!k && mine.trashed && !row.trashed && (row.client_updated || 0) <= (mine.nb.updatedAt || 0)) {
        state.notebooks[id] = { version: row.version, fp: null };
        return;
      }
      // Conflit : modifié ici ET ailleurs depuis la dernière synchronisation.
      const localNewer = (mine.nb.updatedAt || 0) > (row.client_updated || 0);
      if (localNewer) {
        const copy = copyOf(entry, row.trashed);
        if (!workspace.canFit(copy.nb)) {
          blocked += 1;
          return;
        }
        changes.copies.push(copy.nb);
        state.notebooks[id] = { version: row.version, fp: k?.fp ?? null }; // reste « à envoyer » sur la nouvelle version
        conflicts.push({ title: mine.nb.title, copyTitle: copy.nb.title, kept: 'local' });
      } else {
        const copy = copyOf(mine.nb, mine.trashed);
        if (!workspace.canFit(copy.nb) || !workspace.canFit(entry, mine.nb)) {
          blocked += 1;
          return;
        }
        changes.copies.push(copy.nb);
        place(entry);
        state.notebooks[id] = { version: row.version, fp: entryFp };
        conflicts.push({ title: mine.nb.title, copyTitle: copy.nb.title, kept: 'remote' });
      }
    });
    if (changes.upsert.length || changes.trash.length || changes.remove.length || changes.copies.length) workspace.apply(changes);
    persist();
    conflicts.forEach((c) => emit({ type: 'conflict', ...c }));
    if (changes.remove.length) emit({ type: 'removed', count: changes.remove.length });
    if (blocked) emit({ type: 'blocked', count: blocked });
    return { conflicts: conflicts.length, blocked };
  };

  const reconcileFolders = (rows) => {
    const changes = { upsertFolders: [], removeFolders: [] };
    const local = localFolders();
    rows.forEach((row) => {
      const id = row.id;
      const mine = local.get(id);
      const k = state.folders[id];
      const dirty = mine && (!k || k.fp !== folderFingerprint(mine));
      if (row.deleted) {
        if (!mine) state.folders[id] = { version: row.version, fp: null, deleted: true };
        else if (!dirty) {
          changes.removeFolders.push(id);
          state.folders[id] = { version: row.version, fp: null, deleted: true };
        } else state.folders[id] = { version: row.version, fp: null };
        return;
      }
      const data = row.data;
      const fp = folderFingerprint(data);
      if (mine && dirty && fp !== folderFingerprint(mine)) {
        if ((state.touched[id] || 0) > (row.client_updated || 0)) {
          state.folders[id] = { version: row.version, fp: k?.fp ?? null }; // ma version est plus récente
          return;
        }
        emit({ type: 'folderConflict', name: mine.name });
      }
      if (!mine || fp !== folderFingerprint(mine)) changes.upsertFolders.push(data);
      state.folders[id] = { version: row.version, fp };
      seenFp[id] = fp;
    });
    if (changes.upsertFolders.length || changes.removeFolders.length) workspace.apply(changes);
    persist();
  };

  const pullKind = async (kind) => {
    const since = Math.max(0, (state.cursor[kind] || 0) - OVERLAP_MS);
    const metas = [];
    for (let offset = 0; ; offset += LIST_PAGE) {
      const part = await api.list(kind, since, offset, LIST_PAGE);
      metas.push(...part);
      if (part.length < LIST_PAGE) break;
    }
    const maxSeen = metas.reduce((m, r) => Math.max(m, r.server_ms || 0), state.cursor[kind] || 0);
    // Liste complète (Drive) : ce qui n'y est plus a été effacé à la main → on le renverra, sans rien supprimer ici.
    if (api.complete) {
      const present = new Set(metas.map((m) => m.id));
      Object.keys(state[kind]).forEach((id) => !present.has(id) && !state[kind][id].deleted && delete state[kind][id]);
    }
    const need = metas.filter((m) => !m.frozen && state[kind][m.id]?.version !== m.version);
    const rows = need.filter((m) => m.deleted);
    const ids = need.filter((m) => !m.deleted).map((m) => m.id);
    for (let i = 0; i < ids.length; i += FETCH_CHUNK) {
      rows.push(...(await api.get(kind, ids.slice(i, i + FETCH_CHUNK))));
    }
    if (rows.length) (kind === 'notebooks' ? reconcileNotebooks : reconcileFolders)(rows);
    state.cursor[kind] = maxSeen;
    persist();
  };

  /* ── Envoi ───────────────────────────────────────────────────────── */

  const uploadImages = async (nb) => {
    for (const key of imageKeys(nb)) {
      if (state.uploaded[key]) continue;
      if (!(await images.has(key))) continue; // pas encore téléchargée ici : elle vient du compte
      await images.upload(key); // une erreur réseau interrompt l'envoi : le cahier ne part jamais sans ses images
      state.uploaded[key] = 1;
      persist();
    }
  };

  const nonFatal = (e) => e instanceof SyncError && (e.kind === 'limit' || e.kind === 'too_large');

  const pushNotebook = async (id) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const mine = localNotebooks().get(id);
      if (!mine) return;
      const snapshot = mine.nb;
      const fp = notebookFingerprint(snapshot, mine.trashed);
      if (state.notebooks[id]?.fp === fp) return;
      // eslint-disable-next-line no-unused-vars
      const { deletedAt, ...data } = snapshot;
      if (JSON.stringify(data).length > maxNotebookJson) {
        emit({ type: 'skipped', title: snapshot.title, reason: 'too_large' });
        return;
      }
      await uploadImages(snapshot);
      const res = await api.push('notebooks', {
        id,
        data,
        trashed: mine.trashed,
        trashedAt: mine.trashed ? deletedAt || now() : null,
        clientUpdated: snapshot.updatedAt || 0,
        base: state.notebooks[id]?.version || 0,
      });
      if (res.status === 'ok') {
        state.notebooks[id] = { version: res.version, fp };
        persist();
        return;
      }
      reconcileNotebooks([{ id, ...res }]); // conflit : on traite la version du serveur, puis on réessaie si besoin
    }
  };

  const pushFolder = async (id) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const f = localFolders().get(id);
      if (!f) return;
      const fp = folderFingerprint(f);
      if (state.folders[id]?.fp === fp) return;
      const res = await api.push('folders', { id, data: f, clientUpdated: state.touched[id] || now(), base: state.folders[id]?.version || 0 });
      if (res.status === 'ok') {
        state.folders[id] = { version: res.version, fp };
        persist();
        return;
      }
      reconcileFolders([{ id, ...res }]);
    }
  };

  const removeRemote = async (kind, id) => {
    const res = await api.remove(kind, id, state[kind][id]?.version || 0);
    if (res.status === 'ok') {
      state[kind][id] = { version: res.version, fp: null, deleted: true };
      persist();
    } else {
      // Modifié ailleurs depuis : la version distante revient ici plutôt que d'être supprimée.
      delete state[kind][id];
      (kind === 'notebooks' ? reconcileNotebooks : reconcileFolders)([{ id, ...res }]);
    }
  };

  const pushAll = async () => {
    const s = scan();
    for (const id of s.dirtyFolders) {
      try {
        await pushFolder(id);
      } catch (e) {
        if (!nonFatal(e)) throw e;
      }
    }
    // Garde-fou : un état local vide ou corrompu ne doit jamais effacer le compte.
    const known = Object.keys(state.notebooks).filter((id) => !state.notebooks[id].deleted).length;
    let deleted = s.deletedNotebooks;
    if (deleted.length >= 3 && deleted.length > known / 2) {
      deleted.forEach((id) => delete state.notebooks[id]); // ils seront rapatriés à la prochaine réception
      state.cursor.notebooks = 0;
      persist();
      emit({ type: 'safeguard', count: deleted.length });
      deleted = [];
      await pullKind('notebooks'); // rapatriement immédiat
    }
    // Un cahier qui était vivant au dernier envoi et qui a disparu sans passer par la corbeille n'a pas
    // été supprimé par l'utilisateur : il est rapatrié du compte, jamais effacé.
    if (workspace.wasPurged) {
      const vanished = deleted.filter((id) => !state.notebooks[id].fp?.startsWith('T|') && !workspace.wasPurged(id));
      if (vanished.length) {
        vanished.forEach((id) => delete state.notebooks[id]);
        state.cursor.notebooks = 0;
        persist();
        deleted = deleted.filter((id) => !vanished.includes(id));
        emit({ type: 'safeguard', count: vanished.length });
        await pullKind('notebooks');
      }
    }
    // Les suppressions d'abord : elles libèrent de la place quand le stockage est plein.
    for (const id of deleted) await removeRemote('notebooks', id);
    for (const id of s.deletedFolders) await removeRemote('folders', id);
    for (const id of s.dirtyNotebooks) {
      try {
        await pushNotebook(id);
      } catch (e) {
        if (!nonFatal(e)) throw e;
        emit({ type: 'skipped', title: localNotebooks().get(id)?.nb?.title, reason: e.kind });
      }
    }
    // Images effacées à la main dans Drive : renvoyées depuis cet appareil.
    if (images.remoteKeys) {
      const remote = await images.remoteKeys();
      Object.keys(state.uploaded).forEach((k) => !remote.has(k) && delete state.uploaded[k]);
      for (const { nb } of localNotebooks().values()) await uploadImages(nb);
    }
  };

  const downloadMissing = async () => {
    const have = await images.localKeys();
    const missing = new Set();
    for (const { nb } of localNotebooks().values()) imageKeys(nb).forEach((k) => !have.has(k) && missing.add(k));
    const list = [...missing];
    for (let i = 0; i < list.length; i += 2) {
      await Promise.all(list.slice(i, i + 2).map((k) => images.download(k).catch(() => {})));
    }
  };

  /* ── Cycle ───────────────────────────────────────────────────────── */

  /** Réception seule, sans rien envoyer (lecture de l'ancien serveur avant migration). */
  const pull = async () => {
    await pullKind('folders');
    await pullKind('notebooks');
    await downloadMissing();
  };

  const cycle = async () => {
    status('syncing');
    try {
      await pullKind('folders');
      await pullKind('notebooks');
      let full = null;
      try {
        await pushAll();
      } catch (e) {
        if (!(e instanceof SyncError) || e.kind !== 'quota') throw e;
        full = e; // Drive plein : on reçoit quand même
      }
      await downloadMissing();
      if (full) throw full;
      state.lastSyncAt = now();
      persist();
      status('idle');
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'network';
      status(kind === 'network' ? 'offline' : 'error', { error: kind });
    }
  };

  /** Lance une synchronisation ; les demandes pendant un cycle en provoquent un de plus, pas davantage. */
  const run = () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await cycle();
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    run,
    pull,
    persist,
    scan,
    pending,
    getState: () => state,
    status: () => lastStatus,
    /** Oublie l'état de synchronisation (effacement de l'appareil). */
    reset: () => {
      state = EMPTY_STATE();
      persist();
    },
  };
};
