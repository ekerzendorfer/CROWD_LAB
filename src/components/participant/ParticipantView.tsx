import React, { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Moon, Sun } from 'lucide-react';
import type {
  ConnectionStatus,
  CrowdLabDb,
  SessionConfig,
} from '../../types';
import {
  postMeasurementPoint,
  subscribeParticipantConfig,
} from '../../utils/firebaseRest';
import { EquilibriumMobileView } from './EquilibriumMobileView';
import { TitrationMobileView } from './TitrationMobileView';

interface ParticipantViewProps {
  db: CrowdLabDb;
  roomCode: string;
  firebaseUrl: string;
  localDemoMode: boolean;
  darkMode: boolean;
  initialModeOverride?: 'titration' | 'equilibrium';
  onToggleDarkMode: () => void;
}

export const ParticipantView: React.FC<ParticipantViewProps> = ({
  db,
  roomCode,
  firebaseUrl,
  localDemoMode,
  darkMode,
  initialModeOverride,
  onToggleDarkMode,
}) => {
  const [config, setConfig] = useState<SessionConfig>(() => ({
    mode: initialModeOverride ?? 'titration',
    acidId: db.titration.defaultAcidId,
    scenarioId: db.equilibrium.defaultScenarioId,
    phase: 1,
    realLabMode: false,
    updatedAt: 0,
  }));

  const [status, setStatus] = useState<ConnectionStatus>(localDemoMode ? 'local' : 'stream');

  useEffect(() => {
    if (localDemoMode) {
      setStatus('local');
      return;
    }

    const unsubscribe = subscribeParticipantConfig(
      firebaseUrl,
      roomCode,
      (incoming) => {
        setConfig((prev) => ({
          ...prev,
          ...incoming,
        }));
      },
      (nextStatus) => setStatus(nextStatus)
    );

    return () => unsubscribe();
  }, [firebaseUrl, localDemoMode, roomCode]);

  const activeAcid = useMemo(
    () =>
      db.titration.acids.find((a) => a.id === config.acidId) ??
      db.titration.acids[0],
    [db.titration.acids, config.acidId]
  );

  const activeScenario = useMemo(
    () =>
      db.equilibrium.scenarios.find((s) => s.id === config.scenarioId) ??
      db.equilibrium.scenarios[0],
    [db.equilibrium.scenarios, config.scenarioId]
  );

  const handleSendTitration = async (v: number, ph: number) => {
    if (localDemoMode || status === 'local') {
      return;
    }
    await postMeasurementPoint(firebaseUrl, roomCode, {
      mode: 'titration',
      v,
      ph,
      ts: Date.now(),
    });
  };

  const handleSendEquilibrium = async (payload: {
    phase: 1 | 2;
    a0: number;
    b0: number;
    aEq: number;
    bEq: number;
  }) => {
    if (localDemoMode || status === 'local') {
      return;
    }
    await postMeasurementPoint(firebaseUrl, roomCode, {
      mode: 'equilibrium',
      phase: payload.phase,
      a0: payload.a0,
      b0: payload.b0,
      aEq: payload.aEq,
      bEq: payload.bEq,
      ts: Date.now(),
    });
  };

  const dotClass =
    status === 'stream'
      ? 'bg-emerald-500'
      : status === 'polling'
      ? 'bg-amber-500'
      : 'bg-slate-400';

  return (
    <div className="h-dvh flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Ultra-compact Mobile Header (< 8% viewport height, no settings/clutter) */}
      <header className="shrink-0 h-13 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center justify-center w-7 h-7 rounded-md bg-indigo-600 text-white shrink-0">
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <span className="block text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {config.mode === 'titration' ? 'Crowd-Titration' : 'Crowd-Gleichgewicht'}
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
              Raum <strong className="font-mono text-slate-700 dark:text-slate-200">{roomCode}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? 'Hellen Modus aktivieren' : 'Dunklen Modus aktivieren'}
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          {darkMode ? (
            <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Active Experiment Body */}
      <main className="flex-1 min-h-0 flex flex-col overflow-y-auto">
        {config.mode === 'titration' ? (
          <TitrationMobileView
            titrationDb={db.titration}
            acid={activeAcid}
            realLabMode={config.realLabMode}
            onSendPoint={handleSendTitration}
          />
        ) : (
          <EquilibriumMobileView
            scenario={activeScenario}
            phase={config.phase}
            onSendPoint={handleSendEquilibrium}
          />
        )}
      </main>
    </div>
  );
};
