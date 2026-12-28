import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth, accountInfo } from './AuthContext';
import { chosenName } from '../lib/displayName';
import { useNotes } from './NotesContext';
import { useFriends } from './FriendsContext';
import { scopedKey } from '../lib/accountScope';
import { isPublicEdition } from '../lib/edition';
import * as api from '../lib/collab/api';
import { clearLive, receiveLive, setLiveSender } from '../lib/collab/live';
import { downloadMissingMedia, mediaKeys, uploadMissingMedia } from '../lib/collab/media';
import { applyPushResults, applyRows, conflictCopyOfText, notebookFromRows, notebookToItems, planPush, seenAfter, trackInitial } from '../lib/collab/model';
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
  stopSharing: () => {},
  setOpenPage: () => {},
};
const CollabContext = createContext(INERT);
export const useCollab = () => useContext(CollabContext);

const REFRESH_MS = 60_000;
/** Format des lots en direct : changé avec lui, pour que les anciennes versions l'ignorent. */
const LIVE_EVENT = 'live2';
/** Cet appareil, pour ne pas compter ses propres connexions parmi les spectateurs. */
const DEVICE = Math.random().toString(36).slice(2, 10);
/** Délai d'envoi après une modification : regroupé, jamais repoussé par les suivantes. */
const PUSH_MS = 100;
/** Filet de sécurité : le cahier ouvert est relu à ce rythme même si le temps réel se tait. */
const OPEN_PULL_MS = 4_000;
/** Partages quittés ou arrêtés ici, pas encore confirmés par le serveur (propre au compte). */
const LEFT_KEY = () => scopedKey('senote-collab-left');
const readLeft = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(LEFT_KEY()) || '[]'));
  } catch {
    return new Set();
  }
};
const writeLeft = (set) => {
  try {
    localStorage.setItem(LEFT_KEY(), JSON.stringify([...set]));
  } catch {
    /* ignoré */
  }
};
const markLeft = (id, on = true) => {
  const set = readLeft();
  if (on) set.add(id);
  else set.delete(id);
  writeLeft(set);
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
  const { collabBridge, notebooks } = useNotes();
  const { friends } = useFriends();
  const [rows, setRows] = useState([]);
  const [invites, setInvites] = useState([]);
  const invitesRef = useRef(invites);
  invitesRef.current = invites;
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
  const membersRef = useRef(members);
  membersRef.current = members;

  const serial = useCallback((id, job) => {
    const prev = chain.current.get(id) || Promise.resolve();
    const next = prev.catch(() => {}).then(job);
    chain.current.set(id, next);
    return next;
  }, []);

  const present = useRef(new Map());
  const audience = useRef(new Map()); // cahier → appareils des autres (ou autres appareils à moi) qui le montrent

  /* ── Lecture : ce que les autres ont écrit ── */
  /** Applique des lignes du serveur au cahier local ; renvoie les pages apparues. */
  const absorb = useCallback(
    (id, rows, options) => {
      let newPages = [];
      collabBridge.update(id, (n) => {
        if (!n.collab) return n;
        const out = applyRows(n, rows, { me: meRef.current, ...options });
        newPages = out.newPages;
        return out.notebook;
      });
      // Ce qui vient d'arriver est à l'écran : l'effacer ensuite sera bien une suppression.
      const seen = present.current.get(id);
      if (seen) rows.forEach((r) => !r.deleted && seen.add(`${r.kind}:${r.elem_id}`));
      return newPages;
    },
    [collabBridge]
  );
  /** Une page apparue ici : on va chercher son contenu, même plus ancien que le curseur. */
  const fill = useCallback(
    async (id, newPages) => {
      if (!newPages.length) return;
      absorb(id, await api.fetchPageRows(id, newPages));
    },
    [absorb]
  );
  const pull = useCallback(
    (id) =>
      serial(id, async () => {
        const nb = collabBridge.read(id);
        if (!nb?.collab) return;
        const fresh = await api.fetchRows(id, nb.collab.seq || 0);
        if (!fresh.length) return;
        await fill(id, absorb(id, fresh));
        downloadMissingMedia(collabBridge.read(id)).catch(() => {});
      }),
    [absorb, collabBridge, fill, serial]
  );

  /* ── Écriture : ce que j'ai écrit ici part vers les autres ── */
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
        present.current.set(id, seenAfter(plan.keys, present.current.get(id), nb.collab.els));
        if (plan.lost.length) {
          // Écrasés ici par une écriture périmée : on les restaure, on ne les efface pas chez les autres.
          const wanted = new Set(plan.lost);
          const all = await api.fetchRows(id, 0);
          const rows = all.filter((r) => wanted.has(`${r.kind}:${r.elem_id}`));
          absorb(id, rows, { keepLocal: false, moveCursor: false });
        }
        const sig = mediaKeysSignature(nb);
        if (sig !== mediaSig.current.get(id)) {
          await uploadMissingMedia(nb);
          mediaSig.current.set(id, sig);
        }
        if (!plan.items.length) return;
        const results = await api.pushItems(id, plan.items);
        // Sur le cahier tel qu'il est maintenant : d'autres lignes ont pu arriver pendant l'envoi.
        const out = applyPushResults(collabBridge.read(id) || nb, plan.items, results);
        collabBridge.update(id, (n) => (n.collab ? { ...n, collab: { ...n.collab, els: out.notebook.collab.els } } : n));
        if (out.takeServer.length) {
          // Le serveur a gardé une autre version (modification simultanée) : on la reprend.
          collabBridge.update(id, (n) => (n.collab ? applyRows(n, out.takeServer, { keepLocal: false, me: meRef.current, moveCursor: false }).notebook : n));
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
    [absorb, collabBridge, serial]
  );

  const schedulePush = useCallback(
    (id, ms = PUSH_MS) => {
      const timers = pushTimers.current;
      const at = Date.now() + ms;
      // Un envoi déjà prévu plus tôt reste prévu : écrire sans s'arrêter ne le repousse pas.
      if (timers.has(id) && timers.get(id).at <= at) return;
      clearTimeout(timers.get(id)?.timer);
      const timer = setTimeout(() => {
        timers.delete(id);
        pushNow(id).catch((err) => {
          if (String(err?.message || err).includes('not_allowed')) refreshRef.current?.(); // mes droits ont peut-être changé
          else schedulePushRef.current?.(id, 4000); // hors ligne ou erreur passagère : on réessaie
        });
      }, ms);
      timers.set(id, { at, timer });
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
    const t = setInterval(all, 10_000);
    window.addEventListener('online', all);
    const timers = pushTimers.current;
    return () => {
      clearInterval(t);
      window.removeEventListener('online', all);
      timers.forEach((x) => clearTimeout(x.timer));
      timers.clear();
    };
  }, [me, collabBridge, schedulePush]);

  /* ── Fin du partage : chacun garde son cahier ── */
  const ended = useRef(new Set()); // une liste lue avant la fin ne doit pas le refaire « partagé »
  const detach = useCallback((id) => serial(id, async () => collabBridge.detach(id)), [collabBridge, serial]);
  /** Dernières écritures des autres et images, tant qu'on y a encore accès. */
  const lastRead = useCallback(
    async (id) => {
      await pull(id);
      const nb = collabBridge.read(id);
      return nb ? downloadMissingMedia(nb) : 0;
    },
    [collabBridge, pull]
  );
  const stopSharing = useCallback(
    async (nb) => {
      const { id } = nb;
      try {
        if (nb.collab.role === 'owner') {
          // Mes derniers traits partent d'abord : les invités les gardent aussi.
          await pushNow(id);
          await lastRead(id);
          await api.endSharing(id);
          ended.current.add(id);
          await lastRead(id).catch(() => {});
        } else {
          await lastRead(id).catch(() => {}); // hors ligne : je garde ce que j'ai déjà
          ended.current.add(id);
          markLeft(id);
          api.leave(id).then(() => markLeft(id, false)).catch(() => {}); // réessayé au prochain rafraîchissement
        }
      } catch (err) {
        toast.error('Partage non arrêté', { description: collabError(err, 'Vérifie ta connexion, puis réessaie.') });
        return;
      }
      await detach(id);
      setRows((r) => r.filter((x) => x.id !== id));
      setMembers(({ [id]: _gone, ...rest }) => rest);
      toast.success(nb.collab.role === 'owner' ? 'Partage arrêté' : 'Tu as quitté le partage', {
        description: `« ${nb.title} » reste dans ta bibliothèque.`,
      });
    },
    [detach, lastRead, pushNow]
  );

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

    // Départs et fins de partage en attente (faits hors ligne) : on réessaie.
    for (const id of left) {
      const row = list.find((r) => r.id === id);
      if (!row || row.deleted) markLeft(id, false);
      else (row.role === 'owner' ? api.endSharing(id) : api.leave(id)).catch(() => {});
    }

    for (const r of list) {
      const local = collabBridge.read(r.id);
      if (r.deleted) {
        if (local?.collab && !ended.current.has(r.id)) {
          await lastRead(r.id).catch(() => {});
          await detach(r.id);
          toast(`« ${r.title} » n’est plus partagé`, { description: 'Il reste dans ta bibliothèque.' });
        }
        continue;
      }
      if (left.has(r.id) || ended.current.has(r.id)) continue;
      const info = { id: r.id, role: r.role, ownerId: r.owner_id, ownerName: r.owner_name || 'un ami' };
      if (!local || !local.collab) {
        try {
          const rowsAll = await api.fetchRows(r.id, 0);
          const built = collabBridge.normalize(notebookFromRows(rowsAll, info, meRef.current));
          collabBridge.setAside(r.id, copyId(r.id)); // une copie gardée d'un ancien partage n'est pas écrasée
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
        await detach(n.id);
        toast(`Tu n’as plus accès à « ${n.title} »`, { description: 'Il reste dans ta bibliothèque.' });
      }
    }

    // Membres (visages) des cahiers partagés.
    const entries = await Promise.all(
      list.filter((r) => !r.deleted).map((r) => api.members(r.id).then((m) => [r.id, m]).catch(() => null))
    );
    setMembers((prev) => ({ ...prev, ...Object.fromEntries(entries.filter(Boolean)) }));
  }, [collabBridge, detach, lastRead, pull]);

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
  const openNotebooks = useCallback(() => [...myPage.current.keys()], []);
  useEffect(() => {
    if (!me) return undefined;
    let ch;
    const queued = new Map(); // cahier → lignes reçues, appliquées ensemble
    let flushTimer = null;
    const pullSoon = (id) => {
      const timers = pullTimers.current;
      if (timers.has(id)) return;
      timers.set(id, setTimeout(() => {
        timers.delete(id);
        pull(id).catch(() => {});
      }, 400));
    };
    const flush = () => {
      flushTimer = null;
      queued.forEach((rows, id) => {
        if (!collabBridge.read(id)?.collab) return;
        const newPages = absorb(id, rows, { moveCursor: false });
        if (newPages.length) fill(id, newPages).catch(() => {});
        if (rows.some((r) => ['image', 'page', 'meta'].includes(r.kind))) downloadMissingMedia(collabBridge.read(id)).catch(() => {});
      });
      queued.clear();
    };
    /** Tout relire : au retour du réseau ou du temps réel, et quand une notification arrive. */
    const catchUp = () => {
      collabBridge.all().forEach((n) => pull(n.id).catch(() => {}));
      debounced(refreshTimer, refresh, 100);
    };
    try {
      ch = api.openChannel(`collab-feed:${me}`, { config: { private: true } });
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'collab_elements' }, (p) => {
        const row = p.new;
        const id = row?.notebook_id || p.old?.notebook_id;
        if (!id) return;
        // La ligne elle-même est là (vérifiée par le serveur) : on l'applique sans la redemander.
        if (row?.data && row.seq) {
          if (!queued.has(id)) queued.set(id, []);
          queued.get(id).push(row);
          if (!flushTimer) flushTimer = setTimeout(flush, 30);
        }
        pullSoon(id); // puis le curseur avance, et rien de gros ou de manqué ne reste
      });
      ['collab_members', 'collab_invites', 'collab_notebooks'].forEach((table) =>
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => debounced(refreshTimer, refresh, 150))
      );
      ch.subscribe((status) => status === 'SUBSCRIBED' && catchUp());
    } catch {
      /* sans temps réel : relectures périodiques */
    }
    const visible = () => document.visibilityState === 'visible';
    const openPull = setInterval(() => visible() && openNotebooks().forEach((id) => pull(id).catch(() => {})), OPEN_PULL_MS);
    const invitePoll = setInterval(() => {
      if (!visible()) return;
      api.myInvites().then(setInvites).catch(() => {});
    }, 10_000);
    const pushed = ({ data }) => data?.type === 'senote-refresh' && catchUp();
    navigator.serviceWorker?.addEventListener('message', pushed);
    const timers = pullTimers.current;
    return () => {
      clearInterval(openPull);
      clearInterval(invitePoll);
      clearTimeout(flushTimer);
      navigator.serviceWorker?.removeEventListener('message', pushed);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      if (ch) api.removeChannel(ch);
    };
  }, [me, pull, refresh, absorb, fill, collabBridge, openNotebooks]);

  /* ── Présence : qui est dans quel cahier ── */
  const idsKey = rows
    .filter((r) => !r.deleted)
    .map((r) => `${r.id}:${r.role}`)
    .sort()
    .join(',');
  useEffect(() => {
    if (!me) return undefined;
    const roles = new Map(idsKey ? idsKey.split(',').map((k) => k.split(':')) : []);
    const wanted = new Set(roles.keys());
    channels.current.forEach((ch, id) => {
      if (!wanted.has(id) || ch.senoteRole !== roles.get(id)) {
        api.removeChannel(ch);
        channels.current.delete(id);
        audience.current.delete(id);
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
          // Une personne peut avoir deux onglets ou appareils : elle est là si l'un d'eux montre une page.
          const who = Object.entries(state).map(([userId, metas]) => ({ user_id: userId, page: metas.find((m) => m.page)?.page || null }));
          setPresence((p) => ({ ...p, [id]: who }));
          audience.current.set(id, Object.values(state).flat().filter((m) => m.page && m.d !== DEVICE).length);
          // Quelqu'un que la liste des membres ne connaît pas encore (il vient d'accepter) : on la relit.
          if (who.some((w) => !membersRef.current[id]?.some((m) => m.user_id === w.user_id))) {
            api.members(id).then((m) => setMembers((prev) => ({ ...prev, [id]: m }))).catch(() => {});
          }
        });
        ch.on('broadcast', { event: LIVE_EVENT }, ({ payload }) => {
          // Le serveur n'accepte la diffusion que d'un rédacteur (collab.sql). Ici en plus : pas d'un lecteur
          // connu, et seulement sur une page de CE cahier.
          const role = membersRef.current[id]?.find((m) => m.user_id === payload?.u)?.role;
          const here = collabBridge.read(id)?.sections?.some((s) => s.pages.some((p) => p.id === payload?.p));
          if (role !== 'viewer' && here) receiveLive(payload);
        });
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') ch.track({ d: DEVICE, page: document.visibilityState === 'hidden' ? null : myPage.current.get(id) || null });
        });
        ch.senoteRole = roles.get(id);
        channels.current.set(id, ch);
      } catch {
        /* présence indisponible : le cahier reste utilisable */
      }
    });
  }, [me, idsKey, collabBridge]);

  useEffect(
    () => () => {
      channels.current.forEach((ch) => api.removeChannel(ch));
      channels.current.clear();
    },
    []
  );

  // Écriture en direct : envoyée dès qu'un autre appareil montre le cahier, quelle que soit sa page.
  useEffect(() => {
    if (!me) return undefined;
    const bookOf = (pageId) => {
      for (const id of channels.current.keys()) {
        if (collabBridge.read(id)?.sections?.some((s) => s.pages.some((p) => p.id === pageId))) return id;
      }
      return null;
    };
    const channelFor = (pageId) => {
      const id = bookOf(pageId);
      const ch = id && channels.current.get(id);
      if (ch?.state !== 'joined' || !['owner', 'editor'].includes(collabBridge.read(id)?.collab?.role)) return null;
      return { id, ch };
    };
    setLiveSender({
      viewers: (pageId) => {
        const open = channelFor(pageId);
        return open ? audience.current.get(open.id) || 0 : 0;
      },
      send: (pageId, message) => {
        const open = channelFor(pageId);
        if (!open) return false;
        open.ch.send({ type: 'broadcast', event: LIVE_EVENT, payload: { ...message, u: me } });
        return true;
      },
    });
    return () => {
      setLiveSender(null);
      clearLive();
    };
  }, [me, collabBridge]);

  // App quittée ou écran éteint : je ne suis plus « là » ; au retour, à nouveau.
  useEffect(() => {
    const tell = (away) =>
      channels.current.forEach((ch, id) => {
        const page = away ? null : myPage.current.get(id) || null;
        if (myPage.current.has(id)) ch.track({ d: DEVICE, page }).catch?.(() => {});
      });
    const visibility = () => tell(document.visibilityState === 'hidden');
    const leave = () => tell(true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
    };
  }, []);

  /** Dit aux autres sur quelle page je suis (null : je ne suis pas dans le cahier). */
  const setOpenPage = useCallback((id, pageId) => {
    if (pageId) myPage.current.set(id, pageId);
    else myPage.current.delete(id);
    const ch = channels.current.get(id);
    if (ch) ch.track({ d: DEVICE, page: pageId || null }).catch?.(() => {});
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

  /** Rend un cahier ordinaire partageable : le même cahier devient partagé, sans copie ni corbeille. */
  const share = useCallback(
    async (nb) => {
      if (nb.collab) return nb.id;
      const items = notebookToItems(nb);
      const metaItem = items.find((i) => i.kind === 'meta');
      const id = await api.createCollab({ title: nb.title, cover: nb.cover, meta: metaItem?.data });
      const results = await api.pushItems(id, items);
      const myName = chosenName(me) || accountInfo(user).name;
      // La version la plus récente : ce qui a été écrit pendant l'envoi partira à la synchronisation suivante.
      const shared = trackInitial(
        { ...(collabBridge.read(nb.id) || nb), id, collab: { id, role: 'owner', ownerId: me, ownerName: myName } },
        items,
        results
      );
      uploadMissingMedia(shared).catch(() => toast('Certaines images n’ont pas pu être envoyées', { description: 'Elles le seront à la prochaine ouverture.' }));
      collabBridge.adopt(nb.id, shared);
      setRows((r) => [{ id, title: nb.title, role: 'owner', owner_id: me, owner_name: myName, member_count: 1, deleted: false }, ...r]);
      refresh();
      return id;
    },
    [collabBridge, me, refresh, user]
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
        if (accept) {
          // Invité de nouveau sur un cahier quitté : il doit revenir.
          const back = invitesRef.current.find((i) => i.id === inviteId)?.notebook_id;
          ended.current.delete(back);
          markLeft(back, false);
        }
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
        // Noté avant l'appel : hors ligne ou fermé trop tôt, le serveur l'apprendra au prochain rafraîchissement.
        markLeft(nb.id);
        const done = nb.collab.role === 'owner' ? api.endSharing(nb.id) : api.leave(nb.id);
        done.then(() => markLeft(nb.id, false)).catch(() => {});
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
      stopSharing,
    }),
    [rows, invites, members, presence, share, actions, pull, refresh, setOpenPage, stopSharing]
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
