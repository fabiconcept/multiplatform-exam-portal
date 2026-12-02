import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import Sidebar from './components/Sidebar';
import { listRecords, onOfflineChange } from './lib/offline';
import { syncPendingOffline } from './lib/sync';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Exams from './pages/Exams';
import ExamSetup from './pages/ExamSetup';
import Practice from './pages/Practice';
import SessionResult from './pages/SessionResult';
import History from './pages/History';

function Splash() {
  return (
    <div className="flex h-screen items-center justify-center bg-background-50">
      <div className="flex flex-col items-center gap-3">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500 text-2xl font-black text-neutral-900 shadow-glow">
          E
        </div>
        <p className="text-sm text-neutral-500">Loading Examinery…</p>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Splash />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppLayout() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const wasOnline = useRef(navigator.onLine);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshPending = useCallback(async () => {
    try {
      const records = await listRecords();
      setPending(records.filter((r) => r.status === 'completed').length);
    } catch {
      // store unavailable — keep the previous count
    }
  }, []);

  const showNote = useCallback((note: string | null) => {
    setSyncNote(note);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    if (note) {
      noteTimer.current = setTimeout(() => setSyncNote(null), 6000);
    }
  }, []);

  const runSync = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const out = await syncPendingOffline();
      if (out.synced > 0) {
        showNote(`Synced ${out.synced} exam${out.synced === 1 ? '' : 's'}`);
      } else if (out.error) {
        showNote(out.error);
      }
    } finally {
      setSyncing(false);
      void refreshPending();
    }
  }, [refreshPending, showNote]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubscribe = onOfflineChange(() => void refreshPending());
    void refreshPending();
    // Upload anything completed while the app was closed.
    if (navigator.onLine) void runSync();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribe();
      if (noteTimer.current) clearTimeout(noteTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync whenever the app regains connectivity.
  useEffect(() => {
    if (isOnline && !wasOnline.current) void runSync();
    wasOnline.current = isOnline;
  }, [isOnline, runSync]);

  return (
    <div className="flex h-screen">
      <Sidebar
        isOnline={isOnline}
        pendingCount={pending}
        syncing={syncing}
        syncNote={syncNote}
        onSync={() => void runSync()}
      />
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnly>
            <Login />
          </PublicOnly>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnly>
            <Register />
          </PublicOnly>
        }
      />
      <Route
        path="/practice/:sessionId"
        element={
          <RequireAuth>
            <Practice />
          </RequireAuth>
        }
      />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/exams" element={<Exams />} />
        <Route path="/exams/:examId/setup" element={<ExamSetup />} />
        <Route path="/results/:sessionId" element={<SessionResult />} />
        <Route path="/history" element={<History />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
