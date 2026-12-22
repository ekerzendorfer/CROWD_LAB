import type { AcidDefinition, TitrationPoint } from '../types';

export const KW = 1e-14;

export interface TitrationParams {
  vAcidMl: number;
  cAcidMolL: number;
  cBaseMolL: number;
  pKa: number;
}

/**
 * Exact deterministic pH calculation via charge balance bisection on pH in [0, 14].
 * Valid for both neutral weak acids (HA) and cation acids (BH+ Cl-) because Cl-
 * is a spectator ion that cancels in the net proton/charge balance:
 *   f([H+]) = [H+] + Cb - Kw/[H+] - (Ca * Ka)/([H+] + Ka) = 0
 * As pH increases from 0 -> 14, [H+] strictly decreases, so f([H+]) strictly decreases.
 */
export function calculateExactPh(vBaseMl: number, params: TitrationParams): number {
  const va = Math.max(params.vAcidMl, 1e-9);
  const vb = Math.max(vBaseMl, 0);
  const vTotal = va + vb;
  const ca = (params.cAcidMolL * va) / vTotal;
  const cb = (params.cBaseMolL * vb) / vTotal;
  const ka = Math.pow(10, -params.pKa);

  const f = (ph: number): number => {
    const h = Math.pow(10, -ph);
    return h + cb - KW / h - (ca * ka) / (h + ka);
  };

  let lo = 0.0;
  let hi = 14.0;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Box-Muller Gaussian noise with sigma = 0.04 pH, clamped to [-0.10, +0.10].
 */
export function samplePhNoise(
  sigma = 0.04,
  clampLimit = 0.1,
  rng: () => number = Math.random
): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const raw = z * sigma;
  return Math.max(-clampLimit, Math.min(clampLimit, raw));
}

export function calculateNoisyPh(
  vBaseMl: number,
  params: TitrationParams,
  sigma = 0.04,
  rng: () => number = Math.random
): number {
  const exact = calculateExactPh(vBaseMl, params);
  const noisy = exact + samplePhNoise(sigma, 0.1, rng);
  return Math.max(0, Math.min(14, Number(noisy.toFixed(2))));
}

/**
 * Weighted target volume generator in [0, 35] mL:
 *  - 10%: 0 mL or half-equivalence region [9.5, 10.5] mL
 *  - 35%: buffer region [1.0, 18.0] mL
 *  - 30%: equivalence jump region [18.5, 21.5] mL
 *  - 25%: excess base region [22.0, 35.0] mL
 */
export function sampleWeightedVolume(
  vMaxMl = 35.0,
  rng: () => number = Math.random
): number {
  const r = rng();
  let v: number;
  if (r < 0.05) {
    v = 0.0;
  } else if (r < 0.1) {
    v = 9.5 + rng() * 1.0;
  } else if (r < 0.45) {
    v = 1.0 + rng() * 17.0;
  } else if (r < 0.75) {
    v = 18.5 + rng() * 3.0;
  } else {
    v = 22.0 + rng() * Math.max(1, vMaxMl - 22.0);
  }
  return Math.max(0, Math.min(vMaxMl, Math.round(v * 10) / 10));
}

export interface CurveSample {
  v: number;
  ph: number;
}

export function generateTheoryCurve(
  params: TitrationParams,
  vMaxMl = 35.0
): CurveSample[] {
  const volumes = new Set<number>();
  for (let v = 0; v <= vMaxMl + 1e-6; v += 0.5) {
    volumes.add(Math.round(v * 100) / 100);
  }
  // High density around equivalence point (vAep = vAcid * cAcid / cBase = 20 mL)
  const vAep = (params.vAcidMl * params.cAcidMolL) / params.cBaseMolL;
  for (let v = Math.max(0, vAep - 2.5); v <= Math.min(vMaxMl, vAep + 2.5); v += 0.1) {
    volumes.add(Math.round(v * 100) / 100);
  }
  for (let v = Math.max(0, vAep - 0.5); v <= Math.min(vMaxMl, vAep + 0.5); v += 0.04) {
    volumes.add(Math.round(v * 100) / 100);
  }
  const sorted = Array.from(volumes).sort((a, b) => a - b);
  return sorted.map((v) => ({
    v,
    ph: calculateExactPh(v, params),
  }));
}

export interface AepEstimate {
  vAep: number | null;
  phAep: number | null;
  maxSlope: number;
  reliable: boolean;
  reason?: string;
}

/**
 * Estimates equivalence point V_ÄP by finding maximum smoothed slope dpH/dV
 * across binned crowd measurements.
 */
