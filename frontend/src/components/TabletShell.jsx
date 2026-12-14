import React from 'react';
import { Settings } from 'lucide-react';
import IconButton from './ui/icon-button';
import SettingsDialog from './SettingsDialog';
import TabletStatusBar from './TabletStatusBar';
import StudentWifiPanel from './StudentWifiPanel';
import StudentScreenLockGate from './StudentScreenLockGate';
import { TabletShellProvider, useTabletShell } from '../context/TabletShellContext';
import { useDeviceStatus } from '../hooks/useDeviceStatus';

const TabletShellFrame = ({ children }) => {
  const { settingsOpen, setSettingsOpen, settingsFocus, wifiOpen, setWifiOpen } = useTabletShell();
  const { refresh } = useDeviceStatus();

  return (
    <div className="tablet-shell h-dvh flex flex-col">
      <TabletStatusBar />
      <StudentScreenLockGate>
        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      </StudentScreenLockGate>
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        focusSection={settingsFocus}
        hideTrigger
      />
      <StudentWifiPanel
        open={wifiOpen}
        onOpenChange={(next) => {
          setWifiOpen(next);
          if (!next) refresh();
        }}
      />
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
