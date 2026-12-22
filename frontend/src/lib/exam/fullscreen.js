import { isNativeApp } from '../platform';

/** Plein écran pendant l'épreuve. Un refus (navigateur, appareil) est sans conséquence. */
export const enterFullscreen = async () => {
  try {
    if (isNativeApp()) await (await import('@capacitor/status-bar')).StatusBar.hide();
    else await document.documentElement.requestFullscreen?.();
  } catch {
    /* écran normal */
  }
};

export const exitFullscreen = async () => {
  try {
    if (isNativeApp()) await (await import('@capacitor/status-bar')).StatusBar.show();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* déjà sorti */
  }
};
