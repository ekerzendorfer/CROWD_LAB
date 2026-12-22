import { useEffect, useState } from 'react';
import { BeamerCockpit } from './components/beamer/BeamerCockpit';
import { ParticipantView } from './components/participant/ParticipantView';
import { SettingsModal } from './components/SettingsModal';
import { StartScreen } from './components/StartScreen';
import type { CrowdLabDb } from './types';
import {
  isValidRoomCode,
  normalizeFirebaseUrl,
  normalizeRoomCode,
} from './utils/firebaseRest';

const LS_THEME = 'crowd_lab_theme';
const LS_FIREBASE_URL = 'crowd_lab_firebase_url';
const LS_LAST_ROOM = 'crowd_lab_last_room';
const LS_LOCAL_MODE = 'crowd_lab_local_mode';

type ViewState =
  | { role: 'start' }
  | { role: 'beamer'; roomCode: string }
  | { role: 'participant'; roomCode: string; modeOverride?: 'titration' | 'equilibrium' };

function readInitialRoute(): ViewState {
  const params = new URLSearchParams(window.location.search);
  const joinParam = params.get('join');
  if (joinParam) {
    const clean = normalizeRoomCode(joinParam);
    if (isValidRoomCode(clean)) {
      const m = params.get('mode');
      const modeOverride = m === 'equilibrium' || m === 'titration' ? m : undefined;
      return { role: 'participant', roomCode: clean, modeOverride };
    }
  }

  const beamerParam = params.get('beamer');
  if (beamerParam) {
    const clean = normalizeRoomCode(beamerParam);
    if (isValidRoomCode(clean)) {
      return { role: 'beamer', roomCode: clean };
    }
  }

  if (params.get('autostart') === '1') {
    return { role: 'beamer', roomCode: 'LINZ26' };
  }

  return { role: 'start' };
}

export default function App() {
  const [db, setDb] = useState<CrowdLabDb | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  const [view, setView] = useState<ViewState>(() => readInitialRoute());

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  const [customFirebaseUrl, setCustomFirebaseUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_FIREBASE_URL) ?? '';
    } catch {
      return '';
    }
  });

  const [localDemoMode, setLocalDemoMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') return true;
    try {
      return localStorage.getItem(LS_LOCAL_MODE) === 'true';
    } catch {
      return false;
    }
  });

  const [lastRoomCode, setLastRoomCode] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_LAST_ROOM) || 'LINZ26';
    } catch {
      return 'LINZ26';
    }
  });

  const [settingsOpen, setSettingsOpen] = useState(false);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_THEME, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  // Load database relatively via fetch('./crowd_lab_db.json')
  useEffect(() => {
    let active = true;
    fetch('./crowd_lab_db.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CrowdLabDb>;
      })
      .then((data) => {
        if (active) setDb(data);
      })
      .catch((err) => {
        if (active) {
          setDbError(
            `Konnte crowd_lab_db.json nicht laden (${err instanceof Error ? err.message : 'Unbekannter Fehler'}).`
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (dbError) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 p-6 text-center">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
            Datenbank konnte nicht geladen werden
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{dbError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer"
          >
            Neu laden
          </button>
        </div>
      </div>
    );
  }

  if (!db) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-sm">
        CROWD-LAB wird geladen …
      </div>
    );
  }

  const activeFirebaseUrl = normalizeFirebaseUrl(
    customFirebaseUrl || db.meta.firebaseUrl
  );

  const handleSaveSettings = (nextUrl: string, nextLocalDemo: boolean) => {
    const cleaned = normalizeFirebaseUrl(nextUrl);
    setCustomFirebaseUrl(cleaned === db.meta.firebaseUrl ? '' : cleaned);
    setLocalDemoMode(nextLocalDemo);
    try {
      if (cleaned === db.meta.firebaseUrl) {
        localStorage.removeItem(LS_FIREBASE_URL);
      } else {
        localStorage.setItem(LS_FIREBASE_URL, cleaned);
      }
      localStorage.setItem(LS_LOCAL_MODE, String(nextLocalDemo));
    } catch {
      // ignore
    }
  };

  const handleStartBeamer = (roomCode: string, forceLocalDemo: boolean) => {
    setLastRoomCode(roomCode);
    setLocalDemoMode(forceLocalDemo);
    try {
      localStorage.setItem(LS_LAST_ROOM, roomCode);
      localStorage.setItem(LS_LOCAL_MODE, String(forceLocalDemo));
    } catch {
      // ignore
    }
    setView({ role: 'beamer', roomCode });
  };

  const handleJoinParticipant = (roomCode: string) => {
    setView({ role: 'participant', roomCode });
  };

  const handleExitToStart = () => {
    // Strip query parameters when returning to start screen
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setView({ role: 'start' });
  };

  return (
    <>
      {view.role === 'start' && (
        <StartScreen
          db={db}
          initialRoomCode={lastRoomCode}
          darkMode={darkMode}
          localDemoMode={localDemoMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onOpenSettings={() => setSettingsOpen(true)}
          onStartBeamer={handleStartBeamer}
          onJoinParticipant={handleJoinParticipant}
        />
      )}

      {view.role === 'beamer' && (
        <BeamerCockpit
          db={db}
          roomCode={view.roomCode}
          firebaseUrl={activeFirebaseUrl}
          localDemoMode={localDemoMode}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onOpenSettings={() => setSettingsOpen(true)}
          onExit={handleExitToStart}
        />
      )}

      {view.role === 'participant' && (
        <ParticipantView
          db={db}
          roomCode={view.roomCode}
          firebaseUrl={activeFirebaseUrl}
          localDemoMode={localDemoMode}
          darkMode={darkMode}
          initialModeOverride={view.modeOverride}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        firebaseUrl={activeFirebaseUrl}
        defaultFirebaseUrl={db.meta.firebaseUrl}
        localDemoMode={localDemoMode}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
