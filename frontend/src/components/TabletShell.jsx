import React, { useCallback, useState } from 'react';
import { Settings } from 'lucide-react';
import IconButton from './ui/icon-button';
import SettingsDialog from './SettingsDialog';
import TabletStatusBar from './TabletStatusBar';
import StudentWifiPanel from './StudentWifiPanel';
import StudentScreenLockGate from './StudentScreenLockGate';
import { TabletShellProvider, useTabletShell } from '../context/TabletShellContext';
import { useDeviceStatus } from '../hooks/useDeviceStatus';
import { isSchoolEdition } from '../lib/edition';

/** Panneau Wi‑Fi de la barre système (édition école uniquement). */
const WifiPanelHost = () => {
  const { wifiOpen, setWifiOpen } = useTabletShell();
  const { refresh } = useDeviceStatus();
  return (
    <StudentWifiPanel
      open={wifiOpen}
      onOpenChange={(next) => {
        setWifiOpen(next);
        if (!next) refresh();
      }}
    />
  );
};

const TabletShellFrame = ({ children }) => {
  const { settingsOpen, setSettingsOpen, settingsFocus } = useTabletShell();
  const school = isSchoolEdition();

  return (
    <div className="tablet-shell h-dvh flex flex-col">
      {school ? <TabletStatusBar /> : null}
      <StudentScreenLockGate>
        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      </StudentScreenLockGate>
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        focusSection={settingsFocus}
        hideTrigger
      />
      {school ? <WifiPanelHost /> : null}
    </div>
  );
};

/** Enveloppe tablette : barre système + Wi‑Fi / paramètres in-app. */
export default function TabletShell({ children }) {
  return (
    <TabletShellProvider>
      <TabletShellFrame>{children}</TabletShellFrame>
    </TabletShellProvider>
  );
}

/** Bouton Réglages (une seule instance dans l'app, pas dans la barre système). */
export function SettingsTrigger({ className }) {
  const shell = useTabletShell();

  if (shell) {
    return (
      <IconButton
        icon={Settings}
        label="Réglages"
        className={className}
        onClick={() => shell.openSettings()}
      />
    );
  }

  return <SettingsDialog trigger={<IconButton icon={Settings} label="Réglages" className={className} />} />;
}

/**
 * Ouvrir les Réglages depuis un menu (« ⋯ » de l'écran d'écriture).
 * Tablette : panneau du cadre ; web : fenêtre locale à rendre avec `settingsDialog`.
 */
export function useSettingsLauncher() {
  const shell = useTabletShell();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(null);
  /** `section` (facultatif) : rubrique à ouvrir, ex. 'ia'. */
  const openSettings = useCallback(
    (arg) => {
      // Utilisé aussi comme gestionnaire de clic : on ignore tout ce qui n'est pas un nom de rubrique.
      const section = typeof arg === 'string' ? arg : undefined;
      if (shell) return shell.openSettings(section);
      setFocus(section || null);
      setOpen(true);
      return undefined;
    },
    [shell]
  );
  const settingsDialog = shell ? null : (
    <SettingsDialog open={open} onOpenChange={setOpen} focusSection={focus} hideTrigger />
  );
  return { openSettings, settingsDialog };
}
