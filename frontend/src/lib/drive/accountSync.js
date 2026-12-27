/**
 * La synchronisation d'un compte : Drive, plus la reprise des cahiers enregistrés sur l'ancien
 * serveur (Supabase). L'ancien serveur est seulement LU : plus rien n'y est écrit ni effacé.
 *
 * Migration : réception depuis Supabase → envoi sur Drive → vérification dans Drive → trace écrite
 * dans Drive (les autres appareils ne reprennent alors que ce qui aurait changé depuis).
 */
import { createSyncEngine, folderFingerprint, imageKeys, notebookFingerprint } from '../sync/engine';

/** Le stockage local limite déjà les cahiers ; Drive n'ajoute pas de limite plus basse. */
const MAX_DRIVE_NOTEBOOK = 20_000_000;

const clone = (s) => ({ ...(s || {}), v: 1, notebooks: { ...(s?.notebooks || {}) }, folders: { ...(s?.folders || {}) } });

const localEntries = (workspace) => {
  const w = workspace.read();
  return {
    notebooks: new Map([
      ...(w.trash?.notebooks || []).map((n) => [n.id, { item: n, fp: notebookFingerprint(n, true) }]),
      ...(w.notebooks || []).map((n) => [n.id, { item: n, fp: notebookFingerprint(n, false) }]),
    ]),
    folders: new Map((w.folders || []).map((f) => [f.id, { item: f, fp: folderFingerprint(f) }])),
  };
};

