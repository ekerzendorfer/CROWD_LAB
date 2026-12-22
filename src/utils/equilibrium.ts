import type { EquilibriumPoint } from '../types';

export interface EquilibriumMixture {
  a0: number;
  b0: number;
  total: number;
}

/**
 * Generates a strongly dispersed starting mixture (A0, B0) with N = A0 + B0 in [30, 100]:
 *  - ~33% pure reactant (B0 = 0)
 *  - ~33% pure product (A0 = 0)
 *  - ~33% random mixture (both > 0)
 */
export function sampleStartMixture(
  rng: () => number = Math.random
): EquilibriumMixture {
  const total = 30 + Math.floor(rng() * 71); // 30..100 inclusive
  const bucket = rng();
  let a0: number;
  let b0: number;

  if (bucket < 1 / 3) {
    a0 = total;
    b0 = 0;
  } else if (bucket < 2 / 3) {
    a0 = 0;
    b0 = total;
  } else {
    a0 = 1 + Math.floor(rng() * (total - 1));
    b0 = total - a0;
  }

  return { a0, b0, total };
}

export interface StepResult {
  nextA: number;
  nextB: number;
  forwardCount: number;
  reverseCount: number;
}

/**
 * Computes transition probabilities p(A->B) and p(B->A) such that:
 *   p(A->B) / p(B->A) = K
 *   p(A->B) + p(B->A) = relaxationRate (default 0.45)
 * After 12 discrete steps, (1 - 0.45)^12 ≈ 0.00077, ensuring convergence to
 * the exact binomial equilibrium distribution while retaining stochastic scatter.
 */
export function getTransitionProbs(
  k: number,
  relaxationRate = 0.45
): { pForward: number; pReverse: number } {
  const safeK = Math.max(0.01, k);
  const pForward = relaxationRate * (safeK / (1 + safeK));
  const pReverse = relaxationRate * (1 / (1 + safeK));
  return { pForward, pReverse };
}

export function stepEquilibrium(
  a: number,
  b: number,
  k: number,
  rng: () => number = Math.random
): StepResult {
  const { pForward, pReverse } = getTransitionProbs(k);
  let forwardCount = 0;
  let reverseCount = 0;

  for (let i = 0; i < a; i++) {
    if (rng() < pForward) forwardCount++;
  }
  for (let i = 0; i < b; i++) {
    if (rng() < pReverse) reverseCount++;
  }

  const nextA = a - forwardCount + reverseCount;
  const nextB = b + forwardCount - reverseCount;
  return { nextA, nextB, forwardCount, reverseCount };
}

/**
 * Computes the rounded equilibrium pair (aEq, bEq) from the mean of the final steps
 * (typically the last 4 of 16 steps), preserving aEq + bEq = total exactly.
 */
export function averageTailStates(
  samples: Array<{ a: number; b: number }>,
  total: number
): { aEq: number; bEq: number } {
  if (samples.length === 0) {
    return { aEq: Math.round(total / 2), bEq: total - Math.round(total / 2) };
  }
  const meanA = samples.reduce((sum, s) => sum + s.a, 0) / samples.length;
  const aEq = Math.max(0, Math.min(total, Math.round(meanA)));
  const bEq = total - aEq;
  return { aEq, bEq };
}

/**
 * Runs `steps` (default 16) discrete stochastic steps from (a0, b0) at equilibrium constant K,
 * returning the rounded average of the final `tailWindow` (default 4) steps as (aEq, bEq)
 * while strictly preserving aEq + bEq = a0 + b0.
 */
export function simulateEquilibriumRun(
  a0: number,
  b0: number,
  k: number,
  steps = 16,
  rng: () => number = Math.random,
  tailWindow = 4
): { aEq: number; bEq: number; lastForward: number; lastReverse: number } {
  const total = a0 + b0;
  let a = a0;
  let b = b0;
  let lastForward = 0;
  let lastReverse = 0;
  const tail: Array<{ a: number; b: number }> = [];
  const collectFrom = Math.max(1, steps - tailWindow + 1);

  for (let s = 1; s <= steps; s++) {
    const res = stepEquilibrium(a, b, k, rng);
    a = res.nextA;
    b = res.nextB;
    lastForward = res.forwardCount;
    lastReverse = res.reverseCount;
    if (s >= collectFrom) {
      tail.push({ a, b });
    }
  }

  const { aEq, bEq } = averageTailStates(tail, total);
  return { aEq, bEq, lastForward, lastReverse };
}

/**
 * Generates an authentic, tightly scattered equilibrium point for the Beamer Demo Swarm:
 * centered on the exact MWG expectation A_eq = N / (1 + K) with Gaussian noise
 * sigma ≈ 1.75 particles (1.5–2 particles), strictly conserving aEq + bEq = a0 + b0.
 */
export function sampleDemoEquilibriumPoint(
  a0: number,
  b0: number,
  k: number,
  sigma = 1.75,
  rng: () => number = Math.random
): { aEq: number; bEq: number } {
  const total = a0 + b0;
  const safeK = Math.max(0.01, k);
  const aTheo = total / (1 + safeK);
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const noisyA = aTheo + z * sigma;
  const aEq = Math.max(1, Math.min(total - 1, Math.round(noisyA)));
  const bEq = total - aEq;
  return { aEq, bEq };
}

/**
 * Least-squares regression through the origin:
 *   K_crowd = sum(A_i * B_i) / sum(A_i^2)
 */
export function computeMwgSlope(points: EquilibriumPoint[]): number | null {
  if (points.length === 0) return null;
  let sumAB = 0;
  let sumA2 = 0;
  for (const p of points) {
    sumAB += p.aEq * p.bEq;
    sumA2 += p.aEq * p.aEq;
  }
  if (sumA2 <= 1e-9) return null;
  return sumAB / sumA2;
}

export function buildEquilibriumCsv(points: EquilibriumPoint[]): string {
  const header = 'Phase;A_Start;B_Start;A_Gleichgewicht;B_Gleichgewicht;Quotient_B_durch_A;Zeitstempel_ISO;Quelle';
  const rows = [...points]
    .sort((a, b) => a.ts - b.ts)
    .map((p) => {
      const q = p.aEq > 0 ? (p.bEq / p.aEq).toFixed(3).replace('.', ',') : 'Inf';
      const iso = new Date(p.ts).toISOString();
      const src = p.isDemo ? 'Demo' : 'Saal';
      return `${p.phase};${p.a0};${p.b0};${p.aEq};${p.bEq};${q};${iso};${src}`;
    });
  return '\uFEFF' + [header, ...rows].join('\r\n');
}
