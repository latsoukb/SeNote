import React from 'react';
import './App.css';
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { isNativeApp } from './lib/platform';
import { ThemeProvider } from './context/ThemeContext';
import { SettingsProvider } from './context/SettingsContext';
import { NotesProvider } from './context/NotesContext';
import { OpenNotebooksProvider } from './context/OpenNotebooksContext';
import { StudentClassProvider } from './context/StudentClassContext';
import Library from './pages/Library';
import NotebookEditor from './pages/NotebookEditor';
import CommViewer from './pages/CommViewer';
import StudentNotifications from './components/StudentNotifications';
import { Toaster } from './components/ui/sonner';
import AccessGate from './components/AccessGate';
import ErrorBoundary from './components/ErrorBoundary';
import GoogleDriveOAuthHandler from './components/GoogleDriveOAuthHandler';
import { ensureAppConfig } from './lib/appConfig';
import { initKioskLock } from './lib/kioskLock';
import TabletShell from './components/TabletShell';

// Page de démonstration des fondations de la refonte (lot 1), en développement seulement.
const FoundationsDemo =
  process.env.NODE_ENV !== 'production' ? React.lazy(() => import('./pages/FoundationsDemo')) : null;
// Prototype jetable du geste pour tourner la page (lot 5), en développement seulement.
const PageTurnPrototype =
  process.env.NODE_ENV !== 'production' ? React.lazy(() => import('./pages/PageTurnPrototype')) : null;

function App() {
  React.useEffect(() => {
    ensureAppConfig();
    initKioskLock();
  }, []);

  const native = isNativeApp();
  const Router = native
    ? ({ children }) => <HashRouter>{children}</HashRouter>
    : ({ children }) => (
        <BrowserRouter basename={process.env.PUBLIC_URL || ''}>{children}</BrowserRouter>
      );

  const routes = (
    <Router>
      {!native && <StudentNotifications />}
      <Routes>
        <Route path="/" element={<Library />} />
        <Route path="/view/:id" element={<CommViewer />} />
        <Route path="/notebook/:id" element={<NotebookEditor />} />
        <Route path="/notebook/:id/page/:pageId" element={<NotebookEditor />} />
        {PageTurnPrototype && (
          <Route
            path="/prototype-tourner-page"
            element={
              <React.Suspense fallback={null}>
                <PageTurnPrototype />
              </React.Suspense>
            }
          />
        )}
        {FoundationsDemo && (
          <Route
            path="/fondations"
            element={
              <React.Suspense fallback={null}>
                <FoundationsDemo />
              </React.Suspense>
            }
          />
        )}
      </Routes>
    </Router>
  );

  return (
    <ErrorBoundary>
    <MotionConfig reducedMotion="user">
    <AccessGate>
      <ThemeProvider>
        <SettingsProvider>
          <NotesProvider>
            <GoogleDriveOAuthHandler />
            <OpenNotebooksProvider>
            <StudentClassProvider>
              <div className="App bg-slate-50 dark:bg-chrome-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
                {native ? <TabletShell>{routes}</TabletShell> : routes}
                <Toaster />
              </div>
            </StudentClassProvider>
            </OpenNotebooksProvider>
          </NotesProvider>
        </SettingsProvider>
      </ThemeProvider>
    </AccessGate>
    </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
