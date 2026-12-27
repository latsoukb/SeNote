import React from 'react';
import './App.css';
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { isNativeApp } from './lib/platform';
import { isSchoolEdition, isPublicEdition } from './lib/edition';
import PremiumPage from './pages/PremiumPage';
import { ThemeProvider } from './context/ThemeContext';
import { SettingsProvider } from './context/SettingsContext';
import { AuthProvider } from './context/AuthContext';
import AuthGate from './components/AuthGate';
import AccountScope from './components/AccountScope';
import { AccountRoleProvider } from './context/AccountRoleContext';
import RoleGate from './components/account/RoleGate';
import { EntitlementProvider } from './context/EntitlementContext';
import { NotesProvider } from './context/NotesContext';
import { SyncProvider } from './context/SyncContext';
import { OpenNotebooksProvider } from './context/OpenNotebooksContext';
import { SplitProvider } from './context/SplitContext';
import { StudentClassProvider } from './context/StudentClassContext';
import { SeniaProvider } from './context/SeniaContext';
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
import AdController from './components/AdController';
import { ReplayRecorder } from './components/ReplayConsent';
import ExamGuard from './components/exam/ExamGuard';
import PlanningReminders from './components/planning/PlanningReminders';
import PomodoroRunner from './components/pomodoro/PomodoroRunner';
import DevoirsWatcher from './components/devoirs/DevoirsWatcher';
import { FriendsProvider } from './context/FriendsContext';
import { CollabProvider } from './context/CollabContext';
import NotificationOpener from './components/friends/NotificationOpener';


function App() {
  React.useEffect(() => {
    ensureAppConfig();
    if (isSchoolEdition()) initKioskLock();
  }, []);

  const native = isNativeApp();
  const Router = native
    ? ({ children }) => <HashRouter>{children}</HashRouter>
    : ({ children }) => (
        <BrowserRouter basename={process.env.PUBLIC_URL || ''}>{children}</BrowserRouter>
      );

  const routes = (
    <Router>
      {!native && isSchoolEdition() && <StudentNotifications />}
      {isPublicEdition() && native && <AdController />}
      <ExamGuard />
      {isPublicEdition() && !native && <NotificationOpener />}
      {isPublicEdition() && <PlanningReminders />}
      <PomodoroRunner />
      <DevoirsWatcher />
      <Routes>
        <Route path="/" element={<Library />} />
        {isSchoolEdition() && <Route path="/view/:id" element={<CommViewer />} />}
        {isPublicEdition() && <Route path="/premium" element={<PremiumPage />} />}
        <Route path="/notebook/:id" element={<NotebookEditor />} />
        <Route path="/notebook/:id/page/:pageId" element={<NotebookEditor />} />
      </Routes>
    </Router>
  );

  return (
    <ErrorBoundary>
    <MotionConfig reducedMotion="user">
    <ThemeProvider>
      <AccessGate>
        <SettingsProvider>
         <AuthProvider>
          <AuthGate>
          <AccountScope>
          <AccountRoleProvider>
          <RoleGate>
          {isPublicEdition() && <ReplayRecorder />}
          <EntitlementProvider>
          <NotesProvider>
            <SyncProvider>
            <FriendsProvider>
            <CollabProvider>
            <GoogleDriveOAuthHandler />
            <OpenNotebooksProvider>
            <SplitProvider>
            <StudentClassProvider>
            <SeniaProvider>
              <div className="App bg-slate-50 dark:bg-chrome-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
                {native ? <TabletShell>{routes}</TabletShell> : routes}
                <Toaster />
              </div>
            </SeniaProvider>
            </StudentClassProvider>
            </SplitProvider>
            </OpenNotebooksProvider>
            </CollabProvider>
            </FriendsProvider>
            </SyncProvider>
          </NotesProvider>
          </EntitlementProvider>
          </RoleGate>
          </AccountRoleProvider>
          </AccountScope>
          </AuthGate>
         </AuthProvider>
        </SettingsProvider>
      </AccessGate>
    </ThemeProvider>
    </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