export const createAccountSync = ({ repo, workspace, store, legacy, mirror, newId, keepImages = async () => [], emit = () => {}, now = Date.now }) => {
  let legacyDone = !legacy;
  let account = '';

  const newEngine = () =>
    createSyncEngine({ api: repo.api, images: repo.images, workspace, store, newId, now, emit, maxNotebookJson: MAX_DRIVE_NOTEBOOK });
  let engine = newEngine();

  /** Autre compte Google qu'au dernier passage : on repart de zéro, sans rien croire « déjà envoyé ». */
  const checkAccount = async () => {
    if (account) return;
    const info = await repo.about();
    const known = engine.getState().account;
    if (known && known !== info.accountId) {
      engine.reset();
      legacyDone = !legacy;
    }
    engine.getState().account = info.accountId;
    engine.persist();
    account = info.accountId;
  };

  /**
   * Premier passage d'un appareil qui utilisait l'ancienne synchronisation : un cahier inchangé
   * depuis, et déjà sur Drive, n'est pas un conflit — la version Drive (plus récente) le remplace.
   */
  const seedFromLegacy = async () => {
    const state = engine.getState();
    if (!legacy || state.seeded) return;
    const old = legacy.store.load();
    if (old) {
      const marker = await repo.readMigrated();
      const local = localEntries(workspace);
      ['notebooks', 'folders'].forEach((kind) =>
        Object.entries(old[kind] || {}).forEach(([id, k]) => {
          if (!state[kind][id] && k.fp && local[kind].get(id)?.fp === k.fp && marker[kind][id] >= k.version) {
            state[kind][id] = { version: 'ancien', fp: k.fp };
          }
        })
      );
    }
    state.seeded = true;
    engine.persist();
  };

  /** Lit sur Supabase ce qui n'est pas encore passé sur Drive. */
  const importLegacy = async (marker) => {
    const state = clone(legacy.store.load());
    ['notebooks', 'folders'].forEach((kind) =>
      Object.entries(marker[kind]).forEach(([id, version]) => {
        if (!state[kind][id] || state[kind][id].version < version) state[kind][id] = { version, fp: null };
      })
    );
    // Noté « déjà reçu » mais absent d'ici (données locales perdues), et inconnu de Drive : à relire.
    const local = localEntries(workspace);
    const drive = engine.getState();
    ['notebooks', 'folders'].forEach((kind) =>
      Object.entries(state[kind]).forEach(([id, k]) => {
        if (!k.deleted && !local[kind].has(id) && !drive[kind][id] && !(marker[kind][id] >= k.version)) delete state[kind][id];
      })
    );
    state.cursor = { notebooks: 0, folders: 0 }; // on relit tout : la comparaison se fait par version
    let saved = state;
    const reader = createSyncEngine({
      api: legacy.api,
      images: legacy.images,
      workspace,
      store: {
        load: () => saved,
        save: (s) => {
          saved = s;
          legacy.store.save(s);
        },
      },
      newId,
      now,
      emit: (e) => (e.type === 'conflict' || e.type === 'blocked') && emit(e),
    });
    await reader.pull();
    return reader.getState();
  };

  const migrate = async () => {
    const marker = await repo.readMigrated();
    let old;
    try {
      old = await importLegacy(marker);
    } catch (e) {
      console.warn('Ancien serveur illisible, nouvel essai plus tard', e);
      return;
    }
    const waiting = ['notebooks', 'folders'].flatMap((kind) =>
      Object.entries(old[kind]).filter(([id, k]) => (marker[kind][id] || 0) < k.version).map(([id, k]) => ({ kind, id, k }))
    );
    if (!waiting.length) {
      legacyDone = true;
      return;
    }
    await engine.run(); // envoi sur Drive
    if (engine.status() !== 'idle') return;

    const check = await repo.verifier();
    const local = localEntries(workspace);
    let verified = 0;
    let moved = 0;
    for (const { kind, id, k } of waiting) {
      const mine = local[kind].get(id)?.item;
      let data;
      let keys = [];
      if (mine) {
        // eslint-disable-next-line no-unused-vars
        const { deletedAt, ...rest } = mine;
        data = rest;
        keys = kind === 'notebooks' ? imageKeys(mine) : [];
      }
      if (k.deleted || !mine || (await check(kind, id, data, keys))) {
        marker[kind][id] = k.version;
        verified += 1;
        if (mine && kind === 'notebooks') moved += 1;
      }
    }
    if (verified) await repo.writeMigrated(marker);
    legacyDone = true; // ce qui n'a pas pu être vérifié sera repris au prochain lancement
    if (moved) emit({ type: 'migrated', count: moved });
  };

  /** Libère sur Drive les images des cahiers supprimés, seulement quand cet appareil voit tout. */
  const cleanUp = async () => {
    const state = engine.getState();
    const local = localEntries(workspace).notebooks;
    const everything = Object.entries(state.notebooks).every(([id, k]) => k.deleted || local.has(id));
    if (engine.pending() || !everything) return;
    const referenced = new Set();
    local.forEach(({ item }) => imageKeys(item).forEach((k) => referenced.add(k)));
    (await keepImages()).forEach((k) => referenced.add(k)); // versions précédentes : restaurables avec leurs images
    await repo.collectGarbage(referenced);
  };

  /** Range le Drive : données techniques hors de vue, puis dossiers et PDF comme dans l'application. */
  const tidy = async () => {
    if (await repo.canHide()) await repo.hide();
    if (!mirror) return;
    const w = workspace.read();
    const result = await mirror({ folders: w.folders || [], notebooks: w.notebooks || [], trash: w.trash?.notebooks || [] });
    if (result.pending) emit({ type: 'mirrorPending' });
  };

  let running = null;
  let again = false;
  let cleaned = false;
  const cycle = async () => {
    let hidden = true;
    try {
      hidden = await repo.canHide();
      await checkAccount();
      if (hidden) await seedFromLegacy();
    } catch (e) {
      const kind = e?.kind || 'network';
      emit({ type: 'status', status: kind === 'network' ? 'offline' : 'error', error: kind, pending: engine.pending(), lastSyncAt: engine.getState().lastSyncAt });
      return;
    }
    if (!hidden) {
      // Ancienne connexion, sans l'espace privé : les PDF suivent, mais aucun fichier technique n'est
      // écrit à la vue de la personne. Ses cahiers restent sur l'appareil jusqu'à la reconnexion.
      await tidy().catch((e) => console.warn('Rangement du Drive reporté', e));
      emit({ type: 'needsScope' });
      emit({ type: 'status', status: 'error', error: 'scope', pending: engine.pending(), lastSyncAt: engine.getState().lastSyncAt });
      return;
    }
    await engine.run();
    try {
      if (!legacyDone && engine.status() === 'idle') await migrate();
      const deletions = Object.values(engine.getState().notebooks).filter((k) => k.deleted).length;
      if (engine.status() === 'idle' && deletions !== cleaned) {
        await cleanUp();
        cleaned = deletions; // au démarrage, puis à chaque nouvelle suppression
      }
    } catch (e) {
      console.warn('Migration ou ménage reporté', e);
    }
    try {
      if (engine.status() === 'idle') await tidy();
    } catch (e) {
      console.warn('Rangement du Drive reporté', e);
    }
  };

  return {
    run() {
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
    },
    pending: () => engine.pending(),
    status: () => engine.status(),

    /**
     * Cahiers disparus : ceux que l'ancien serveur garde encore et qui ne sont ni dans les cahiers ni
     * dans la Corbeille de cet appareil reviennent dans la Corbeille. Le serveur est seulement lu.
     */
    async recoverLost() {
      if (!legacy) return 0;
      // Après la synchronisation en cours : ce que Drive apporte n'est pas « disparu ».
      if (running) await running;
      const metas = [];
      for (let offset = 0; ; offset += 100) {
        const part = await legacy.api.list('notebooks', 0, offset, 100);
        metas.push(...part);
        if (part.length < 100) break;
      }
      const local = localEntries(workspace).notebooks;
      const ids = metas.filter((m) => !m.deleted && !local.has(m.id)).map((m) => m.id);
      const found = [];
      for (let i = 0; i < ids.length; i += 5) {
        const rows = await legacy.api.get('notebooks', ids.slice(i, i + 5));
        rows.forEach((r) => r.data && found.push({ ...workspace.normalize(r.data), deletedAt: now() }));
      }
      if (!found.length) return 0;
      workspace.apply({ trash: found });
      for (const nb of found) {
        for (const key of imageKeys(nb)) {
          if (!(await legacy.images.has(key))) await legacy.images.download(key).catch(() => {});
        }
      }
      return found.length;
    },
    /** Sans Drive : les cahiers de l'ancien serveur reviennent quand même sur cet appareil. */
    importOnly: () => (legacy ? importLegacy({ notebooks: {}, folders: {} }) : Promise.resolve()),
  };
};
