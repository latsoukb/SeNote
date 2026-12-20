import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth, accountInfo } from './AuthContext';
import { useNotes } from './NotesContext';
import { useFriends } from './FriendsContext';
import { isPublicEdition } from '../lib/edition';
import * as api from '../lib/collab/api';
import { downloadMissingMedia, mediaKeys, uploadMissingMedia } from '../lib/collab/media';
import { applyPushResults, applyRows, conflictCopyOfText, notebookFromRows, notebookToItems, planPush, trackInitial } from '../lib/collab/model';
import { makeId } from '../lib/id';
import { collabError } from '../lib/collab/errors';
import InviteSheet from '../components/collab/InviteSheet';

const INERT = {
  enabled: false,
  rows: [],
  invites: [],
  members: {},
  presence: {},
  inviteCount: 0,
  openInvite: () => {},
  setOpenPage: () => {},
};
const CollabContext = createContext(INERT);
export const useCollab = () => useContext(CollabContext);

const REFRESH_MS = 60_000;
const LEFT_KEY = 'senote-collab-left';
const readLeft = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(LEFT_KEY) || '[]'));
  } catch {
    return new Set();
  }
};
const writeLeft = (set) => {
  try {
    localStorage.setItem(LEFT_KEY, JSON.stringify([...set]));
  } catch {
    /* ignoré */
  }
};
const mediaKeysSignature = (nb) => mediaKeys(nb).sort().join(',');
const copyId = (id) => `${id}-copie-${Date.now().toString(36)}`;
const debounced = (ref, fn, ms) => {
  clearTimeout(ref.current);
  ref.current = setTimeout(fn, ms);
};

/**
 * Cahiers partagés en temps réel (édition publique, compte connecté).
 * Chaque cahier partagé est un cahier local ordinaire (donc lisible hors ligne), marqué `collab`.
 * Le serveur décide des droits à chaque écriture ; cet état ne fait que refléter ce qu'il répond.
 */
