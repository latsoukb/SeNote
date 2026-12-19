import { supabase } from '../supabase';

/** Erreur de la voix. `code` : premium | quota | offline | busy | nospeech | auth | toolarge | server */
export class VoiceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Envoie un enregistrement à `senia-transcribe` (Premium) et renvoie le texte. */
export const transcribeAudio = async (blob, filename = 'audio.webm') => {
  if (!supabase) throw new VoiceError('server', 'Connexion indisponible.');
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  const token = data?.session?.access_token;
  if (!token) throw new VoiceError('auth', 'Ta session a expiré : reconnecte-toi.');

  const form = new FormData();
  form.set('audio', blob, filename);
  form.set('language', 'fr');

  let res;
  try {
    // Pas d'en-tête content-type : le navigateur ajoute la frontière du formulaire.
    res = await fetch(`${process.env.REACT_APP_SUPABASE_URL}/functions/v1/senia-transcribe`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, apikey: process.env.REACT_APP_SUPABASE_ANON_KEY },
      body: form,
    });
  } catch {
    throw new VoiceError('offline', 'Pas de connexion. La voix a besoin d’Internet pour transcrire.');
  }
  if (res.status === 403) throw new VoiceError('premium', 'La voix est réservée aux comptes Premium.');
  if (res.status === 401) throw new VoiceError('auth', 'Ta session a expiré : reconnecte-toi.');
  if (res.status === 413) throw new VoiceError('toolarge', 'Cet audio est trop lourd (10 Mo maximum).');
  if (res.status === 422) throw new VoiceError('nospeech', 'Je n’ai rien entendu. Réessaie en parlant plus près du micro.');
  if (res.status === 429) {
    const info = await res.json().catch(() => ({}));
    throw new VoiceError('quota', `Tu as atteint tes ${info.limit ?? 40} transcriptions d’aujourd’hui. Reviens demain.`);
  }
  if (res.status === 503) throw new VoiceError('busy', 'La transcription est très sollicitée. Réessaie dans une minute.');
  if (!res.ok) throw new VoiceError('server', 'La transcription n’a pas fonctionné pour le moment.');
  const json = await res.json().catch(() => ({}));
  if (!json.text) throw new VoiceError('nospeech', 'Je n’ai rien entendu. Réessaie en parlant plus près du micro.');
  return json.text;
};
