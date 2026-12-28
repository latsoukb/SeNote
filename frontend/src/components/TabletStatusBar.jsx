import React from 'react';
import {
  Battery,
  BatteryCharging,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useDeviceStatus } from '../hooks/useDeviceStatus';
import { useTabletShell } from '../context/TabletShellContext';
import { lockEnd, useSchoolLock } from '../lib/kioskLock';

const formatClock = (date) =>
  date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const formatDate = (date) =>
  date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

const BatteryIcon = ({ level, charging }) => {
  // Couleurs sémantiques seulement quand il faut alerter (charge, batterie faible).
  if (charging) return <BatteryCharging size={16} aria-hidden="true" className="shrink-0 text-emerald-600 dark:text-emerald-400" />;
  const tone =
    level <= 15 ? 'text-red-600 dark:text-red-400' : level <= 30 ? 'text-amber-600 dark:text-amber-400' : '';
  return <Battery size={16} aria-hidden="true" className={`shrink-0 ${tone}`} />;
};

/** Wi‑Fi à gauche · heure au centre · batterie à droite. */
const TabletStatusBar = () => {
  const { openWifiPanel } = useTabletShell();
  const { status, clock } = useDeviceStatus();
  const lock = useSchoolLock();

  const wifiLabel = status.wifiConnected
    ? status.wifiSsid || 'Connecté'
    : status.wifiEnabled
      ? 'Wi‑Fi'
      : 'Wi‑Fi off';

  return (
    <header
      className="tablet-os-bar material-bar shrink-0 z-50 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 sm:px-3 type-footnote text-ui-label shadow-[0_0.5px_0_hsl(var(--ui-separator))]"
      role="banner"
      aria-label="Barre système"
    >
      <button
        type="button"
        onClick={openWifiPanel}
        className="flex h-full min-h-9 min-w-0 items-center gap-1.5 justify-self-start rounded-lg px-3 outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500"
        aria-label={`Wi‑Fi : ${wifiLabel}`}
      >
        {status.wifiConnected ? (
          <Wifi size={16} aria-hidden="true" className="shrink-0" />
        ) : (
          <WifiOff size={16} aria-hidden="true" className="shrink-0 text-ui-label-3" />
        )}
        <span className="truncate max-w-[8rem] sm:max-w-[10rem]">{wifiLabel}</span>
      </button>

      <div className="flex flex-col items-center leading-tight justify-self-center px-1">
        <time dateTime={clock.toISOString()} className="font-semibold tabular-nums">
          {formatClock(clock)}
        </time>
        {lock.locked ? (
          <span className="type-caption text-ui-label-2" role="status">
            {lock.clockDoubt ? 'Connecte le Wi‑Fi pour remettre l’heure' : `SeNote seulement jusqu’à ${lockEnd(lock.until)}`}
          </span>
        ) : (
          <span className="type-caption capitalize text-ui-label-2 hidden sm:inline">{formatDate(clock)}</span>
        )}
      </div>

      <div
        className="flex items-center gap-1 justify-self-end tabular-nums px-1"
        aria-label={`Batterie ${status.batteryLevel} pour cent${status.batteryCharging ? ', en charge' : ''}`}
      >
        <BatteryIcon level={status.batteryLevel} charging={status.batteryCharging} />
        <span>{status.batteryLevel > 0 ? `${status.batteryLevel}%` : '—'}</span>
      </div>
    </header>
  );
};

export default TabletStatusBar;
