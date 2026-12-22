import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { isPublicEdition } from '../lib/edition';
import { isNativeApp } from '../lib/platform';
import { useAuth } from '../context/AuthContext';
import { useEntitlement } from '../context/EntitlementContext';
import { decideOpenAd, routeKind } from '../lib/ads/policy';
import { loadLastActive, saveLastActive } from '../lib/ads/openTracker';
import { showInterstitial } from '../lib/ads/admob';
import { loadSession } from '../lib/exam/store';

const TICK_MS = 500;
const ACTIVE_BEAT_MS = 60_000;

/**
 * Pub à l'ouverture de l'app (comptes gratuits, Android, édition publique). Ne dessine rien :
 * il relève les ouvertures, interroge `decideOpenAd` et déclenche l'interstitiel si elle dit oui.
 */
const AdController = () => {
  const { user } = useAuth();
  const { premium, profileKnown } = useEntitlement();
  const location = useLocation();

  // Valeurs courantes, lues par le minuteur sans relancer la boucle à chaque rendu.
  const live = useRef({});
  live.current = {
    signedIn: Boolean(user),
    premium,
    profileKnown,
    route: routeKind(location.pathname, location.search),
  };

  useEffect(() => {
    if (!isPublicEdition() || !isNativeApp()) return undefined;

    let open = null; // { at, prev, firstLaunch, shown, done }
    let timer = null;
    let beat = null;
    let listener = null;
    let dead = false;

    const stopTimer = () => {
      clearInterval(timer);
      timer = null;
    };

    const tick = () => {
      if (!open || open.done) return stopTimer();
      const now = Date.now();
      const { action } = decideOpenAd({
        publicEdition: true,
        native: true,
        signedIn: live.current.signedIn,
        profileKnown: live.current.profileKnown,
        premium: live.current.premium,
        firstLaunch: open.firstLaunch,
        prevActiveAt: open.prev,
        openAt: open.at,
        now,
        shown: open.shown,
        route: live.current.route,
        // Jamais de pub pendant une épreuve.
        dialogOpen: Boolean(loadSession() || document.querySelector('[role="dialog"], [role="alertdialog"]')),
      });
      if (action === 'wait') return undefined;
      open.done = true;
      stopTimer();
      if (action === 'show') {
        open.shown = true;
        showInterstitial().finally(() => saveLastActive(Date.now()));
      }
      return undefined;
    };

    const startOpen = () => {
      const prev = loadLastActive();
      open = { at: Date.now(), prev, firstLaunch: prev === 0, shown: false, done: false };
      saveLastActive(open.at); // l'ouverture compte tout de suite, pub ou non
      stopTimer();
      timer = setInterval(tick, TICK_MS);
    };

    const onState = (active) => {
      if (active) {
        startOpen();
        beat = setInterval(() => saveLastActive(Date.now()), ACTIVE_BEAT_MS);
      } else {
        saveLastActive(Date.now());
        clearInterval(beat);
        stopTimer();
      }
    };

    startOpen();
    beat = setInterval(() => saveLastActive(Date.now()), ACTIVE_BEAT_MS);
    (async () => {
      const { App } = await import('@capacitor/app');
      const l = await App.addListener('appStateChange', ({ isActive }) => onState(isActive));
      if (dead) l.remove();
      else listener = l;
    })().catch(() => {});

    return () => {
      dead = true;
      stopTimer();
      clearInterval(beat);
      listener?.remove?.();
    };
  }, []);

  return null;
};

export default AdController;
