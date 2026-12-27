import { track } from '../lib/telemetry';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { splitAttachments, withEarlierDocuments } from '../lib/senia/attachments';
import { toast } from 'sonner';
import { isSeniaLive, sendToSenia } from '../lib/senia';
import { useAuth } from './AuthContext';
import { useAccountRole } from './AccountRoleContext';
import {
  DAILY_QUOTA,
  incrementQuota,
  loadConversations,
  loadLevel,
  loadQuotaUsed,
  saveConversations,
  saveLevel,
} from '../lib/senia/storage';
import { notifyUndo } from '../lib/notify';
import { isPublicEdition } from '../lib/edition';
import { supabase } from '../lib/supabase';
import { loadByok, onByokChange } from '../lib/senia/byok';
import { loadUseOwnAi, saveUseOwnAi } from '../lib/senia/ownAi';
import { QuotaError } from '../lib/senia/publicProvider';

/**
 * État de SeNia partagé entre l'écran d'écriture et la bibliothèque
 * (décision 6 : deux points d'entrée, une seule conversation).
 */
const SeniaContext = createContext(null);

const makeId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const titleFrom = (text) => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Page jointe';
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean;
};

export const SeniaProvider = ({ children }) => {
  // Au démarrage, aucune réponse n'est « en cours d'écriture ».
  const [conversations, setConversations] = useState(() =>
    loadConversations().map((c) => ({
      ...c,
      messages: c.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    }))
  );
  const [currentId, setCurrentId] = useState(() => loadConversations()[0]?.id ?? null);
  const [ownLevel, setLevelState] = useState(loadLevel);
  const { account } = useAccountRole();
  // Élève d'une classe : le niveau de l'enseignant remplace le sien (le serveur l'impose de toute façon).
  const classLevel = account?.class || null;
  const level = useMemo(
    () => (classLevel ? { level: classLevel.level, series: classLevel.series || null } : ownLevel),
    [classLevel, ownLevel]
  );
  const [quotaUsed, setQuotaUsed] = useState(loadQuotaUsed);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  // Vrai SeNia : quota du serveur ({ used, limit }) et clé personnelle éventuelle (prend le relais, sans limite).
  const live = isSeniaLive(useAuth().user);
  const [serverQuota, setServerQuota] = useState(null);
  const [byok, setByok] = useState(null);
  const [useOwnAi, setUseOwnAiState] = useState(loadUseOwnAi);
  const setUseOwnAi = useCallback((on) => {
    saveUseOwnAi(on);
    setUseOwnAiState(on);
  }, []);

  useEffect(() => {
    if (!live) return undefined;
    let alive = true;
    const refresh = () => loadByok().then((v) => alive && setByok(v));
    refresh();
    const off = onByokChange(refresh); // la clé a été ajoutée ou retirée dans les Réglages
    return () => {
      alive = false;
      off();
    };
  }, [live]);

  // Quota restant côté serveur, au démarrage.
  useEffect(() => {
    if (!live || !supabase) return;
    supabase
      .rpc('senia_quota')
      .then(({ data }) => {
        const row = Array.isArray(data) ? data[0] : data;
        if (row) setServerQuota({ used: row.used, limit: row.daily_limit });
      })
      .catch(() => {});
  }, [live]);

  // Enregistrement sur la tablette à chaque changement.
  useEffect(() => {
    const removed = saveConversations(conversations);
    if (removed > 0) {
      toast(`${removed} ancienne${removed > 1 ? 's' : ''} conversation${removed > 1 ? 's' : ''} effacée${removed > 1 ? 's' : ''}`, {
        description: 'SeNia garde les 30 conversations les plus récentes.',
      });
    }
  }, [conversations]);

  const current = conversations.find((c) => c.id === currentId) || null;

  const setLevel = useCallback((value) => {
    setLevelState(value);
    saveLevel(value);
  }, []);

  const newConversation = useCallback(() => setCurrentId(null), []);
  const openConversation = useCallback((id) => setCurrentId(id), []);

  const deleteConversation = useCallback(
    (id) => {
      const removed = conversations.find((c) => c.id === id);
      if (!removed) return;
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (currentId === id) setCurrentId(null);
      notifyUndo('Conversation effacée', {
        description: removed.title,
        onUndo: () => setConversations((prev) => (prev.some((c) => c.id === id) ? prev : [...prev, removed])),
      });
    },
    [conversations, currentId]
  );

  /** Marque la réponse de SeNia comme entièrement affichée (fin de l'écriture progressive). */
  const finishStreaming = useCallback((conversationId, messageId) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, streaming: false } : m)) }
          : c
      )
    );
  }, []);

  /** Envoie un message de l'élève, avec éventuellement sa page ({ image, preview }). */
  const send = useCallback(
    async ({ text, page, attachments = [] }) => {
      const trimmed = (text || '').trim();
      const files = attachments.length ? attachments : [];
      if ((!trimmed && !page && !files.length) || pendingRef.current) return;
      pendingRef.current = true;
      setPending(true);

      const quotaExceeded = !live && loadQuotaUsed() >= DAILY_QUOTA;
      const now = Date.now();
      const studentMessage = {
        id: makeId('m'),
        role: 'eleve',
        text: trimmed,
        pagePreview: page?.preview || null,
        // Vrai SeNia : aperçus d'images/pages, noms des documents et texte relu pour les questions suivantes.
        ...(files.length
          ? {
              previews: files.map((a) => a.preview).filter(Boolean),
              files: files.filter((a) => a.kind === 'document').map((a) => ({ name: a.name, fromAudio: Boolean(a.fromAudio) })),
              docs: splitAttachments(files).documents,
            }
          : {}),
        createdAt: now,
      };

      let conversationId = currentId;
      let history = current?.messages || [];
      if (!conversationId) {
        conversationId = makeId('c');
        const conversation = {
          id: conversationId,
          title: titleFrom(trimmed),
          createdAt: now,
          updatedAt: now,
          messages: [studentMessage],
        };
        history = [];
        setConversations((prev) => [conversation, ...prev]);
        setCurrentId(conversationId);
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId ? { ...c, updatedAt: now, messages: [...c.messages, studentMessage] } : c
          )
        );
      }
      if (!live && !quotaExceeded) setQuotaUsed(incrementQuota());

      if (live) {
        track('senia_used', { mode: page ? 'page' : files.some((a) => a.fromAudio) ? 'voice' : files.length ? 'file' : 'text' });
        // Vrai SeNia : réponse écrite au fil de l'eau, quota décidé par le serveur.
        const seniaId = makeId('m');
        const upsert = (textNow, extra = {}) =>
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== conversationId) return c;
              const exists = c.messages.some((m) => m.id === seniaId);
              return {
                ...c,
                updatedAt: Date.now(),
                messages: exists
                  ? c.messages.map((m) => (m.id === seniaId ? { ...m, text: textNow, partial: false, ...extra } : m))
                  : [...c.messages, { id: seniaId, role: 'senia', text: textNow, kind: 'answer', streaming: false, createdAt: Date.now(), ...extra }],
              };
            })
          );
        try {
          const sent = splitAttachments(files);
          const reply = await sendToSenia({
            live,
            history,
            text: trimmed,
            images: sent.images,
            documents: withEarlierDocuments(history, sent.documents),
            level,
            onDelta: (t) => upsert(t, { partial: true }),
          });
          upsert(reply.text, reply.via ? { via: reply.via, provider: reply.provider, fallback: Boolean(reply.fallback) } : {});
          if (reply.quota) setServerQuota({ used: reply.quota.used, limit: reply.quota.limit });
        } catch (err) {
          if (err instanceof QuotaError) {
            setServerQuota({ used: err.used, limit: err.limit });
            upsert(
              isPublicEdition()
                ? `Tu as utilisé tes ${err.limit} messages d’aujourd’hui. Reviens demain, passe à Premium (plus de messages par jour) ou connecte Gemini dans les Réglages : sans limite de notre côté.`
                : `Tu as utilisé tes ${err.limit} messages d’aujourd’hui. Reviens demain, ou connecte Gemini dans les Réglages.`,
              { kind: 'quota' }
            );
          } else if (err?.code === 'saturated') {
            upsert(err.message, { kind: 'saturated' });
          } else {
            upsert(err?.message || 'SeNia ne répond pas pour le moment. Réessaie dans un instant.', { kind: 'error' });
          }
        } finally {
          pendingRef.current = false;
          setPending(false);
        }
        return;
      }

      try {
        const reply = await sendToSenia({
          history,
          text: trimmed,
          image: page?.image || null,
          level,
          quotaExceeded,
        });
        const seniaMessage = {
          id: makeId('m'),
          role: 'senia',
          text: reply.text,
          kind: reply.kind,
          streaming: true,
          createdAt: Date.now(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, updatedAt: Date.now(), messages: [...c.messages, seniaMessage] }
              : c
          )
        );
      } catch {
        toast.error('SeNia ne répond pas pour le moment', { description: 'Réessaie dans un instant.' });
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [current, currentId, level, live]
  );

  const value = useMemo(
    () => ({
      conversations: [...conversations].sort((a, b) => b.updatedAt - a.updatedAt),
      current,
      currentId,
      level,
      levelLocked: Boolean(classLevel),
      setLevel,
      quotaUsed,
      quotaLeft: live
        ? byok || !serverQuota
          ? Infinity
          : Math.max(0, serverQuota.limit - serverQuota.used)
        : Math.max(0, DAILY_QUOTA - quotaUsed),
      usingOwnKey: Boolean(byok),
      // Fournisseur de la clé connectée (null sans clé) et interrupteur « Passer à Gemini ».
      ownProvider: byok?.provider || null,
      useOwnAi,
      setUseOwnAi,
      pending,
      send,
      newConversation,
      openConversation,
      deleteConversation,
      finishStreaming,
    }),
    [conversations, current, currentId, level, classLevel, setLevel, quotaUsed, live, byok, useOwnAi, setUseOwnAi, serverQuota, pending, send, newConversation, openConversation, deleteConversation, finishStreaming]
  );

  return <SeniaContext.Provider value={value}>{children}</SeniaContext.Provider>;
};

export const useSenia = () => {
  const ctx = useContext(SeniaContext);
  if (!ctx) throw new Error('useSenia must be used inside SeniaProvider');
  return ctx;
};
