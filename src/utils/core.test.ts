import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CrowdLabDb, EquilibriumPoint, TitrationPoint } from '../types';
import {
  calculateExactPh,
  estimateEquivalencePoint,
  estimateHapAndPka,
  rankAcidCandidates,
  samplePhNoise,
  sampleWeightedVolume,
} from './chemistry';
import {
  averageTailStates,
  computeMwgSlope,
  sampleDemoEquilibriumPoint,
  sampleStartMixture,
  simulateEquilibriumRun,
} from './equilibrium';
import {
  isValidRoomCode,
  normalizeRoomCode,
  parseRawPoint,
} from './firebaseRest';
import { generateQrSvgString, parseQrSvgString } from '../components/QrCodeSvg';

// Deterministic Mulberry32 PRNG for reproducible tests
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dbPath = path.resolve(process.cwd(), 'public/crowd_lab_db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf-8')) as CrowdLabDb;

test('exact pH bisection matches referencePoints for all 7 acids in crowd_lab_db.json', () => {
  for (const acid of db.titration.acids) {
    const params = {
      vAcidMl: db.titration.vAcidMl,
      cAcidMolL: db.titration.cAcidMolL,
      cBaseMolL: db.titration.cBaseMolL,
      pKa: acid.pKa,
    };

    const phStart = calculateExactPh(0, params);
    const phHap = calculateExactPh(10, params);
    const phAep = calculateExactPh(20, params);
    const phExcess30 = calculateExactPh(30, params);

    assert.ok(
      Math.abs(phStart - acid.referencePoints.phStart) <= 0.02,
      `${acid.name} phStart: got ${phStart.toFixed(3)}, expected ${acid.referencePoints.phStart}`
    );
    assert.ok(
      Math.abs(phHap - acid.referencePoints.phHap) <= 0.02,
      `${acid.name} phHap: got ${phHap.toFixed(3)}, expected ${acid.referencePoints.phHap}`
    );
    assert.ok(
      Math.abs(phAep - acid.referencePoints.phAep) <= 0.02,
      `${acid.name} phAep: got ${phAep.toFixed(3)}, expected ${acid.referencePoints.phAep}`
    );
    assert.ok(
      Math.abs(phExcess30 - acid.referencePoints.phExcess30) <= 0.02,
      `${acid.name} phExcess30: got ${phExcess30.toFixed(3)}, expected ${acid.referencePoints.phExcess30}`
    );
  }
});

test('Gaussian pH noise stays strictly within +-0.10 clamp bounds', () => {
  const rng = createRng(42);
  for (let i = 0; i < 500; i++) {
    const n = samplePhNoise(0.04, 0.1, rng);
    assert.ok(n >= -0.1 && n <= 0.1, `noise ${n} out of clamp`);
  }
});

test('weighted volume sampler covers [0, 35] mL with heavy jump/buffer density', () => {
  const rng = createRng(101);
  let jumpCount = 0;
  let bufferCount = 0;
  for (let i = 0; i < 1000; i++) {
    const v = sampleWeightedVolume(35, rng);
    assert.ok(v >= 0 && v <= 35, `volume ${v} out of bounds`);
    if (v >= 18.5 && v <= 21.5) jumpCount++;
    if (v >= 1.0 && v <= 18.0) bufferCount++;
  }
  assert.ok(jumpCount > 240 && jumpCount < 380, `jumpCount=${jumpCount}`);
  assert.ok(bufferCount > 320 && bufferCount < 480, `bufferCount=${bufferCount}`);
});

test('AEP estimator, HAP pKa_crowd, and Acid Detective identify Essigsäure accurately', () => {
  const rng = createRng(777);
  const acetic = db.titration.acids.find((a) => a.id === 'essigsaeure')!;
  const params = {
    vAcidMl: db.titration.vAcidMl,
    cAcidMolL: db.titration.cAcidMolL,
    cBaseMolL: db.titration.cBaseMolL,
    pKa: acetic.pKa,
  };

  const points: TitrationPoint[] = Array.from({ length: 45 }, (_, i) => {
    const v = sampleWeightedVolume(35, rng);
    const ph = calculateExactPh(v, params) + samplePhNoise(0.04, 0.1, rng);
    return { id: `p${i}`, mode: 'titration', v, ph, ts: 1700000000000 + i };
  });

  const aep = estimateEquivalencePoint(points, 35);
  assert.equal(aep.reliable, true);
  assert.ok(aep.vAep !== null && Math.abs(aep.vAep - 20.0) <= 1.2, `vAep=${aep.vAep}`);

  const hap = estimateHapAndPka(points, aep.vAep, 1.5);
  assert.ok(hap.pkaCrowd !== null && Math.abs(hap.pkaCrowd - 4.76) <= 0.12, `pkaCrowd=${hap.pkaCrowd}`);

  const ranked = rankAcidCandidates(db.titration.acids, hap.pkaCrowd);
  assert.ok(
    ranked[0].acid.id === 'essigsaeure' || ranked[1].acid.id === 'essigsaeure',
    `top candidates: ${ranked[0].acid.name}, ${ranked[1].acid.name}`
  );
});

