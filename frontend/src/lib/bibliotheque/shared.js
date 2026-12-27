/**
 * Documents proposés par les utilisateurs (édition publique, compte connecté). Serveur : `supabase/library.sql`
 * et la fonction `library-review`. Tant qu'ils ne sont pas installés, l'application ne montre rien de tout cela.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { isPublicEdition } from '../edition';
import { useAuth } from '../../context/AuthContext';

export const MAX_SHARED_BYTES = 10 * 1024 * 1024;
export const PUBLISH_LICENCES = [
  { id: 'oeuvre-auteur', label: 'Je l’ai écrit moi-même' },
  { id: 'creative-commons', label: 'Licence Creative Commons' },
  { id: 'sujet-officiel', label: 'Sujet officiel d’examen' },
  { id: 'autorisation-ecrite', label: 'J’ai une autorisation écrite' },
];

export const toDoc = (row, mine) => ({
  id: `u-${row.id}`,
  submissionId: row.id,
  titre: row.titre,
  niveau: row.niveau,
  matiere: row.matiere,
  annee: row.annee || undefined,
  genre: row.genre,
  source: row.source,
  licence: {
    type: row.licence,
    version: 'Creative Commons',
    detail: row.licence === 'oeuvre-auteur' ? 'la personne qui le publie' : row.source,
  },
  taille: row.size_bytes,
  path: row.file_path,
  status: row.status,
  mine,
});

/** `docs` : les publiés. `mine` : mes envois pas encore publiés. `available` : le serveur est installé. */
export const useShared = () => {
  const { user } = useAuth() || {};
  const [state, setState] = useState({ available: false, docs: [], mine: [] });
  const userId = user?.id;
  const refresh = useCallback(async () => {
    if (!supabase || !userId || !isPublicEdition()) return setState({ available: false, docs: [], mine: [] });
    const { data, error } = await supabase
      .from('library_submissions')
      .select('id,titre,niveau,matiere,annee,genre,source,licence,file_path,size_bytes,status')
      .in('status', ['published', 'pending', 'review', 'rejected'])
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) return undefined; // hors ligne ou pas installé : on garde ce qu'on avait
    const own = await supabase.rpc('library_mine');
    const mine = new Set(own.data || []);
    const all = data.map((r) => toDoc(r, mine.has(r.id)));
    return setState({
      available: true,
      docs: all.filter((d) => d.status === 'published'),
      mine: all.filter((d) => d.mine && d.status !== 'published'),
    });
  }, [userId]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { ...state, refresh };
};

export const sharedUrl = async (path) => {
  const { data, error } = await supabase.storage.from('library').createSignedUrl(path, 600);
  if (error) throw new Error('Ce document n’est plus disponible.');
  return data.signedUrl;
};

/** Dépose le PDF puis le fait filtrer. Renvoie `review` (attend une personne) ou `rejected`. */
export const publish = async (file, info) => {
  if (file.size > MAX_SHARED_BYTES) throw new Error('Le PDF dépasse 10 Mo.');
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') throw new Error('Ce fichier n’est pas un PDF.');
  const path = `${crypto.randomUUID()}.pdf`; // rien qui désigne la personne
  const up = await supabase.storage.from('library').upload(path, file, { contentType: 'application/pdf' });
  if (up.error) {
    // Refus de la base (règle `library_upload`) : la limite du jour, pas le réseau.
    const refused = /row-level security|unauthorized/i.test(up.error.message) || Number(up.error.statusCode) === 403;
    throw new Error(refused ? 'Cinq envois par jour au maximum. Reviens demain.' : 'Envoi impossible. Vérifie ta connexion.');
  }
  const { data: id, error } = await supabase.rpc('library_submit', {
    p_titre: info.titre,
    p_niveau: info.niveau,
    p_matiere: info.matiere,
    p_annee: info.annee ? Number(info.annee) : null,
    p_genre: info.genre,
    p_source: info.source,
    p_licence: info.licence,
    p_path: path,
    p_size: file.size,
  });
  if (error) {
    throw new Error(/daily_limit/.test(error.message) ? 'Cinq envois par jour au maximum. Reviens demain.' : 'Envoi refusé. Vérifie les champs.');
  }
  // Sans réponse du filtre, le document attend : rien n'est publié tout seul.
  const review = await supabase.functions.invoke('library-review', { body: { id } });
  return review.data?.status || 'review';
};

export const report = async (submissionId, reason) => {
  const { error } = await supabase.rpc('library_report', { p_id: submissionId, p_reason: reason });
  if (error) throw new Error('Signalement non envoyé. Réessaie plus tard.');
};

export const withdraw = async (submissionId) => {
  const { error } = await supabase.rpc('library_withdraw', { p_id: submissionId });
  if (error) throw new Error('Retrait impossible. Réessaie plus tard.');
};
