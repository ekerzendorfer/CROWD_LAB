import React, { useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  FlaskConical,
  Moon,
  Presentation,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { CrowdLabDb } from '../types';
import {
  generateRandomRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from '../utils/firebaseRest';
import { PWAInstallButton } from './PWAInstallButton';

interface StartScreenProps {
  db: CrowdLabDb;
  initialRoomCode: string;
  darkMode: boolean;
  localDemoMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  onStartBeamer: (roomCode: string, forceLocalDemo: boolean) => void;
  onJoinParticipant: (roomCode: string) => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  db,
  initialRoomCode,
  darkMode,
  localDemoMode,
  onToggleDarkMode,
  onOpenSettings,
  onStartBeamer,
  onJoinParticipant,
}) => {
  const [beamerRoom, setBeamerRoom] = useState(initialRoomCode || 'LINZ26');
  const [beamerError, setBeamerError] = useState<string | null>(null);
  const [useLocalDemo, setUseLocalDemo] = useState(localDemoMode);

  const [joinRoom, setJoinRoom] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleBeamerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRoomCode(beamerRoom);
    if (!isValidRoomCode(clean)) {
      setBeamerError('Raum-Code muss 4–24 Zeichen lang sein (A–Z, 0–9, Bindestrich).');
      return;
    }
    setBeamerError(null);
    onStartBeamer(clean, useLocalDemo);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRoomCode(joinRoom);
    if (!isValidRoomCode(clean)) {
      setJoinError('Bitte gültigen Raum-Code eingeben (4–24 Zeichen, z. B. LINZ26).');
      return;
    }
    setJoinError(null);
    onJoinParticipant(clean);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-600 text-white">
              <FlaskConical className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              CROWD-LAB
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Verbindungs-Einstellungen öffnen"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Hellen Modus aktivieren' : 'Dunklen Modus aktivieren'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center max-w-5xl w-full mx-auto px-6 py-10">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2">
            Science-Lab · Hörsaal &amp; Klassenzimmer (Sekundarstufe II)
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Verteilte Chemie-Experimente in Echtzeit auf der Beamer-Leinwand
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Alle Teilnehmer:innen führen am eigenen Smartphone eine verteilte Messung oder Teilchensimulation durch. Gemeinsam entsteht live die Titrationskurve oder die MWG-Gerade.
          </p>
        </div>

        {/* Two Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Card 1: Beamer Cockpit */}
          <section className="flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Presentation className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Beamer-Cockpit starten
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lehrkraft / Vortrag · 16:9-Bühnenansicht
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
              Erzeugt den Offline-QR-Code für den Saal, empfängt alle Messpunkte live und führt schrittweise durch die Auswertung (ÄP, HÄP, pK<sub>a</sub>-Detektiv oder MWG &amp; Le Chatelier).
            </p>

            <form onSubmit={handleBeamerSubmit} className="flex-1 flex flex-col gap-4">
              <div>
                <label
                  htmlFor="beamer-room-code"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Raum-Code (4–24 Zeichen)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="beamer-room-code"
                    type="text"
                    value={beamerRoom}
                    onChange={(e) => {
                      setBeamerRoom(normalizeRoomCode(e.target.value));
                      setBeamerError(null);
                    }}
                    placeholder="LINZ26"
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-base font-mono font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setBeamerRoom(generateRandomRoomCode());
                      setBeamerError(null);
                    }}
                    title="Zufälligen Raum-Code erzeugen"
                    aria-label="Zufälligen Raum-Code erzeugen"
                    className="inline-flex items-center justify-center h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                {beamerError && (
                  <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{beamerError}</p>
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useLocalDemo}
                  onChange={(e) => setUseLocalDemo(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Im Lokal-Demo-Modus starten (ohne Firebase-Netzwerk)
              </label>

              <button
                type="submit"
                className="mt-auto w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Beamer-Cockpit öffnen
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>

          {/* Card 2: Participant Join */}
          <section className="flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Als Teilnehmer:in beitreten
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Smartphone · Direkteingabe oder QR-Scan
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
              Gib den Raum-Code von der Leinwand ein oder scanne den QR-Code am Beamer. Dein Smartphone synchronisiert automatisch Modul, Echtlabor-Modus und Temperaturwechsel.
            </p>

            <form onSubmit={handleJoinSubmit} className="flex-1 flex flex-col gap-4">
              <div>
                <label
                  htmlFor="participant-room-code"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Raum-Code von der Leinwand
                </label>
                <input
                  id="participant-room-code"
                  type="text"
                  value={joinRoom}
                  onChange={(e) => {
                    setJoinRoom(normalizeRoomCode(e.target.value));
                    setJoinError(null);
                  }}
                  placeholder="z. B. LINZ26"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-base font-mono font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {joinError && (
                  <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{joinError}</p>
                )}
              </div>

              <button
                type="submit"
                className="mt-auto w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Experiment beitreten
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>
        </div>

        {/* Clean Module Summary Row */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-600 dark:text-slate-400">
          <div className="flex items-start gap-3">
            <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0">
              A
            </span>
            <p>
              <strong className="font-semibold text-slate-900 dark:text-slate-200">Crowd-Titration:</strong>{' '}
              Verteilte Dosierung aus der virtuellen Bürette oder im Echtlabor. Gemeinsame S-Kurve, ÄP/HÄP-Auswertung und pK<sub>a</sub>-Detektiv aus {db.titration.acids.length} schwachen Säuren.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0">
              B
            </span>
            <p>
              <strong className="font-semibold text-slate-900 dark:text-slate-200">Crowd-Gleichgewicht:</strong>{' '}
              Stochastische Teilchensimulation aus stark streuenden Startmischungen — MWG-Ursprungsgerade und Temperatur-Sprung nach Le Chatelier.
            </p>
          </div>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-4 px-6">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>
            CROWD-LAB · Teil der Science-Lab-Suite (SALZ-COACH · QUANTEN-COACH · ORGANIK-COACH · MOLEKÜL-COACH)
          </span>
          <a
            href={db.meta.relatedTools.hub}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
          >
            Alle Chemie-Tools
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
};