test('equilibrium stochastic simulation converges to K1 and K2 and MWG slope matches', () => {
  const rng = createRng(2026);
  const k1 = 2.5;
  const k2 = 0.75;

  const phase1Points: EquilibriumPoint[] = [];
  const phase2Points: EquilibriumPoint[] = [];

  for (let i = 0; i < 60; i++) {
    const mix = sampleStartMixture(rng);
    assert.ok(mix.total >= 30 && mix.total <= 100);
    assert.equal(mix.a0 + mix.b0, mix.total);

    const run1 = simulateEquilibriumRun(mix.a0, mix.b0, k1, 16, rng);
    assert.equal(run1.aEq + run1.bEq, mix.total);
    phase1Points.push({
      id: `e1-${i}`,
      mode: 'equilibrium',
      phase: 1,
      a0: mix.a0,
      b0: mix.b0,
      aEq: run1.aEq,
      bEq: run1.bEq,
      ts: 1700000000000 + i,
    });

    const run2 = simulateEquilibriumRun(run1.aEq, run1.bEq, k2, 16, rng);
    assert.equal(run2.aEq + run2.bEq, mix.total);
    phase2Points.push({
      id: `e2-${i}`,
      mode: 'equilibrium',
      phase: 2,
      a0: run1.aEq,
      b0: run1.bEq,
      aEq: run2.aEq,
      bEq: run2.bEq,
      ts: 1700000001000 + i,
    });
  }

  const k1Crowd = computeMwgSlope(phase1Points);
  const k2Crowd = computeMwgSlope(phase2Points);
  assert.ok(k1Crowd !== null && Math.abs(k1Crowd - k1) < 0.2, `k1Crowd=${k1Crowd}`);
  assert.ok(k2Crowd !== null && Math.abs(k2Crowd - k2) < 0.12, `k2Crowd=${k2Crowd}`);
});

test('averageTailStates and sampleDemoEquilibriumPoint preserve exact N and target sigma ~1.5-2', () => {
  const avg = averageTailStates(
    [
      { a: 21, b: 59 },
      { a: 23, b: 57 },
      { a: 22, b: 58 },
      { a: 24, b: 56 },
    ],
    80
  );
  assert.equal(avg.aEq, 23);
  assert.equal(avg.bEq, 57);
  assert.equal(avg.aEq + avg.bEq, 80);

  const rng = createRng(999);
  const k = 2.5;
  const residuals: number[] = [];
  for (let i = 0; i < 400; i++) {
    const mix = sampleStartMixture(rng);
    const pt = sampleDemoEquilibriumPoint(mix.a0, mix.b0, k, 1.75, rng);
    assert.equal(pt.aEq + pt.bEq, mix.total);
    const aTheo = mix.total / (1 + k);
    residuals.push(pt.aEq - aTheo);
  }
  const variance = residuals.reduce((s, r) => s + r * r, 0) / residuals.length;
  const std = Math.sqrt(variance);
  assert.ok(std >= 1.4 && std <= 2.1, `expected std in [1.4, 2.1], got ${std.toFixed(2)}`);
});

test('room code normalization/validation and raw point parsing match Firebase rules', () => {
  assert.equal(normalizeRoomCode('linz 26!'), 'LINZ26');
  assert.equal(isValidRoomCode('LINZ26'), true);
  assert.equal(isValidRoomCode('CL-4821'), true);
  assert.equal(isValidRoomCode('AB'), false);
  assert.equal(isValidRoomCode('A'.repeat(25)), false);

  const parsedT = parseRawPoint('k1', { mode: 'titration', v: 12.5, ph: 4.82, ts: 123456 });
  assert.ok(parsedT && parsedT.mode === 'titration' && parsedT.v === 12.5);

  const parsedE = parseRawPoint('k2', { mode: 'equilibrium', phase: 2, a0: 30, b0: 50, aEq: 46, bEq: 34, ts: 123456 });
  assert.ok(parsedE && parsedE.mode === 'equilibrium' && parsedE.phase === 2);

  assert.equal(parseRawPoint('bad', { mode: 'unknown' }), null);
});

test('offline qrcode package generates valid decodable SVG for join URLs', async () => {
  const shortUrl = 'https://ekerzendorfer.github.io/CROWD_LAB/?join=LINZ26';
  const longUrl = 'https://ais-dev-n5uhuk6jfetqjmstb3ktmn-968448492159.europe-west2.run.app/?join=CL-4821';

  for (const url of [shortUrl, longUrl]) {
    const svgStr = await generateQrSvgString(url);
    assert.ok(svgStr.includes('<svg'), 'SVG root present');
    assert.ok(svgStr.includes('stroke="#0f172a"'), 'dark module color matches #0f172a');
    assert.ok(svgStr.includes('fill="#ffffff"'), 'light background color matches #ffffff');

    const parsed = parseQrSvgString(svgStr);
    assert.ok(parsed !== null, 'SVG parsed cleanly into viewBox and paths');
    assert.match(parsed.viewBox, /^0 0 \d+ \d+$/);
    assert.ok(parsed.fgPath.length > 50, 'foreground QR path has data');
  }
});
