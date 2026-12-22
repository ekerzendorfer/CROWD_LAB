import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, RotateCcw, Send, Target } from 'lucide-react';
import type { AcidDefinition, TitrationConfigDb } from '../../types';
import {
  calculateExactPh,
  formatDe,
  phToBeakerColor,
  samplePhNoise,
  sampleWeightedVolume,
} from '../../utils/chemistry';

interface TitrationMobileViewProps {
  titrationDb: TitrationConfigDb;
  acid: AcidDefinition;
  realLabMode: boolean;
  onSendPoint: (v: number, ph: number) => Promise<void>;
}

export const TitrationMobileView: React.FC<TitrationMobileViewProps> = ({
  titrationDb,
  acid,
  realLabMode,
  onSendPoint,
}) => {
  // Virtual Burette state
  const [targetV, setTargetV] = useState<number>(() =>
    sampleWeightedVolume(titrationDb.vMaxMl)
  );
  const [currentV, setCurrentV] = useState<number>(0);
  const [noiseOffset, setNoiseOffset] = useState<number>(() =>
    samplePhNoise(titrationDb.noiseStdPh, 0.1)
  );
  const [isDosing, setIsDosing] = useState(false);
  const [isSettling, setIsSettling] = useState(false);

  // Real Lab manual inputs
  const [manualV, setManualV] = useState('');
  const [manualPh, setManualPh] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  // Submission state
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [lastSent, setLastSent] = useState<{ v: number; ph: number } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const settleTimerRef = useRef<number | null>(null);

  // Reset noise subtly when acid changes on beamer
  useEffect(() => {
    setNoiseOffset(samplePhNoise(titrationDb.noiseStdPh, 0.1));
  }, [acid.id, titrationDb.noiseStdPh]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  const measuredPh = useMemo(() => {
    const exact = calculateExactPh(currentV, {
      vAcidMl: titrationDb.vAcidMl,
      cAcidMolL: titrationDb.cAcidMolL,
      cBaseMolL: titrationDb.cBaseMolL,
      pKa: acid.pKa,
    });
    return Math.max(0, Math.min(14, Number((exact + noiseOffset).toFixed(2))));
  }, [currentV, titrationDb, acid.pKa, noiseOffset]);

  const beakerVisual = useMemo(() => phToBeakerColor(measuredPh), [measuredPh]);

  const updateVolume = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(titrationDb.vMaxMl, Math.round(nextVal * 10) / 10));
    setCurrentV(clamped);
    setIsDosing(true);
    setIsSettling(true);
    setLastSent(null);
    setSendError(null);
    if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      setIsDosing(false);
      setIsSettling(false);
    }, 240);
  };

  const handleSendVirtual = async () => {
    setSending(true);
    setSendError(null);
    try {
      await onSendPoint(currentV, measuredPh);
      setSentCount((c) => c + 1);
      setLastSent({ v: currentV, ph: measuredPh });
    } catch {
      setSendError('Senden fehlgeschlagen – bitte erneut tippen.');
    } finally {
      setSending(false);
    }
  };

  const handleNextMeasurement = () => {
    const nextTarget = sampleWeightedVolume(titrationDb.vMaxMl);
    setTargetV(nextTarget);
    setCurrentV(0);
    setNoiseOffset(samplePhNoise(titrationDb.noiseStdPh, 0.1));
    setLastSent(null);
    setSendError(null);
  };

  const handleSendManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedV = Number(manualV.replace(',', '.').trim());
    const parsedPh = Number(manualPh.replace(',', '.').trim());

    if (!Number.isFinite(parsedV) || parsedV < 0 || parsedV > 50) {
      setManualError('Volumen V muss zwischen 0 und 50 mL liegen.');
      return;
    }
    if (!Number.isFinite(parsedPh) || parsedPh < 0 || parsedPh > 14) {
      setManualError('pH-Wert muss zwischen 0,00 und 14,00 liegen.');
      return;
    }

    setManualError(null);
    setSending(true);
    setSendError(null);
    try {
      const vClean = Math.round(parsedV * 100) / 100;
      const phClean = Math.round(parsedPh * 100) / 100;
      await onSendPoint(vClean, phClean);
      setSentCount((c) => c + 1);
      setLastSent({ v: vClean, ph: phClean });
      setManualV('');
      setManualPh('');
    } catch {
      setSendError('Senden fehlgeschlagen – bitte erneut versuchen.');
    } finally {
      setSending(false);
    }
  };

  // Real Lab Mode UI
  if (realLabMode) {
    return (
      <div className="flex-1 flex flex-col justify-between p-4 max-w-md w-full mx-auto">
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 p-4">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              Echtlabor-Modus aktiv
            </p>
            <p className="mt-1 text-xs text-amber-900/80 dark:text-amber-200/80">
              Lies Volumen V(NaOH) an deiner Bürette und den pH-Wert am pH-Meter ab und sende das Wertepaar an den Beamer.
            </p>
          </div>

          <form id="real-lab-form" onSubmit={handleSendManual} className="space-y-4">
            <div>
              <label
                htmlFor="manual-v-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Zugegebenes Volumen V(NaOH) in mL
              </label>
              <input
                id="manual-v-input"
                type="text"
                inputMode="decimal"
                value={manualV}
                onChange={(e) => {
                  setManualV(e.target.value);
                  setManualError(null);
                }}
                placeholder="z. B. 12,5"
                className="w-full h-14 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xl font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="manual-ph-input"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Gemessener pH-Wert
              </label>
              <input
                id="manual-ph-input"
                type="text"
                inputMode="decimal"
                value={manualPh}
                onChange={(e) => {
                  setManualPh(e.target.value);
                  setManualError(null);
                }}
                placeholder="z. B. 4,82"
                className="w-full h-14 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xl font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {manualError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{manualError}</p>
            )}
            {sendError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{sendError}</p>
            )}
            {lastSent && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Gesendet: V = {formatDe(lastSent.v, 1)} mL, pH = {formatDe(lastSent.ph, 2)} (gesamt {sentCount})
                </span>
              </div>
            )}
          </form>
        </div>

        <div className="pt-4">
          <button
            type="submit"
            form="real-lab-form"
            disabled={sending}
            className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            {sending ? 'Wird gesendet …' : 'Labormesspunkt senden'}
          </button>
        </div>
      </div>
    );
  }

  // Virtual Burette Mode (default)
  const targetPct = (targetV / titrationDb.vMaxMl) * 100;
  const nearTarget = Math.abs(currentV - targetV) <= 0.25;
  const buretteLevelPct = Math.max(8, 100 - (currentV / titrationDb.vMaxMl) * 86);
  const beakerFillHeight = 36 + (currentV / titrationDb.vMaxMl) * 32;

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between p-4 max-w-md w-full mx-auto gap-3">
      {/* Sample Info & Target Volume */}
      <div className="shrink-0">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Unbekannte schwache Säure · 20,0 mL · 0,10 mol/L
        </p>
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
          <div>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              Dein Zielvolumen NaOH (0,10 mol/L)
            </span>
            <span
              data-testid="target-volume"
              className="text-lg font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400"
            >
              {formatDe(targetV, 1)} mL
            </span>
          </div>
          <button
            type="button"
            onClick={() => updateVolume(targetV)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
              nearTarget
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
            }`}
          >
            <Target className="w-3.5 h-3.5" aria-hidden="true" />
            {nearTarget ? 'Ziel erreicht' : 'Auf Zielwert'}
          </button>
        </div>
      </div>

      {/* Central Visual: Burette + Beaker + Digital pH-Meter */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-3 items-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
        {/* Left: Compact Animated Burette & Beaker SVG */}
        <div className="col-span-5 flex items-center justify-center h-full max-h-[210px]">
          <svg
            viewBox="0 0 120 200"
            className="w-full h-full max-w-[116px]"
            role="img"
            aria-label={`Bürette bei ${formatDe(currentV, 1)} mL, Becherglas ${beakerVisual.label}`}
          >
            {/* Burette Tube */}
            <rect
              x="49"
              y="8"
              width="22"
              height="82"
              rx="3"
              className="fill-slate-100 dark:fill-slate-800 stroke-slate-400 dark:stroke-slate-600"
              strokeWidth="1.8"
            />
            {/* Burette Liquid */}
            <rect
              x="51"
              y={8 + (80 * (100 - buretteLevelPct)) / 100}
              width="18"
              height={(80 * buretteLevelPct) / 100}
              rx="1.5"
              className="fill-sky-400/55 dark:fill-sky-400/45 transition-all duration-150"
            />
            {/* Burette Ticks */}
            {[20, 35, 50, 65, 80].map((ty) => (
              <line
                key={ty}
                x1="49"
                x2="56"
                y1={ty}
                y2={ty}
                className="stroke-slate-500 dark:stroke-slate-400"
                strokeWidth="1.2"
              />
            ))}
            {/* Stopcock & Tip */}
            <rect x="44" y="92" width="32" height="6" rx="2" className="fill-indigo-600" />
            <polygon points="57,98 63,98 61,110 59,110" className="fill-slate-400 dark:fill-slate-500" />

            {/* Falling Droplet when Dosing */}
            {isDosing && (
              <circle
                cx="60"
                cy="114"
                r="3.2"
                className="fill-sky-500 drip-animate"
              />
            )}

            {/* Beaker Liquid */}
            <rect
              x="26"
              y={188 - beakerFillHeight}
              width="68"
              height={beakerFillHeight}
              rx="4"
              fill={beakerVisual.fill}
              className="transition-all duration-200"
            />
            {/* Beaker Glass Outline */}
            <path
              d="M 22 122 L 26 186 Q 26 190 31 190 L 89 190 Q 94 190 94 186 L 98 122"
              fill="none"
              className="stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* pH Electrode dipped in beaker */}
            <rect x="76" y="106" width="6" height="68" rx="3" className="fill-slate-700 dark:fill-slate-300" />
            <circle cx="79" cy="174" r="3" className="fill-indigo-500" />
          </svg>
        </div>

        {/* Right: Digital pH-Meter & Volume Readout */}
        <div className="col-span-7 flex flex-col gap-3">
          <div className="rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-800 p-3.5 text-white">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Digitales pH-Meter</span>
              <span className={isSettling ? 'text-amber-400' : 'text-emerald-400'}>
                {isSettling ? 'pendelt ein …' : 'stabil'}
              </span>
            </div>
            <div
              data-testid="ph-readout"
              className={`mt-1 text-4xl font-mono font-bold tabular-nums tracking-tight transition-opacity duration-150 ${
                isSettling ? 'opacity-70' : 'opacity-100'
              }`}
            >
              {formatDe(measuredPh, 2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Milieu: {beakerVisual.label}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-baseline justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">Dosiert</span>
            <span
              data-testid="current-volume"
              className="text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-white"
            >
              {formatDe(currentV, 1)}{' '}
              <span className="text-xs font-normal text-slate-500">mL</span>
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Thumb Zone: Burette Slider + Step Buttons + Send CTA */}
      <div className="shrink-0 space-y-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <label htmlFor="burette-slider" className="font-medium text-slate-700 dark:text-slate-200">
              Büretten-Regler (0 – 35 mL)
            </label>
            <span className="font-mono tabular-nums">
              Ziel: {formatDe(targetV, 1)} mL
            </span>
          </div>

          <div className="relative pt-2 pb-1">
            {/* Track background + Target marker */}
            <div className="relative h-2.5 rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-500"
                style={{ width: `${(currentV / titrationDb.vMaxMl) * 100}%` }}
              />
              <div
                aria-hidden="true"
                title={`Zielvolumen ${formatDe(targetV, 1)} mL`}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-5 rounded-full bg-emerald-500 pointer-events-none"
                style={{ left: `${targetPct}%` }}
              />
            </div>

            <input
              id="burette-slider"
              type="range"
              min={0}
              max={titrationDb.vMaxMl}
              step={0.1}
              value={currentV}
              onChange={(e) => updateVolume(Number(e.target.value))}
              className="lab-slider absolute inset-x-0 top-0.5 w-full h-6"
            />
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => updateVolume(currentV - 0.1)}
              aria-label="Volumen um 0,1 mL verringern"
              className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-mono font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.98] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              0,1 mL
            </button>
            <button
              type="button"
              onClick={() => updateVolume(currentV + 0.1)}
              aria-label="Volumen um 0,1 mL erhöhen"
              className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-mono font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.98] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              0,1 mL
            </button>
          </div>
        </div>

        {sendError && (
          <p className="text-xs text-center font-medium text-rose-600 dark:text-rose-400">
            {sendError}
          </p>
        )}

        {lastSent ? (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 py-2.5 px-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Punkt ({formatDe(lastSent.v, 1)} mL · pH {formatDe(lastSent.ph, 2)}) am Beamer!
              </span>
            </div>
            <button
              type="button"
              onClick={handleNextMeasurement}
              className="w-full h-13 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Weiteres Volumen messen ({sentCount} gesendet)
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleSendVirtual()}
            disabled={sending}
            className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-base font-semibold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            {sending
              ? 'Wird gesendet …'
              : `Messpunkt (${formatDe(currentV, 1)} mL, pH ${formatDe(measuredPh, 2)}) senden`}
          </button>
        )}
      </div>
    </div>
  );
};
