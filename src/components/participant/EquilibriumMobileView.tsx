import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Flame, Play, RotateCcw, Send } from 'lucide-react';
import type { EquilibriumScenario } from '../../types';
import {
  averageTailStates,
  sampleStartMixture,
  stepEquilibrium,
} from '../../utils/equilibrium';
import { ChemFormula } from '../ChemFormula';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  type: 'A' | 'B';
}

interface EquilibriumMobileViewProps {
  scenario: EquilibriumScenario;
  phase: 1 | 2;
  onSendPoint: (payload: {
    phase: 1 | 2;
    a0: number;
    b0: number;
    aEq: number;
    bEq: number;
  }) => Promise<void>;
}

const TOTAL_STEPS = 16;
const STEP_INTERVAL_MS = 250; // 16 * 250ms = 4.0s total duration
const TAIL_AVERAGE_STEPS = 4;

const BOX_W = 320;
const BOX_H = 320;

function createParticles(aCount: number, bCount: number): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < aCount + bCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.55 + Math.random() * 0.65;
    list.push({
      x: 14 + Math.random() * (BOX_W - 28),
      y: 14 + Math.random() * (BOX_H - 28),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      type: i < aCount ? 'A' : 'B',
    });
  }
  return list;
}

export const EquilibriumMobileView: React.FC<EquilibriumMobileViewProps> = ({
  scenario,
  phase,
  onSendPoint,
}) => {
  const [mixture, setMixture] = useState(() => sampleStartMixture());
  const [aCount, setACount] = useState(mixture.a0);
  const [bCount, setBCount] = useState(mixture.b0);
  const [step, setStep] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [flux, setFlux] = useState({ forward: 0, reverse: 0 });
  const [sentPhase, setSentPhase] = useState<1 | 2 | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [phase2Notice, setPhase2Notice] = useState(false);
  const [averagedEq, setAveragedEq] = useState<{ aEq: number; bEq: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>(createParticles(mixture.a0, mixture.b0));
  const countsRef = useRef({ a: mixture.a0, b: mixture.b0 });
  const tailSamplesRef = useRef<Array<{ a: number; b: number }>>([]);
  const prevPhaseRef = useRef<1 | 2>(phase);
  const stepTimerRef = useRef<number | null>(null);
  const dynamicTimerRef = useRef<number | null>(null);

  const activeK = phase === 1 ? scenario.k1 : scenario.k2;

  // Keep particle array synced when aCount / bCount change
  const syncParticleTypes = (nextA: number, nextB: number) => {
    const pts = particlesRef.current;
    if (pts.length !== nextA + nextB) {
      particlesRef.current = createParticles(nextA, nextB);
      return;
    }
    let currentA = pts.filter((p) => p.type === 'A').length;
    if (currentA < nextA) {
      let need = nextA - currentA;
      for (const p of pts) {
        if (p.type === 'B' && need > 0) {
          p.type = 'A';
          need--;
        }
      }
    } else if (currentA > nextA) {
      let need = currentA - nextA;
      for (const p of pts) {
        if (p.type === 'A' && need > 0) {
          p.type = 'B';
          need--;
        }
      }
    }
  };

  // Detect Beamer switching to Phase 2 (Temperature increase -> Le Chatelier!)
  useEffect(() => {
    if (prevPhaseRef.current === 1 && phase === 2) {
      if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
      if (dynamicTimerRef.current !== null) window.clearInterval(dynamicTimerRef.current);
      setIsRunning(false);
      // Use current particle counts seamlessly as new Phase-2 starting mixture
      const curA = averagedEq ? averagedEq.aEq : countsRef.current.a;
      const curB = averagedEq ? averagedEq.bEq : countsRef.current.b;
      countsRef.current = { a: curA, b: curB };
      setACount(curA);
      setBCount(curB);
      syncParticleTypes(curA, curB);
      setMixture({ a0: curA, b0: curB, total: curA + curB });
      setAveragedEq(null);
      tailSamplesRef.current = [];
      setStep(0);
      setSentPhase(null);
      setPhase2Notice(true);
    } else if (prevPhaseRef.current === 2 && phase === 1) {
      setPhase2Notice(false);
    }
    prevPhaseRef.current = phase;
  }, [phase]);

  // Reset cleanly when scenario changes
  useEffect(() => {
    if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
    if (dynamicTimerRef.current !== null) window.clearInterval(dynamicTimerRef.current);
    const nextMix = sampleStartMixture();
    setMixture(nextMix);
    setACount(nextMix.a0);
    setBCount(nextMix.b0);
    countsRef.current = { a: nextMix.a0, b: nextMix.b0 };
    particlesRef.current = createParticles(nextMix.a0, nextMix.b0);
    setAveragedEq(null);
    tailSamplesRef.current = [];
    setStep(0);
    setIsRunning(false);
    setFlux({ forward: 0, reverse: 0 });
    setSentPhase(null);
    setPhase2Notice(false);
  }, [scenario.id]);

  // Lightweight particle box canvas animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;

    const drawFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const speedBoost = phase === 2 ? 1.45 : 1.0;

      for (const p of particlesRef.current) {
        if (!reducedMotion) {
          p.x += p.vx * speedBoost;
          p.y += p.vy * speedBoost;
          if (p.x < 7) {
            p.x = 7;
            p.vx = Math.abs(p.vx);
          } else if (p.x > w - 7) {
            p.x = w - 7;
            p.vx = -Math.abs(p.vx);
          }
          if (p.y < 7) {
            p.y = 7;
            p.vy = Math.abs(p.vy);
          } else if (p.y > h - 7) {
            p.y = h - 7;
            p.vy = -Math.abs(p.vy);
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = p.type === 'A' ? '#4f46e5' : '#10b981';
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [phase]);

  // Dynamic equilibrium live heartbeat after reaching step 12
  useEffect(() => {
    if (step < TOTAL_STEPS || isRunning) {
      if (dynamicTimerRef.current !== null) {
        window.clearInterval(dynamicTimerRef.current);
        dynamicTimerRef.current = null;
      }
      return;
    }

    dynamicTimerRef.current = window.setInterval(() => {
      const res = stepEquilibrium(countsRef.current.a, countsRef.current.b, activeK);
      countsRef.current = { a: res.nextA, b: res.nextB };
      setACount(res.nextA);
      setBCount(res.nextB);
      setFlux({ forward: res.forwardCount, reverse: res.reverseCount });
      syncParticleTypes(res.nextA, res.nextB);
    }, 1000);

    return () => {
      if (dynamicTimerRef.current !== null) {
        window.clearInterval(dynamicTimerRef.current);
        dynamicTimerRef.current = null;
      }
    };
  }, [step, isRunning, activeK]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
      if (dynamicTimerRef.current !== null) window.clearInterval(dynamicTimerRef.current);
    };
  }, []);

  const handleStartReaction = () => {
    if (isRunning) return;
    if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
    if (dynamicTimerRef.current !== null) window.clearInterval(dynamicTimerRef.current);

    setIsRunning(true);
    setSentPhase(null);
    setSendError(null);
    setAveragedEq(null);
    tailSamplesRef.current = [];
    setStep(0);

    let currentStep = 0;
    const collectFrom = TOTAL_STEPS - TAIL_AVERAGE_STEPS + 1;
    stepTimerRef.current = window.setInterval(() => {
      currentStep += 1;
      const res = stepEquilibrium(countsRef.current.a, countsRef.current.b, activeK);
      countsRef.current = { a: res.nextA, b: res.nextB };
      setACount(res.nextA);
      setBCount(res.nextB);
      setFlux({ forward: res.forwardCount, reverse: res.reverseCount });
      syncParticleTypes(res.nextA, res.nextB);
      if (currentStep >= collectFrom) {
        tailSamplesRef.current.push({ a: res.nextA, b: res.nextB });
      }
      setStep(currentStep);

      if (currentStep >= TOTAL_STEPS) {
        if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
        stepTimerRef.current = null;
        const avg = averageTailStates(tailSamplesRef.current, mixture.total);
        setAveragedEq(avg);
        setIsRunning(false);
      }
    }, STEP_INTERVAL_MS);
  };

  const eqA = averagedEq ? averagedEq.aEq : aCount;
  const eqB = averagedEq ? averagedEq.bEq : bCount;

  const handleSend = async () => {
    setSending(true);
    setSendError(null);
    try {
      await onSendPoint({
        phase,
        a0: mixture.a0,
        b0: mixture.b0,
        aEq: eqA,
        bEq: eqB,
      });
      setSentPhase(phase);
    } catch {
      setSendError('Senden fehlgeschlagen – bitte erneut tippen.');
    } finally {
      setSending(false);
    }
  };

  const handleNewMixture = () => {
    if (stepTimerRef.current !== null) window.clearInterval(stepTimerRef.current);
    if (dynamicTimerRef.current !== null) window.clearInterval(dynamicTimerRef.current);
    const nextMix = sampleStartMixture();
    setMixture(nextMix);
    setACount(nextMix.a0);
    setBCount(nextMix.b0);
    countsRef.current = { a: nextMix.a0, b: nextMix.b0 };
    particlesRef.current = createParticles(nextMix.a0, nextMix.b0);
    setAveragedEq(null);
    tailSamplesRef.current = [];
    setStep(0);
    setIsRunning(false);
    setFlux({ forward: 0, reverse: 0 });
    setSentPhase(null);
    setSendError(null);
  };

  const total = Math.max(1, aCount + bCount);
  const aPct = Math.round((aCount / total) * 100);
  const bPct = 100 - aPct;
  const reachedEq = step >= TOTAL_STEPS && !isRunning;

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between p-4 max-w-md w-full mx-auto gap-3">
      {/* Phase Banner / Reaction Header */}
      <div className="shrink-0 space-y-2">
        {phase === 2 && (
          <div className="flex items-center gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-100">
            <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              {phase2Notice
                ? 'Temperatur erhöht! Weiter simulieren für Phase 2 (T₂).'
                : 'Phase 2 aktiv: Erhöhte Temperatur (T₂ · Le Chatelier)'}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-800 dark:text-slate-200">
            <ChemFormula text={scenario.equation} className="font-mono" />
          </span>
          <span className="font-mono tabular-nums">
            Start: A={mixture.a0} · B={mixture.b0} (N={mixture.total})
          </span>
        </div>
      </div>

      {/* Particle Box + Live Bars */}
      <div className="flex-1 min-h-0 flex flex-col justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 gap-3">
        <div className="relative flex-1 min-h-[180px] rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 overflow-hidden flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={BOX_W}
            height={BOX_H}
            data-testid="particle-box"
            className="w-full h-full block"
          />
          <div className="absolute top-2 right-2.5 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-slate-900/85 px-2 py-0.5 rounded-md border border-slate-200/80 dark:border-slate-800">
            Schritt {step}/{TOTAL_STEPS}
          </div>
        </div>

        {/* Live Concentration Bars */}
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                Edukt [A]
              </span>
              <span data-testid="count-a" className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {aCount} <span className="text-[11px] font-normal text-slate-500">({aPct} %)</span>
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-200"
                style={{ width: `${aPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                Produkt [B]
              </span>
              <span data-testid="count-b" className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {bCount} <span className="text-[11px] font-normal text-slate-500">({bPct} %)</span>
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${bPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Dynamic Equilibrium Flux Counter */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            {reachedEq ? 'Dynamisches Gleichgewicht' : 'Reaktionsumsatz'}
          </span>
          <span className="font-mono tabular-nums">
            A→B: <strong className="text-emerald-600 dark:text-emerald-400">{flux.forward}</strong> · B→A:{' '}
            <strong className="text-indigo-600 dark:text-indigo-400">{flux.reverse}</strong>
          </span>
        </div>
      </div>

      {/* Bottom Thumb Zone Actions */}
      <div className="shrink-0 space-y-2">
        {sendError && (
          <p className="text-xs text-center font-medium text-rose-600 dark:text-rose-400">
            {sendError}
          </p>
        )}

        {step === 0 && !isRunning && (
          <button
            type="button"
            onClick={handleStartReaction}
            className={`w-full h-14 rounded-2xl text-white text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              phase === 2
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            {phase === 2 ? 'Bei T₂ weiter simulieren' : 'Reaktion starten'}
          </button>
        )}

        {isRunning && (
          <button
            type="button"
            disabled
            className="w-full h-14 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            Teilchen reagieren … (Schritt {step} / {TOTAL_STEPS})
          </button>
        )}

        {reachedEq && sentPhase !== phase && (
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending}
            className={`w-full h-14 rounded-2xl text-white text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              phase === 2
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            {sending
              ? 'Wird gesendet …'
              : `Gleichgewicht (${eqA} / ${eqB}) senden`}
          </button>
        )}

        {reachedEq && sentPhase === phase && (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 py-2.5 px-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Phase-{phase}-Gleichgewicht (A={eqA}, B={eqB}) am Beamer!
              </span>
            </div>
            <button
              type="button"
              onClick={handleNewMixture}
              className="w-full h-12 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Neue Startmischung simulieren
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
