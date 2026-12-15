import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const SettingsContext = createContext(null);
const SETTINGS_KEY = 'senote-settings-v1';

const DEFAULT_SETTINGS = {
  scrollDirection: 'vertical', // web, défilement continu : 'vertical' | 'horizontal'
  pageTurnDirection: 'horizontal', // tablette, page qui tourne : 'horizontal' | 'vertical'
  autoAddPage: true,
  stylusOnly: true, // stylet écrit, doigt déplace (GoodNotes)
  googleDriveAutoSync: true,
  // null = automatique : activé, sauf sur un appareil avec peu de mémoire.
  transparencyEffects: null,
};

/** Barres translucides sauf choix contraire ou appareil faible (≤ 2 Go). */
export const resolveTransparencyEffects = (setting) => {
  if (typeof setting === 'boolean') return setting;
  const memory = typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined;
  return !(typeof memory === 'number' && memory <= 2);
};

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_SETTINGS;
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (e) {
      console.warn('Failed to load settings', e);
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
      console.warn('Failed to save settings', e);
    }
  }, [settings]);

  const transparencyOn = resolveTransparencyEffects(settings.transparencyEffects);

  useEffect(() => {
    document.documentElement.dataset.transparency = transparencyOn ? 'on' : 'off';
  }, [transparencyOn]);

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, transparencyOn }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
};
