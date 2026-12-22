import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  FlaskConical,
  Maximize2,
  Moon,
  QrCode,
  Settings,
  Shuffle,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  ConnectionStatus,
  CrowdLabDb,
  CrowdPoint,
  EquilibriumPoint,
  ExperimentMode,
  SessionConfig,
  TitrationPoint,
} from '../../types';
import {
  buildTitrationCsv,
  calculateNoisyPh,
  estimateEquivalencePoint,
  estimateHapAndPka,
  formatDe,
  rankAcidCandidates,
  sampleWeightedVolume,
  triggerCsvDownload,
} from '../../utils/chemistry';
import {
  buildEquilibriumCsv,
  computeMwgSlope,
  sampleStartMixture,
  simulateEquilibriumRun,
} from '../../utils/equilibrium';
import {
  deleteSessionPoints,
  putSessionConfig,
  subscribeBeamerSession,
} from '../../utils/firebaseRest';
import { ChemFormula } from '../ChemFormula';
import { QrCodeSvg } from '../QrCodeSvg';
import { EquilibriumChart } from './EquilibriumChart';
import { QrModal } from './QrModal';
import { TitrationChart } from './TitrationChart';

interface BeamerCockpitProps {
  db: CrowdLabDb;
  roomCode: string;
  firebaseUrl: string;
  localDemoMode: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

export const BeamerCockpit: React.FC<BeamerCockpitProps> = ({
  db,
  roomCode,
  firebaseUrl,
  localDemoMode,
  darkMode,
  onToggleDarkMode,
  onOpenSettings,
  onExit,
}) => {
  // Core synchronized session configuration
  const [config, setConfig] = useState<SessionConfig>(() => ({
    mode: 'titration',
    acidId: db.titration.defaultAcidId,
    scenarioId: db.equilibrium.defaultScenarioId,
    phase: 1,
    realLabMode: false,
    updatedAt: Date.now(),
  }));

  // Remote points from Firebase + optional locally mixed demo points
  const [remotePoints, setRemotePoints] = useState<Record<string, CrowdPoint>>({});
  const [demoPoints, setDemoPoints] = useState<CrowdPoint[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>(localDemoMode ? 'local' : 'stream');

  // QR visibility & modals
  const [showQrCard, setShowQrCard] = useState(true);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Inline clear confirmation (no window.confirm)
  const [confirmClear, setConfirmClear] = useState(false);

  // Module A (Titration) didactic reveal steps & acid masking
  const [revealAcidSelector, setRevealAcidSelector] = useState(false);
  const [showAep, setShowAep] = useState(false);
  const [showHap, setShowHap] = useState(false);
  const [showDetective, setShowDetective] = useState(false);
  const [showTheory, setShowTheory] = useState(false);

  // Module B (Equilibrium) didactic reveal layers
  const [showStartChaos, setShowStartChaos] = useState(false);
  const [showMwgLine1, setShowMwgLine1] = useState(false);

  // Swarm animation timers ref for clean teardown
  const swarmTimersRef = useRef<number[]>([]);
  const [swarmRunning, setSwarmRunning] = useState(false);

  const joinUrl = useMemo(() => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?join=${encodeURIComponent(roomCode)}`;
  }, [roomCode]);

  const selectedAcid = useMemo(
    () =>
      db.titration.acids.find((a) => a.id === config.acidId) ??
      db.titration.acids[0],
    [db.titration.acids, config.acidId]
  );

  const selectedScenario = useMemo(
    () =>
      db.equilibrium.scenarios.find((s) => s.id === config.scenarioId) ??
      db.equilibrium.scenarios[0],
    [db.equilibrium.scenarios, config.scenarioId]
  );

  // Push config helper
  const syncConfig = useCallback(
    (patch: Partial<SessionConfig>) => {
      setConfig((prev) => {
        const next: SessionConfig = {
          ...prev,
          ...patch,
          updatedAt: Date.now(),
        };
        if (!localDemoMode) {
          void putSessionConfig(firebaseUrl, roomCode, next).catch(() => {
            // Fallback status handled by subscription
          });
        }
        return next;
      });
    },
    [firebaseUrl, localDemoMode, roomCode]
  );

  // Subscribe to Firebase Realtime Database (or stay local)
  useEffect(() => {
    if (localDemoMode) {
      setStatus('local');
      return;
    }

    // Write initial config so phones scanning QR immediately get current state
    void putSessionConfig(firebaseUrl, roomCode, config).catch(() => undefined);

    const unsubscribe = subscribeBeamerSession(firebaseUrl, roomCode, {
      onConfig: (incoming) => {
        setConfig((prev) => {
          if (incoming.updatedAt && incoming.updatedAt <= prev.updatedAt) return prev;
          return { ...prev, ...incoming };
        });
      },
      onPointsReplace: (pts) => setRemotePoints(pts),
      onPointUpsert: (pt) =>
        setRemotePoints((prev) => ({ ...prev, [pt.id]: pt })),
      onPointRemove: (id) =>
        setRemotePoints((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        }),
      onStatusChange: (nextStatus) => setStatus(nextStatus),
    });

    return () => {
      unsubscribe();
    };
    // Intentionally subscribe once per roomCode / firebaseUrl / localDemoMode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUrl, roomCode, localDemoMode]);

  // Cleanup swarm timers on unmount
  useEffect(() => {
    return () => {
      swarmTimersRef.current.forEach((t) => window.clearTimeout(t));
      swarmTimersRef.current = [];
    };
  }, []);

  // Combined points filtered by active module
  const allPoints = useMemo(
    () => [...Object.values(remotePoints), ...demoPoints],
    [remotePoints, demoPoints]
  );

  const titrationPoints = useMemo(
    () => allPoints.filter((p): p is TitrationPoint => p.mode === 'titration'),
    [allPoints]
  );

  const equilibriumPoints = useMemo(
    () => allPoints.filter((p): p is EquilibriumPoint => p.mode === 'equilibrium'),
    [allPoints]
  );

  const eqPhase1Points = useMemo(
    () => equilibriumPoints.filter((p) => p.phase === 1),
    [equilibriumPoints]
  );

  const eqPhase2Points = useMemo(
    () => equilibriumPoints.filter((p) => p.phase === 2),
    [equilibriumPoints]
  );

  // Titration derived analytics
  const aepEstimate = useMemo(
    () => estimateEquivalencePoint(titrationPoints, db.titration.vMaxMl),
    [titrationPoints, db.titration.vMaxMl]
  );

  const hapEstimate = useMemo(
    () => estimateHapAndPka(titrationPoints, aepEstimate.vAep, 1.5),
    [titrationPoints, aepEstimate.vAep]
  );

  const acidRanking = useMemo(
    () => rankAcidCandidates(db.titration.acids, hapEstimate.pkaCrowd),
    [db.titration.acids, hapEstimate.pkaCrowd]
  );

  // Equilibrium derived analytics
  const k1Crowd = useMemo(() => computeMwgSlope(eqPhase1Points), [eqPhase1Points]);
  const k2Crowd = useMemo(() => computeMwgSlope(eqPhase2Points), [eqPhase2Points]);

  // Demo Swarm +25 (animated every 200ms, kept in local demoPoints so Firebase mailbox stays clean!)
  const triggerDemoSwarm = useCallback(() => {
    const batchId = Date.now();
    const generated: CrowdPoint[] = [];

    if (config.mode === 'titration') {
      const params = {
        vAcidMl: db.titration.vAcidMl,
        cAcidMolL: db.titration.cAcidMolL,
        cBaseMolL: db.titration.cBaseMolL,
        pKa: selectedAcid.pKa,
      };
      for (let i = 0; i < 25; i++) {
        const v = sampleWeightedVolume(db.titration.vMaxMl);
        const ph = calculateNoisyPh(v, params, db.titration.noiseStdPh);
        generated.push({
          id: `demo-t-${batchId}-${i}`,
          mode: 'titration',
          v,
          ph,
          ts: batchId + i * 200,
          isDemo: true,
        });
      }
    } else {
      const activePhase = config.phase;
      const k = activePhase === 1 ? selectedScenario.k1 : selectedScenario.k2;
      for (let i = 0; i < 25; i++) {
        if (activePhase === 1) {
          const mix = sampleStartMixture();
          const res = simulateEquilibriumRun(mix.a0, mix.b0, k, 12);
          generated.push({
            id: `demo-e1-${batchId}-${i}`,
            mode: 'equilibrium',
            phase: 1,
            a0: mix.a0,
            b0: mix.b0,
            aEq: res.aEq,
            bEq: res.bEq,
            ts: batchId + i * 200,
            isDemo: true,
          });
        } else {
          // For Phase 2, start from existing Phase 1 points if present, otherwise simulate from a Phase-1 equilibrium
          const seedPt = eqPhase1Points[i];
          const startA = seedPt
            ? seedPt.aEq
            : (() => {
                const m = sampleStartMixture();
                return simulateEquilibriumRun(m.a0, m.b0, selectedScenario.k1, 12).aEq;
              })();
          const startB = seedPt
            ? seedPt.bEq
            : (() => {
                const total = Math.max(startA + 10, 30 + Math.floor(Math.random() * 60));
                return Math.max(1, total - startA);
              })();
          const res2 = simulateEquilibriumRun(startA, startB, k, 12);
          generated.push({
            id: `demo-e2-${batchId}-${i}`,
            mode: 'equilibrium',
            phase: 2,
            a0: startA,
            b0: startB,
            aEq: res2.aEq,
            bEq: res2.bEq,
            ts: batchId + i * 200,
            isDemo: true,
          });
        }
      }
    }

    setSwarmRunning(true);
    generated.forEach((pt, idx) => {
      const tid = window.setTimeout(() => {
        setDemoPoints((prev) => [...prev, pt]);
        if (idx === generated.length - 1) {
          setSwarmRunning(false);
        }
      }, idx * 200);
      swarmTimersRef.current.push(tid);
    });
  }, [
    config.mode,
    config.phase,
    db.titration,
    eqPhase1Points,
    selectedAcid.pKa,
    selectedScenario.k1,
    selectedScenario.k2,
  ]);

  // Keyboard shortcut 'S' for Demo Swarm (when not typing in inputs/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        triggerDemoSwarm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerDemoSwarm]);

  // Clear all points (remote DELETE + local demo reset)
  const handleClearPoints = async () => {
    swarmTimersRef.current.forEach((t) => window.clearTimeout(t));
    swarmTimersRef.current = [];
    setSwarmRunning(false);
    setDemoPoints([]);
    setRemotePoints({});
    setConfirmClear(false);

    if (!localDemoMode) {
      try {
        await deleteSessionPoints(firebaseUrl, roomCode);
      } catch {
        // Local canvas is already cleared
      }
    }
  };

  const handleModeSwitch = (nextMode: ExperimentMode) => {
    if (nextMode === config.mode) return;
    setConfirmClear(false);
    syncConfig({ mode: nextMode, phase: 1 });
  };

  const handlePickRandomAcid = () => {
    const others = db.titration.acids.filter((a) => a.id !== config.acidId);
    const chosen = others[Math.floor(Math.random() * others.length)] ?? db.titration.acids[0];
    setShowTheory(false);
    setRevealAcidSelector(false);
    syncConfig({ acidId: chosen.id });
  };

  const handleExportCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (config.mode === 'titration') {
      const csv = buildTitrationCsv(titrationPoints);
      triggerCsvDownload(`crowd-lab-titration-${roomCode}-${dateStamp}.csv`, csv);
    } else {
      const csv = buildEquilibriumCsv(equilibriumPoints);
      triggerCsvDownload(`crowd-lab-gleichgewicht-${roomCode}-${dateStamp}.csv`, csv);
    }
  };

  const activePointCount =
    config.mode === 'titration' ? titrationPoints.length : equilibriumPoints.length;

  const statusMeta = {
    stream: {
      label: 'Live-Stream',
      dot: 'bg-emerald-500',
      text: 'text-emerald-700 dark:text-emerald-300',
      bg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/80',
    },
    polling: {
      label: 'Polling',
      dot: 'bg-amber-500',
      text: 'text-amber-700 dark:text-amber-300',
      bg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/80',
    },
    local: {
      label: 'Lokal-Demo',
      dot: 'bg-slate-400',
      text: 'text-slate-600 dark:text-slate-300',
      bg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    },
  }[status];

  return (
    <div className="min-h-dvh lg:h-dvh flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-hidden lg:overflow-hidden">
      {/* Compact Beamer Top Bar */}
      <header className="shrink-0 h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 lg:px-6 flex items-center justify-between gap-4">
        {/* Left: Back & Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onExit}
            aria-label="Zur Startseite zurückkehren"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="flex items-center justify-center w-7 h-7 rounded-md bg-indigo-600 text-white">
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="font-bold tracking-tight text-base text-slate-900 dark:text-white">
              CROWD-LAB
            </span>
          </div>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Raum <strong className="font-mono font-semibold text-slate-900 dark:text-white">{roomCode}</strong>
          </span>
        </div>

        {/* Center: Module Segmented Control */}
        <div
          role="tablist"
          aria-label="Experiment-Modul wählen"
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={config.mode === 'titration'}
            onClick={() => handleModeSwitch('titration')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              config.mode === 'titration'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            A · Crowd-Titration
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={config.mode === 'equilibrium'}
            onClick={() => handleModeSwitch('equilibrium')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              config.mode === 'equilibrium'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            B · Crowd-Gleichgewicht
          </button>
        </div>

        {/* Right: Connection Status Pill + Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            data-testid="connection-status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap ${statusMeta.bg} ${statusMeta.text}`}
          >
            <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
            {statusMeta.label}
          </div>
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            aria-label="Vollbild-QR-Code anzeigen"
            title="Vollbild-QR-Code anzeigen"
            className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">QR-Code</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Verbindungs-Einstellungen öffnen"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Hellen Modus aktivieren' : 'Dunklen Modus aktivieren'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main 16:9 Stage Grid (~70% Left Graph / ~30% Right Control Deck) */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 lg:p-5 overflow-y-auto lg:overflow-hidden">
        {/* Left Stage: Scientific Graph (~70% = 8 of 12 cols) */}
        <section className="lg:col-span-8 flex flex-col min-h-[420px] lg:min-h-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 lg:p-5">
          {/* Graph Header Strip */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pb-3 mb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h1 className="text-base lg:text-lg font-semibold text-slate-900 dark:text-white leading-tight">
                {config.mode === 'titration'
                  ? 'Crowd-Titration: S-Kurve aus dem Nichts'
                  : `Crowd-Gleichgewicht: ${selectedScenario.name}`}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {config.mode === 'titration' ? (
                  <>
                    20,0 mL unbekannte Säure (0,10 mol/L) + NaOH (0,10 mol/L)
                    {config.realLabMode && (
                      <span className="ml-2 font-medium text-amber-600 dark:text-amber-400">
                        · Echtlabor-Modus aktiv
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <ChemFormula text={selectedScenario.equation} className="font-mono" /> ·{' '}
                    <ChemFormula text={selectedScenario.temp1Label} />
                    {config.phase === 2 && (
                      <span className="ml-1.5 font-medium text-amber-600 dark:text-amber-400">
                        → <ChemFormula text={selectedScenario.temp2Label} />
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <div className="text-right">
                <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                  Eingegangene Messpunkte
                </span>
                <span
                  data-testid="point-count"
                  className="text-lg font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400"
                >
                  {activePointCount}
                </span>
                {config.mode === 'equilibrium' && eqPhase2Points.length > 0 && (
                  <span className="ml-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    (T<sub>1</sub>: {eqPhase1Points.length} · T<sub>2</sub>: {eqPhase2Points.length})
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowQrCard((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                {showQrCard ? 'QR ausblenden' : 'QR einblenden'}
              </button>
            </div>
          </div>

          {/* Chart Area + Optional Corner QR Card */}
          <div className="relative flex-1 min-h-0">
            {config.mode === 'titration' ? (
              <TitrationChart
                points={titrationPoints}
                vMaxMl={db.titration.vMaxMl}
                vAcidMl={db.titration.vAcidMl}
                cAcidMolL={db.titration.cAcidMolL}
                cBaseMolL={db.titration.cBaseMolL}
                selectedAcid={selectedAcid}
                showAep={showAep}
                showHap={showHap}
                showTheory={showTheory}
                aepEstimate={aepEstimate}
                hapEstimate={hapEstimate}
              />
            ) : (
              <EquilibriumChart
                points={equilibriumPoints}
                scenario={selectedScenario}
                showStartChaos={showStartChaos}
                showMwgLine1={showMwgLine1}
                showPhase2={config.phase === 2 || eqPhase2Points.length > 0}
                k1Crowd={k1Crowd}
                k2Crowd={k2Crowd}
              />
            )}

            {/* Toggleable Floating Compact QR Box — clear of y-axis ticks */}
            {showQrCard && (
              <div className="hidden sm:flex flex-col items-center absolute top-8 left-[86px] z-10 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 p-2 shadow-sm">
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  aria-label="QR-Code im Vollbild öffnen"
                  className="group relative cursor-pointer rounded-lg overflow-hidden"
                >
                  <QrCodeSvg value={joinUrl} size={90} label={`QR-Code Raum ${roomCode}`} />
                  <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/20 flex items-center justify-center transition-colors">
                    <Maximize2 className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 drop-shadow" />
                  </span>
                </button>
                <span className="mt-1 text-[11px] font-mono font-bold tracking-wider text-slate-900 dark:text-white">
                  {roomCode}
                </span>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Vollbild
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right Deck: Didactic Controls & Stepwise Reveal (~30% = 4 of 12 cols) */}
        <aside className="lg:col-span-4 flex flex-col gap-3 min-h-0 lg:overflow-y-auto pr-0.5">
          {config.mode === 'titration' ? (
            <>
              {/* Secret Acid Selection Panel */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Geheime Säure (Vorlage)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setRevealAcidSelector((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    {revealAcidSelector ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        Maskieren
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        Wählen
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {revealAcidSelector ? (
                    <select
                      aria-label="Geheime Säure auswählen"
                      value={config.acidId}
                      onChange={(e) => {
                        setShowTheory(false);
                        syncConfig({ acidId: e.target.value });
                      }}
                      className="flex-1 min-w-0 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {db.titration.acids.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} (pKa {formatDe(a.pKa, 2)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                      <span>Geheim gewählt</span>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handlePickRandomAcid}
                    title="Zufällige Säure verdeckt wählen"
                    className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                    Zufällig
                  </button>
                </div>

                {/* Real Lab Mode Switch */}
                <label className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 cursor-pointer select-none">
                  <div>
                    <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">
                      Echtlabor-Modus (Handy-Eingabe)
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Ersetzt virtuelle Bürette durch manuelle V / pH-Felder
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.realLabMode}
                    onChange={(e) => syncConfig({ realLabMode: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                  />
                </label>
              </div>

              {/* 4 Stepwise Didactic Reveal Toggles */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 flex-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Didaktische Auflösung (4 Stufen)
                </h2>

                {/* Step 1: ÄP schätzen */}
                <button
                  type="button"
                  onClick={() => setShowAep((v) => !v)}
                  aria-pressed={showAep}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                    showAep
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>1. Äquivalenzpunkt (ÄP) schätzen</span>
                    <span className="font-mono">
                      {showAep && aepEstimate.vAep !== null
                        ? `${formatDe(aepEstimate.vAep, 1)} mL`
                        : showAep
                        ? 'offen'
                        : 'Anzeigen'}
                    </span>
                  </div>
                  {showAep && (
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {aepEstimate.reliable && aepEstimate.vAep !== null ? (
                        <>
                          Steilster Anstieg bei V<sub>ÄP</sub> ≈ {formatDe(aepEstimate.vAep, 1)} mL (pH ≈{' '}
                          {formatDe(aepEstimate.phAep ?? 7, 1)}).
                        </>
                      ) : (
                        aepEstimate.reason
                      )}
                    </p>
                  )}
                </button>

                {/* Step 2: HÄP & pKa_Crowd */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !showHap;
                    setShowHap(next);
                    if (next && !showAep) setShowAep(true);
                  }}
                  aria-pressed={showHap}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                    showHap
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      2. HÄP &amp; pK<sub>a,Crowd</sub> bestimmen
                    </span>
                    <span className="font-mono">
                      {showHap && hapEstimate.pkaCrowd !== null
                        ? formatDe(hapEstimate.pkaCrowd, 2)
                        : showHap
                        ? '–'
                        : 'Anzeigen'}
                    </span>
                  </div>
                  {showHap && (
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {hapEstimate.vHap !== null && hapEstimate.pkaCrowd !== null ? (
                        <>
                          Bei V<sub>HÄP</sub> = {formatDe(hapEstimate.vHap, 1)} mL (±1,5 mL; n ={' '}
                          {hapEstimate.sampleCount}): pH ≈ pK<sub>a</sub> ={' '}
                          {formatDe(hapEstimate.pkaCrowd, 2)}.
                        </>
                      ) : (
                        'Noch keine Messpunkte im HÄP-Fenster (±1,5 mL) vorhanden.'
                      )}
                    </p>
                  )}
                </button>

                {/* Step 3: Säure-Detektiv */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !showDetective;
                    setShowDetective(next);
                    if (next) {
                      setShowAep(true);
                      setShowHap(true);
                    }
                  }}
                  aria-pressed={showDetective}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                    showDetective
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-100'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>3. Säure-Detektiv (Rangliste)</span>
                    <span className="font-mono">{showDetective ? 'Aktiv' : 'Anzeigen'}</span>
                  </div>
                </button>

                {showDetective && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2 space-y-0.5">
                    {hapEstimate.pkaCrowd === null ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 px-1 py-1">
                        Erst nach Bestimmung von pK<sub>a,Crowd</sub> verfügbar.
                      </p>
                    ) : (
                      acidRanking.map((item, idx) => {
                        const isTop = idx < 2;
                        return (
                          <div
                            key={item.acid.id}
                            className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md text-[11.5px] ${
                              isTop
                                ? 'bg-indigo-100/80 dark:bg-indigo-900/50 text-indigo-950 dark:text-indigo-100 font-semibold'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-mono text-[10.5px] mr-1 opacity-70">
                                {idx + 1}.
                              </span>
                              <span>{item.acid.name}</span>{' '}
                              <ChemFormula
                                text={item.acid.formula}
                                className="text-[10.5px] font-mono opacity-80"
                              />
                            </div>
                            <div className="font-mono tabular-nums text-[10.5px] shrink-0">
                              pK<sub>a</sub> {formatDe(item.acid.pKa, 2)} · Δ{formatDe(item.deltaPka, 2)}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* Step 4: Auflösen + Theoriekurve */}
                <button
                  type="button"
                  onClick={() => setShowTheory((v) => !v)}
                  aria-pressed={showTheory}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                    showTheory
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>4. Auflösen + Theoriekurve</span>
                    <span className="font-mono">{showTheory ? 'Enthüllt' : 'Auflösen'}</span>
                  </div>
                </button>

                {showTheory && (
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 p-3 text-xs space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-indigo-950 dark:text-indigo-100">
                        {selectedAcid.name}
                      </span>
                      <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                        pK<sub>a</sub> = {formatDe(selectedAcid.pKa, 2)}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">
                      <ChemFormula text={selectedAcid.formula} className="font-mono font-medium" />
                      <span className="mx-1.5 text-slate-400">/</span>
                      konj. Base:{' '}
                      <ChemFormula
                        text={selectedAcid.conjugateBase}
                        className="font-mono font-medium"
                      />
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {selectedAcid.note}
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Module B: Equilibrium Scenario Selector */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-2.5">
                  Reaktions-Szenario
                </h2>
                <div className="space-y-2">
                  {db.equilibrium.scenarios.map((scen) => {
                    const active = scen.id === config.scenarioId;
                    return (
                      <button
                        key={scen.id}
                        type="button"
                        onClick={() => syncConfig({ scenarioId: scen.id, phase: 1 })}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-100'
                            : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span>{scen.name}</span>
                          <ChemFormula text={scen.equation} className="font-mono text-[11px]" />
                        </div>
                        <p className="mt-1 text-[11px] opacity-80">
                          <ChemFormula text={scen.temp1Label} /> →{' '}
                          <ChemFormula text={scen.temp2Label} />
                        </p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {selectedScenario.note}
                </p>
              </div>

              {/* Module B: Progressive Reveal Layers */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 flex-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                  Analyse-Ebenen &amp; 2. Akt
                </h2>

                {/* Layer 1: Start-Chaos + Conservation Arrows */}
                <button
                  type="button"
                  onClick={() => setShowStartChaos((v) => !v)}
                  aria-pressed={showStartChaos}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    showStartChaos
                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>1. Start-Chaos &amp; Bilanz-Pfeile</span>
                    <span className="font-mono">{showStartChaos ? 'Ein' : 'Aus'}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Zeigt Startmischungen (grau) und Wanderung entlang A + B = const.
                  </p>
                </button>

                {/* Layer 2: MWG Regression Line Phase 1 */}
                <button
                  type="button"
                  onClick={() => setShowMwgLine1((v) => !v)}
                  aria-pressed={showMwgLine1}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    showMwgLine1
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-100'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>2. MWG-Ausgleichsgerade (Phase 1)</span>
                    <span className="font-mono">{showMwgLine1 ? 'Ein' : 'Aus'}</span>
                  </div>
                  {showMwgLine1 && (
                    <div className="mt-2 grid grid-cols-2 gap-2 pt-2 border-t border-indigo-200/70 dark:border-indigo-800/70 text-xs font-mono">
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          K<sub>1,Crowd</sub>
                        </span>
                        <span className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                          {k1Crowd !== null ? formatDe(k1Crowd, 2) : '–'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          Theorie K<sub>1</sub>
                        </span>
                        <span className="text-sm font-semibold">
                          {formatDe(selectedScenario.k1, 2)}
                        </span>
                      </div>
                    </div>
                  )}
                </button>

                {/* Layer 3: 2. Akt Temperatur erhöhen (Phase 2) */}
                <button
                  type="button"
                  onClick={() =>
                    syncConfig({ phase: config.phase === 1 ? 2 : 1 })
                  }
                  aria-pressed={config.phase === 2}
                  className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer ${
                    config.phase === 2
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                      3. 2. Akt: Temperatur erhöhen (T<sub>2</sub>)
                    </span>
                    <span className="font-mono">
                      {config.phase === 2 ? 'T₂ aktiv' : 'Starten'}
                    </span>
                  </div>
                  <p className={`mt-1 text-[11px] ${config.phase === 2 ? 'text-amber-50' : 'opacity-80'}`}>
                    {config.phase === 2
                      ? 'Alle Handys erhalten sofort das Le-Chatelier-Banner für T₂.'
                      : 'Wechselt alle Smartphones nahtlos auf Phase 2 (Le Chatelier).'}
                  </p>
                </button>

                {(config.phase === 2 || eqPhase2Points.length > 0) && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/40 p-3 grid grid-cols-2 gap-2 text-xs font-mono">
                    <div>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        K<sub>2,Crowd</sub> (T<sub>2</sub>)
                      </span>
                      <span className="text-sm font-bold text-amber-700 dark:text-amber-300">
                        {k2Crowd !== null ? formatDe(k2Crowd, 2) : '–'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Theorie K<sub>2</sub>
                      </span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {formatDe(selectedScenario.k2, 2)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </main>

      {/* Beamer Footer Bar: Stage Safety + Export + Sister Tool Links */}
      <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Demo Swarm + Clean Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={triggerDemoSwarm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {swarmRunning ? 'Demo-Schwarm läuft …' : 'Demo-Schwarm +25'}
            <kbd className="ml-1 px-1 py-0.5 text-[10px] font-mono rounded bg-white/80 dark:bg-slate-900/80 border border-indigo-200 dark:border-indigo-800">
              S
            </kbd>
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={activePointCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Messpunkte leeren
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs">
              <span className="font-medium text-rose-800 dark:text-rose-200">Wirklich leeren?</span>
              <button
                type="button"
                onClick={() => void handleClearPoints()}
                className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer"
              >
                Ja, leeren
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                Abbrechen
              </button>
            </div>
          )}
        </div>

        {/* Right: CSV Export + Related Science-Lab Sister Tools */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activePointCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            CSV-Export
          </button>

          <span className="hidden sm:inline text-slate-200 dark:text-slate-700" aria-hidden="true">
            |
          </span>

          {config.mode === 'titration' ? (
            <>
              <a
                href={db.meta.relatedTools.titrationsTool}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                TITRATIONSTOOL
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              <a
                href={db.meta.relatedTools.saeurenLab}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                SAEUREN_LAB
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </>
          ) : (
            <a
              href={db.meta.relatedTools.equilibLab}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              EQUILIB_LAB
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </footer>

      {/* Fullscreen QR Modal */}
      <QrModal
        open={qrModalOpen}
        roomCode={roomCode}
        joinUrl={joinUrl}
        onClose={() => setQrModalOpen(false)}
      />
    </div>
  );
};