const PublicCollabProvider = ({ children }) => {
  const { user } = useAuth();
  const me = user?.id || null;
  const { collabBridge, deleteNotebook, notebooks } = useNotes();
  const { friends } = useFriends();
  const [rows, setRows] = useState([]);
  const [invites, setInvites] = useState([]);
  const [members, setMembers] = useState({});
  const [presence, setPresence] = useState({});
  const [target, setTarget] = useState(null);
  const chain = useRef(new Map()); // un échange à la fois par cahier
  const channels = useRef(new Map());
  const refreshTimer = useRef(null);
  const pullTimers = useRef(new Map());
  const myPage = useRef(new Map());
  const meRef = useRef(me);
  meRef.current = me;

  const serial = useCallback((id, job) => {
    const prev = chain.current.get(id) || Promise.resolve();
    const next = prev.catch(() => {}).then(job);
    chain.current.set(id, next);
    return next;
  }, []);

  /* ── Lecture : ce que les autres ont écrit ── */
  const pull = useCallback(
    (id) =>
      serial(id, async () => {
        const nb = collabBridge.read(id);
        if (!nb?.collab) return;
        const fresh = await api.fetchRows(id, nb.collab.seq || 0);
        if (!fresh.length) return;
        let newPages = [];
        collabBridge.update(id, (n) => {
          const out = applyRows(n, fresh, { me: meRef.current });
          newPages = out.newPages;
          return out.notebook;
        });
        if (newPages.length) {
          // Une page apparue ici : on va chercher son contenu, même plus ancien que le curseur.
          const content = await api.fetchPageRows(id, newPages);
          collabBridge.update(id, (n) => applyRows(n, content, { me: meRef.current }).notebook);
        }
        downloadMissingMedia(collabBridge.read(id)).catch(() => {});
      }),
    [collabBridge, serial]
  );

  /* ── Écriture : ce que j'ai écrit ici part vers les autres ── */
  const present = useRef(new Map());
  const lastSeen = useRef(new Map());
  const pushTimers = useRef(new Map());
  const mediaSig = useRef(new Map());
  const refreshRef = useRef(null);
  const schedulePushRef = useRef(null);

  const pushNow = useCallback(
    (id) =>
      serial(id, async () => {
        const nb = collabBridge.read(id);
        if (!nb?.collab || !['owner', 'editor'].includes(nb.collab.role)) return;
        const plan = planPush(nb, Date.now(), present.current.get(id) || null);
        present.current.set(id, plan.keys);
        if (plan.lost.length) {
          // Écrasés ici par une écriture périmée : on les restaure, on ne les efface pas chez les autres.
          const wanted = new Set(plan.lost);
          const all = await api.fetchRows(id, 0);
          const rows = all.filter((r) => wanted.has(`${r.kind}:${r.elem_id}`));
          collabBridge.update(id, (n) => applyRows(n, rows, { me: meRef.current, moveCursor: false }).notebook);
        }
        const sig = mediaKeysSignature(nb);
        if (sig !== mediaSig.current.get(id)) {
          await uploadMissingMedia(nb);
          mediaSig.current.set(id, sig);
        }
        if (!plan.items.length) return;
        const results = await api.pushItems(id, plan.items);
        const out = applyPushResults(nb, plan.items, results);
        collabBridge.update(id, (n) => ({ ...n, collab: { ...n.collab, els: out.notebook.collab.els } }));
        if (out.takeServer.length) {
          // Le serveur a gardé une autre version (modification simultanée) : on la reprend.
          collabBridge.update(id, (n) => applyRows(n, out.takeServer, { keepLocal: false, me: meRef.current, moveCursor: false }).notebook);
        }
        if (out.textConflicts.length) {
          collabBridge.update(id, (n) => ({
            ...n,
            sections: n.sections.map((sec) => ({
              ...sec,
              pages: sec.pages.map((pg) => {
                const copies = out.textConflicts.filter((c) => c.sent.page_id === pg.id).map((c) => conflictCopyOfText(c.sent.data, makeId('t')));
                return copies.length ? { ...pg, textBoxes: [...(pg.textBoxes || []), ...copies] } : pg;
              }),
            })),
          }));
          toast('Deux personnes ont modifié le même texte', { description: 'Ta version est gardée juste à côté, rien n’est perdu.', duration: 8000 });
        }
        if (out.takeServer.length) schedulePushRef.current?.(id, 300);
      }),
    [collabBridge, serial]
  );

  const schedulePush = useCallback(
    (id, ms = 700) => {
      const timers = pushTimers.current;
      clearTimeout(timers.get(id));
      timers.set(
        id,
        setTimeout(() => {
          pushNow(id).catch((err) => {
            if (String(err?.message || err).includes('not_allowed')) refreshRef.current?.(); // mes droits ont peut-être changé
            else schedulePushRef.current?.(id, 8000); // hors ligne ou erreur passagère : on réessaie
          });
        }, ms)
      );
    },
    [pushNow]
  );
  schedulePushRef.current = schedulePush;

  useEffect(() => {
    notebooks.forEach((n) => {
      if (!n.collab || !['owner', 'editor'].includes(n.collab.role)) return;
      if (lastSeen.current.get(n.id) === n) return;
      lastSeen.current.set(n.id, n);
      schedulePush(n.id);
    });
  }, [notebooks, schedulePush]);

  useEffect(() => {
    if (!me) return undefined;
    const all = () => collabBridge.all().forEach((n) => schedulePush(n.id, 50));
    const t = setInterval(all, 20_000);
    window.addEventListener('online', all);
    const timers = pushTimers.current;
    return () => {
      clearInterval(t);
      window.removeEventListener('online', all);
      timers.forEach((x) => clearTimeout(x));
    };
  }, [me, collabBridge, schedulePush]);

  /* ── Liste, invitations, droits ── */
  const refresh = useCallback(async () => {
    if (!meRef.current) return;
    let list;
    let inv;
    try {
      [list, inv] = await Promise.all([api.myNotebooks(), api.myInvites()]);
    } catch {
      return; // hors ligne : l'état local reste utilisable
    }
    setRows(list);
    setInvites(inv);
    const left = readLeft();
    const serverIds = new Set(list.map((r) => r.id));

    // Départs en attente (quitté hors ligne) : on réessaie.
    for (const id of [...left]) {
      if (!serverIds.has(id)) left.delete(id);
      else api.leave(id).catch(() => {});
    }
    writeLeft(left);

    for (const r of list) {
      const local = collabBridge.read(r.id);
      if (r.deleted) {
        if (local?.collab) {
          collabBridge.detach(r.id, copyId(r.id));
          toast(`« ${r.title} » n’est plus partagé`, { description: 'Ta copie reste dans ta bibliothèque.' });
        }
        continue;
      }
      if (left.has(r.id)) continue;
      const info = { id: r.id, role: r.role, ownerId: r.owner_id, ownerName: r.owner_name || 'un ami' };
      if (!local || !local.collab) {
        try {
          const rowsAll = await api.fetchRows(r.id, 0);
          const built = collabBridge.normalize(notebookFromRows(rowsAll, info, meRef.current));
          collabBridge.upsert({ ...built, title: built.title || r.title });
          const missing = await downloadMissingMedia(built);
          if (missing) toast('Des images du cahier n’ont pas encore pu être téléchargées', { description: 'Elles arriveront à la prochaine ouverture.' });
          if (r.owner_id !== meRef.current) toast(`« ${r.title} » est dans ta bibliothèque`, { description: `Partagé par ${info.ownerName}.` });
        } catch {
          /* réessayé au prochain rafraîchissement */
        }
      } else {
        if (local.collab.role !== r.role || local.collab.ownerName !== info.ownerName) {
          collabBridge.update(r.id, (n) => ({ ...n, collab: { ...n.collab, role: r.role, ownerName: info.ownerName } }));
          if (local.collab.role !== r.role && r.owner_id !== meRef.current) {
            toast(r.role === 'viewer' ? `Tu peux seulement lire « ${r.title} »` : `Tu peux modifier « ${r.title} »`);
          }
        }
        pull(r.id).catch(() => {});
      }
    }

    // Cahiers locaux dont l'accès a été retiré : on garde une copie.
    for (const n of collabBridge.all()) {
      if (!serverIds.has(n.id)) {
        collabBridge.detach(n.id, copyId(n.id));
        toast(`Tu n’as plus accès à « ${n.title} »`, { description: 'Ta copie reste dans ta bibliothèque.' });
      }
    }

    // Membres (visages) des cahiers partagés.
    const entries = await Promise.all(
      list.filter((r) => !r.deleted).map((r) => api.members(r.id).then((m) => [r.id, m]).catch(() => null))
    );
    setMembers((prev) => ({ ...prev, ...Object.fromEntries(entries.filter(Boolean)) }));
  }, [collabBridge, pull]);

  refreshRef.current = refresh;
  useEffect(() => {
    if (!me) return undefined;
    refresh();
    const t = setInterval(refresh, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
    };
  }, [me, refresh]);

  /* ── Temps réel : changements d'éléments, de membres, d'invitations ── */
  useEffect(() => {
    if (!me) return undefined;
    let ch;
    try {
      ch = api.openChannel(`collab-feed:${me}`);
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'collab_elements' }, (p) => {
        const id = p.new?.notebook_id || p.old?.notebook_id;
        if (!id) return;
        const timers = pullTimers.current;
        clearTimeout(timers.get(id));
        timers.set(id, setTimeout(() => pull(id).catch(() => {}), 120));
      });
      ['collab_members', 'collab_invites', 'collab_notebooks'].forEach((table) =>
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => debounced(refreshTimer, refresh, 300))
      );
      ch.subscribe();
    } catch {
      /* sans temps réel : rafraîchissement périodique */
    }
    const timers = pullTimers.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      if (ch) api.removeChannel(ch);
    };
  }, [me, pull, refresh]);

  /* ── Présence : qui est dans quel cahier ── */
  const idsKey = rows
    .filter((r) => !r.deleted)
    .map((r) => r.id)
    .sort()
    .join(',');
  useEffect(() => {
    if (!me) return undefined;
    const wanted = new Set(idsKey ? idsKey.split(',') : []);
    channels.current.forEach((ch, id) => {
      if (!wanted.has(id)) {
        api.removeChannel(ch);
        channels.current.delete(id);
        setPresence((p) => {
          const { [id]: gone, ...rest } = p; // eslint-disable-line no-unused-vars
          return rest;
        });
      }
    });
    wanted.forEach((id) => {
      if (channels.current.has(id)) return;
      try {
        const ch = api.openChannel(`collab:${id}`, { config: { private: true, presence: { key: me } } });
        ch.on('presence', { event: 'sync' }, () => {
          const state = ch.presenceState();
          const who = Object.entries(state).map(([userId, metas]) => ({ user_id: userId, ...(metas[metas.length - 1] || {}) }));
          setPresence((p) => ({ ...p, [id]: who }));
        });
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') ch.track({ page: myPage.current.get(id) || null });
        });
        channels.current.set(id, ch);
      } catch {
        /* présence indisponible : le cahier reste utilisable */
      }
    });
  }, [me, idsKey]);

  useEffect(
    () => () => {
      channels.current.forEach((ch) => api.removeChannel(ch));
      channels.current.clear();
    },
    []
  );

  /** Dit aux autres sur quelle page je suis (null : je ne suis pas dans le cahier). */
  const setOpenPage = useCallback((id, pageId) => {
    if (pageId) myPage.current.set(id, pageId);
    else myPage.current.delete(id);
    const ch = channels.current.get(id);
    if (ch) ch.track({ page: pageId || null }).catch?.(() => {});
  }, []);

  /* ── Actions ── */
  const wrap = (fn, fallback) => async (...a) => {
    try {
      return await fn(...a);
    } catch (err) {
      toast.error('Action impossible', { description: collabError(err, fallback) });
      throw err;
    }
  };

  /** Rend un cahier ordinaire partageable : il devient un cahier partagé (l'original va à la corbeille). */
  const share = useCallback(
    async (nb) => {
      if (nb.collab) return nb.id;
      const items = notebookToItems(nb);
      const metaItem = items.find((i) => i.kind === 'meta');
      const id = await api.createCollab({ title: nb.title, cover: nb.cover, meta: metaItem?.data });
      const results = await api.pushItems(id, items);
      const info = accountInfo(user);
      const shared = trackInitial(
        { ...nb, id, collab: { id, role: 'owner', ownerId: me, ownerName: info.name } },
        items,
        results
      );
      uploadMissingMedia(shared).catch(() => toast('Certaines images n’ont pas pu être envoyées', { description: 'Elles le seront à la prochaine ouverture.' }));
      collabBridge.upsert(shared);
      deleteNotebook(nb.id);
      setRows((r) => [{ id, title: nb.title, role: 'owner', owner_id: me, owner_name: info.name, member_count: 1, deleted: false }, ...r]);
      refresh();
      return id;
    },
    [collabBridge, deleteNotebook, me, refresh, user]
  );

  const actions = useMemo(
    () => ({
      invite: wrap(async (id, userId, role) => {
        await api.invite(id, userId, role);
      }, 'L’invitation n’a pas pu être envoyée.'),
      revoke: wrap(async (id, userId) => {
        await api.revoke(id, userId);
        const list = await api.members(id);
        setMembers((m) => ({ ...m, [id]: list }));
      }, 'Le droit n’a pas pu être retiré.'),
      cancelInvite: wrap((inviteId) => api.cancelInvite(inviteId), 'L’invitation n’a pas pu être annulée.'),
      respond: wrap(async (inviteId, accept) => {
        await api.respondInvite(inviteId, accept);
        await refresh();
      }, 'La réponse n’a pas pu être envoyée.'),
      members: async (id) => {
        const list = await api.members(id);
        setMembers((m) => ({ ...m, [id]: list }));
        return list;
      },
      sentInvites: (id) => api.sentInvites(id),
    }),
    [refresh] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Mise à la corbeille d'un cahier partagé : propriétaire → fin du partage ; membre → départ.
  useEffect(() => {
    collabBridge.setHooks({
      onTrash: (nb) => {
        const done = nb.collab.role === 'owner' ? api.endSharing(nb.id) : api.leave(nb.id);
        done.catch(() => {
          if (nb.collab.role !== 'owner') {
            const left = readLeft();
            left.add(nb.id);
            writeLeft(left);
          }
        });
      },
    });
    return () => collabBridge.setHooks(null);
  }, [collabBridge]);

  const value = useMemo(
    () => ({
      enabled: true,
      rows,
      invites,
      inviteCount: invites.length,
      members,
      presence,
      share,
      actions,
      pull,
      refresh,
      setOpenPage,
      openInvite: setTarget,
    }),
    [rows, invites, members, presence, share, actions, pull, refresh, setOpenPage]
  );

  return (
    <CollabContext.Provider value={value}>
      {children}
      <InviteSheet target={target} onClose={() => setTarget(null)} friends={friends} />
    </CollabContext.Provider>
  );
};

/** Inerte en édition école : aucun appel, aucun écran. */
export const CollabProvider = ({ children }) => (isPublicEdition() ? <PublicCollabProvider>{children}</PublicCollabProvider> : children);