export function estimateEquivalencePoint(
  points: TitrationPoint[],
  vMaxMl = 35.0
): AepEstimate {
  if (points.length < 4) {
    return {
      vAep: null,
      phAep: null,
      maxSlope: 0,
      reliable: false,
      reason: 'Mindestens 4 verteilte Messpunkte erforderlich.',
    };
  }

  // Smoothed binned averages with 1.0 mL bins (centers at 0.5, 1.5, ..., vMax-0.5)
  const binSize = 1.0;
  const numBins = Math.ceil(vMaxMl / binSize);
  const bins: Array<{ sumV: number; sumPh: number; count: number }> = Array.from(
    { length: numBins },
    () => ({ sumV: 0, sumPh: 0, count: 0 })
  );

  for (const pt of points) {
    if (pt.v < 0 || pt.v > vMaxMl) continue;
    const idx = Math.min(numBins - 1, Math.floor(pt.v / binSize));
    bins[idx].sumV += pt.v;
    bins[idx].sumPh += pt.ph;
    bins[idx].count += 1;
  }

  const occupied = bins
    .filter((b) => b.count > 0)
    .map((b) => ({
      v: b.sumV / b.count,
      ph: b.sumPh / b.count,
      count: b.count,
    }));

  if (occupied.length < 3) {
    return {
      vAep: null,
      phAep: null,
      maxSlope: 0,
      reliable: false,
      reason: 'Messpunkte streuen noch zu wenig über die Volumenachse.',
    };
  }

  // Light 3-point weighted smoothing for internal bins if dense enough
  const smoothed = occupied.map((cur, i) => {
    if (i === 0 || i === occupied.length - 1) return cur;
    const prev = occupied[i - 1];
    const next = occupied[i + 1];
    if (next.v - prev.v <= 3.5) {
      return {
        v: cur.v,
        ph: 0.2 * prev.ph + 0.6 * cur.ph + 0.2 * next.ph,
        count: cur.count,
      };
    }
    return cur;
  });

  // Evaluate slopes between adjacent bins (preferring transitions inside [3, vMax-3])
  let bestSlope = -1;
  let bestV = 0;
  let bestPh = 7;

  for (let i = 0; i < smoothed.length - 1; i++) {
    const a = smoothed[i];
    const b = smoothed[i + 1];
    const dv = b.v - a.v;
    if (dv < 0.25) continue;
    const dph = b.ph - a.ph;
    const slope = dph / dv;
    const midV = 0.5 * (a.v + b.v);
    // Ignore edge noise near V = 0 where initial acid drop happens
    if (midV < 3.0) continue;
    if (slope > bestSlope) {
      bestSlope = slope;
      bestV = midV;
      bestPh = 0.5 * (a.ph + b.ph);
    }
  }

  if (bestSlope < 0.35) {
    return {
      vAep: null,
      phAep: null,
      maxSlope: Math.max(0, bestSlope),
      reliable: false,
      reason: 'Noch kein deutlicher pH-Sprung im Datensatz erkennbar.',
    };
  }

  return {
    vAep: Math.round(bestV * 10) / 10,
    phAep: Math.round(bestPh * 100) / 100,
    maxSlope: bestSlope,
    reliable: true,
  };
}

export interface HapEstimate {
  vHap: number | null;
  pkaCrowd: number | null;
  sampleCount: number;
  windowHalfWidth: number;
}

export function estimateHapAndPka(
  points: TitrationPoint[],
  vAep: number | null,
  windowHalfWidth = 1.5
): HapEstimate {
  if (vAep === null) {
    return { vHap: null, pkaCrowd: null, sampleCount: 0, windowHalfWidth };
  }
  const vHap = Math.round((vAep / 2) * 10) / 10;
  const inWindow = points.filter(
    (p) => Math.abs(p.v - vHap) <= windowHalfWidth
  );
  if (inWindow.length === 0) {
    return { vHap, pkaCrowd: null, sampleCount: 0, windowHalfWidth };
  }
  const avg = inWindow.reduce((sum, p) => sum + p.ph, 0) / inWindow.length;
  return {
    vHap,
    pkaCrowd: Math.round(avg * 100) / 100,
    sampleCount: inWindow.length,
    windowHalfWidth,
  };
}

export interface AcidCandidateRank {
  acid: AcidDefinition;
  deltaPka: number;
}

export function rankAcidCandidates(
  acids: AcidDefinition[],
  pkaCrowd: number | null
): AcidCandidateRank[] {
  if (pkaCrowd === null) {
    return acids.map((acid) => ({ acid, deltaPka: Number.NaN }));
  }
  return acids
    .map((acid) => ({
      acid,
      deltaPka: Math.abs(acid.pKa - pkaCrowd),
    }))
    .sort((a, b) => a.deltaPka - b.deltaPka);
}

/**
 * Map pH [0..14] to a subtle realistic universal-indicator / phenolphthalein-inspired
 * tint for the virtual beaker (very clean, non-garish Science-Lab colors).
 */
export function phToBeakerColor(ph: number): { fill: string; label: string } {
  if (ph < 3.5) return { fill: 'rgba(244, 63, 94, 0.22)', label: 'stark sauer' };
  if (ph < 5.5) return { fill: 'rgba(245, 158, 11, 0.22)', label: 'schwach sauer' };
  if (ph < 6.6) return { fill: 'rgba(234, 179, 8, 0.20)', label: 'leicht sauer' };
  if (ph < 7.6) return { fill: 'rgba(16, 185, 129, 0.22)', label: 'neutral' };
  if (ph < 9.5) return { fill: 'rgba(59, 130, 246, 0.22)', label: 'schwach basisch' };
  return { fill: 'rgba(99, 102, 241, 0.28)', label: 'stark basisch' };
}

export function formatDe(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '–';
  return value.toFixed(decimals).replace('.', ',');
}

export function buildTitrationCsv(points: TitrationPoint[]): string {
  const header = 'V_NaOH_mL;pH;Zeitstempel_ISO;Quelle';
  const rows = [...points]
    .sort((a, b) => a.v - b.v)
    .map((p) => {
      const vStr = p.v.toFixed(2).replace('.', ',');
      const phStr = p.ph.toFixed(2).replace('.', ',');
      const iso = new Date(p.ts).toISOString();
      const src = p.isDemo ? 'Demo' : 'Saal';
      return `${vStr};${phStr};${iso};${src}`;
    });
  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
