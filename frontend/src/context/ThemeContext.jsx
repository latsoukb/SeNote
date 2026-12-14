import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { applyAccentTheme, DEFAULT_ACCENT, isValidAccent } from '../lib/accentThemes';
import { syncSystemChrome } from '../lib/systemChrome';

/** Préférence de thème : 'light' | 'dark' | 'system' (suit le réglage de la tablette). */
const THEME_PREFERENCES = ['light', 'dark', 'system'];

const ThemeContext = createContext({
  theme: 'light',
  themePreference: 'system',
  accent: DEFAULT_ACCENT,
  toggleTheme: () => {},
  setThemePreference: () => {},
  setAccent: () => {},
});

const darkQuery = () =>
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

export const ThemeProvider = ({ children }) => {
  const [themePreference, setThemePreferenceState] = useState(() => {
    if (typeof window === 'undefined') return 'system';
    const stored = localStorage.getItem('senote-theme');
    return THEME_PREFERENCES.includes(stored) ? stored : 'system';
  });

  const [systemDark, setSystemDark] = useState(() => Boolean(darkQuery()?.matches));

  useEffect(() => {
    const query = darkQuery();
    if (!query) return undefined;
    const onChange = (e) => setSystemDark(e.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const theme =
    themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;

  const [accent, setAccentState] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_ACCENT;
    const stored = localStorage.getItem('senote-accent');
    return isValidAccent(stored) ? stored : DEFAULT_ACCENT;
  });

  useEffect(() => {
    const root = document.documentElement;
    const isDark = theme === 'dark';
    root.classList.toggle('dark', isDark);
    applyAccentTheme(accent, isDark);
    localStorage.setItem('senote-theme', themePreference);
    localStorage.setItem('senote-accent', accent);
    syncSystemChrome(theme);
  }, [theme, themePreference, accent]);

  const setThemePreference = useCallback((next) => {
    if (THEME_PREFERENCES.includes(next)) setThemePreferenceState(next);
  }, []);

  const toggleTheme = useCallback(
    () => setThemePreferenceState(theme === 'dark' ? 'light' : 'dark'),
    [theme]
  );

  const setAccent = (next) => {
    if (isValidAccent(next)) setAccentState(next);
  };

  return (
    <ThemeContext.Provider
      value={{ theme, themePreference, accent, toggleTheme, setThemePreference, setAccent }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
