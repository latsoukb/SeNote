import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { sendToSenia } from '../lib/senia';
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

/**
 * État de SenIA partagé entre l'écran d'écriture et la bibliothèque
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
  const [level, setLevelState] = useState(loadLevel);
  const [quotaUsed, setQuotaUsed] = useState(loadQuotaUsed);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  // Enregistrement sur la tablette à chaque changement.
  useEffect(() => {
    const removed = saveConversations(conversations);
    if (removed > 0) {
      toast(`${removed} ancienne${removed > 1 ? 's' : ''} conversation${removed > 1 ? 's' : ''} effacée${removed > 1 ? 's' : ''}`, {
        description: 'SenIA garde les 30 conversations les plus récentes.',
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

  /** Marque la réponse de SenIA comme entièrement affichée (fin de l'écriture progressive). */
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
    async ({ text, page }) => {
      const trimmed = (text || '').trim();
      if ((!trimmed && !page) || pendingRef.current) return;
      pendingRef.current = true;
      setPending(true);

      const quotaExceeded = loadQuotaUsed() >= DAILY_QUOTA;
      const now = Date.now();
      const studentMessage = {
        id: makeId('m'),
        role: 'eleve',
        text: trimmed,
        pagePreview: page?.preview || null,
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
      if (!quotaExceeded) setQuotaUsed(incrementQuota());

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
        toast.error('SenIA ne répond pas pour le moment', { description: 'Réessaie dans un instant.' });
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [current, currentId, level]
  );

  const value = useMemo(
    () => ({
      conversations: [...conversations].sort((a, b) => b.updatedAt - a.updatedAt),
      current,
      currentId,
      level,
      setLevel,
      quotaUsed,
      quotaLeft: Math.max(0, DAILY_QUOTA - quotaUsed),
      pending,
      send,
      newConversation,
      openConversation,
      deleteConversation,
      finishStreaming,
    }),
    [conversations, current, currentId, level, setLevel, quotaUsed, pending, send, newConversation, openConversation, deleteConversation, finishStreaming]
  );

  return <SeniaContext.Provider value={value}>{children}</SeniaContext.Provider>;
};

export const useSenia = () => {
  const ctx = useContext(SeniaContext);
  if (!ctx) throw new Error('useSenia must be used inside SeniaProvider');
  return ctx;
};
