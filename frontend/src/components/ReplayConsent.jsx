import { useEffect, useState, useSyncExternalStore } from 'react';
import ActionButton from './ui/action-button';
import BottomSheet from './ui/bottom-sheet';
import { useSync } from '../context/SyncContext';
import { readReplayConsent, subscribeReplayConsent, writeReplayConsent } from '../lib/replay';
import { setReplayAllowed } from '../lib/telemetry';

export const PRIVACY_PAGE = `${process.env.PUBLIC_URL || ''}/confidentialite.html`.replace(/^\/\//, '/');

export const useReplayConsent = () => useSyncExternalStore(subscribeReplayConsent, readReplayConsent);

/** Suit l'accord du compte ouvert ; tout s'arrête à la déconnexion ou au changement de compte. */
export const ReplayRecorder = () => {
  const consent = useReplayConsent();
  useEffect(() => {
    setReplayAllowed(consent === 'yes');
    return () => setReplayAllowed(false);
  }, [consent]);
  return null;
};

/** Laisse l'accueil s'afficher avant de demander. */
const ASK_AFTER_MS = 1500;
const messageShown = () => Boolean(document.querySelector('[data-sonner-toast]'));

/**
 * Demande posée une fois par compte, sur « Mes cahiers », jamais dans un cahier.
 * Si Google Drive vient d'être proposé, elle attend le retour suivant sur l'accueil : pas deux demandes de suite.
 * Les deux réponses ont le même poids, et fermer la feuille vaut refus.
 */
const ReplayConsent = () => {
  const consent = useReplayConsent();
  const { showPrompt: driveAsks } = useSync();
  const [ready, setReady] = useState(false);
  const [driveAsked, setDriveAsked] = useState(false);
  const waiting = consent === null && !driveAsks && !driveAsked;

  useEffect(() => {
    if (driveAsks) setDriveAsked(true);
  }, [driveAsks]);

  useEffect(() => {
    if (!waiting) {
      setReady(false);
      return undefined;
    }
    // Un message en bas de l'écran couvrirait les deux réponses : on attend qu'il soit parti.
    const t = setInterval(() => {
      if (messageShown()) return;
      clearInterval(t);
      setReady(true);
    }, ASK_AFTER_MS);
    return () => clearInterval(t);
  }, [waiting]);

  return (
    <BottomSheet
      open={waiting && ready}
      onOpenChange={(open) => !open && writeReplayConsent(false)}
      title="Autoriser des vidéos d’utilisation ?"
      description="Elles nous montrent ce qui bloque dans SeNote."
      footer={
        <>
          <ActionButton className="flex-1" onClick={() => writeReplayConsent(false)}>
            Refuser
          </ActionButton>
          <ActionButton className="flex-1" onClick={() => writeReplayConsent(true)}>
            Accepter
          </ActionButton>
        </>
      }
    >
      <ul className="space-y-2 pb-2 type-callout text-ui-label-2">
        <li>Une séance sur dix est enregistrée : les écrans ouverts et les boutons touchés.</li>
        <li>Les textes et les images sont masqués. Tes pages et ton écriture n’y sont jamais.</li>
        <li>Les vidéos vont à PostHog, en Europe. Si tu refuses, SeNote marche pareil.</li>
        <li>
          Tu peux changer d’avis dans Réglages, rubrique Confidentialité.{' '}
          <a className="underline" href={PRIVACY_PAGE} target="_blank" rel="noreferrer">
            En savoir plus
          </a>
        </li>
      </ul>
    </BottomSheet>
  );
};

export default ReplayConsent;
