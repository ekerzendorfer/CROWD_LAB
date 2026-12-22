import React, { useState } from 'react';
import type { EquilibriumPoint, EquilibriumScenario } from '../../types';
import { formatDe } from '../../utils/chemistry';

interface EquilibriumChartProps {
  points: EquilibriumPoint[];
  scenario: EquilibriumScenario;
  showStartChaos: boolean;
  showMwgLine1: boolean;
  showPhase2: boolean;
  k1Crowd: number | null;
  k2Crowd: number | null;
}

const W = 840;
const H = 520;
const PAD = { top: 26, right: 32, bottom: 54, left: 62 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function lineEndpoint(slope: number): { x: number; y: number } {
  if (slope <= 0) return { x: 100, y: 0 };
  if (slope <= 1) {
    return { x: 100, y: 100 * slope };
  }
  return { x: 100 / slope, y: 100 };
}

export const EquilibriumChart: React.FC<EquilibriumChartProps> = ({
  points,
  scenario,
  showStartChaos,
  showMwgLine1,
  showPhase2,
  k1Crowd,
  k2Crowd,
}) => {
  const [hovered, setHovered] = useState<EquilibriumPoint | null>(null);

  const xOf = (a: number) => PAD.left + (Math.max(0, Math.min(100, a)) / 100) * PLOT_W;
  const yOf = (b: number) => PAD.top + ((100 - Math.max(0, Math.min(100, b))) / 100) * PLOT_H;

  const phase1Pts = points.filter((p) => p.phase === 1);
  const phase2Pts = showPhase2 ? points.filter((p) => p.phase === 2) : [];
  const visiblePoints = [...phase1Pts, ...phase2Pts];

  const ticks = [0, 20, 40, 60, 80, 100];

  const k1End = k1Crowd !== null ? lineEndpoint(k1Crowd) : null;
  const k2End = k2Crowd !== null ? lineEndpoint(k2Crowd) : null;
  const k1TheoEnd = lineEndpoint(scenario.k1);
  const k2TheoEnd = lineEndpoint(scenario.k2);

  return (
    <div className="relative w-full h-full flex flex-col">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-full select-none"
        role="img"
        aria-label={`Gleichgewichtsdiagramm mit ${visiblePoints.length} Messpunkten`}
        data-testid="equilibrium-chart"
      >
        {/* Plot Background */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={PLOT_W}
          height={PLOT_H}
          className="fill-slate-50/70 dark:fill-slate-950/60"
          rx={6}
        />

        {/* Gridlines */}
        {ticks.map((t) => (
          <g key={`grid-${t}`}>
            <line
              x1={PAD.left}
              x2={PAD.left + PLOT_W}
              y1={yOf(t)}
              y2={yOf(t)}
              className="stroke-slate-200/80 dark:stroke-slate-800/80"
              strokeWidth={1}
            />
            <line
              x1={xOf(t)}
              x2={xOf(t)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              className="stroke-slate-200/80 dark:stroke-slate-800/80"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 12}
              y={yOf(t) + 4}
              textAnchor="end"
              className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono"
            >
              {t}
            </text>
            <text
              x={xOf(t)}
              y={PAD.top + PLOT_H + 22}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono"
            >
              {t}
            </text>
          </g>
        ))}

        {/* Axes Border */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={PLOT_W}
          height={PLOT_H}
          fill="none"
          className="stroke-slate-300 dark:stroke-slate-700"
          strokeWidth={1.25}
          rx={6}
        />

        {/* 1:1 Reference Diagonal ([A] = [B]) */}
        <line
          x1={xOf(0)}
          y1={yOf(0)}
          x2={xOf(100)}
          y2={yOf(100)}
          className="stroke-slate-400 dark:stroke-slate-600"
          strokeWidth={1.5}
          strokeDasharray="6 5"
        />
        <text
          x={xOf(76)}
          y={yOf(79)}
          transform={`rotate(-31.5, ${xOf(76)}, ${yOf(79)})`}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[11.5px] font-medium"
        >
          50 : 50 ≠ Gleichgewicht!
        </text>

        {/* Axis Titles */}
        <text
          x={PAD.left + PLOT_W / 2}
          y={H - 10}
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-300 text-[13px] font-semibold"
        >
          Teilchenzahl [A] (Edukt)
        </text>
        <text
          x={18}
          y={PAD.top + PLOT_H / 2}
          textAnchor="middle"
          transform={`rotate(-90, 18, ${PAD.top + PLOT_H / 2})`}
          className="fill-slate-700 dark:fill-slate-300 text-[13px] font-semibold"
        >
          Teilchenzahl [B] (Produkt)
        </text>

        {/* Layer 1: Start-Chaos dots & conservation arrows (A + B = const.) */}
        {showStartChaos &&
          visiblePoints.map((pt) => {
            const x1 = xOf(pt.a0);
            const y1 = yOf(pt.b0);
            const x2 = xOf(pt.aEq);
            const y2 = yOf(pt.bEq);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const dist = Math.hypot(dx, dy);
            const ux = dist > 0 ? dx / dist : 0;
            const uy = dist > 0 ? dy / dist : 0;
            const tx = x2 - ux * 8;
            const ty = y2 - uy * 8;
            const headLen = 6;
            const headW = 3.2;
            const bx = tx - ux * headLen;
            const by = ty - uy * headLen;
            const lx = bx - uy * headW;
            const ly = by + ux * headW;
            const rx = bx + uy * headW;
            const ry = by - ux * headW;
            const strokeColor = pt.phase === 1 ? '#6366f1' : '#d97706';
            return (
              <g key={`chaos-${pt.id}`}>
                <circle
                  cx={x1}
                  cy={y1}
                  r={3.5}
                  className="fill-slate-400/75 dark:fill-slate-500/75"
                />
                {dist > 14 && (
                  <>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={tx}
                      y2={ty}
                      stroke={strokeColor}
                      strokeOpacity={0.4}
                      strokeWidth={1.25}
                      strokeDasharray="4 3"
                    />
                    <path
                      d={`M${lx.toFixed(1)},${ly.toFixed(1)} L${tx.toFixed(1)},${ty.toFixed(1)} L${rx.toFixed(1)},${ry.toFixed(1)}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeOpacity={0.65}
                      strokeWidth={1.3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}
              </g>
            );
          })}

        {/* Layer 2: Phase 1 MWG Regression Line + subtle Theoretical Reference */}
        {showMwgLine1 && (
          <g>
            {/* Subtle theoretical K1 reference */}
            <line
              x1={xOf(0)}
              y1={yOf(0)}
              x2={xOf(k1TheoEnd.x)}
              y2={yOf(k1TheoEnd.y)}
              stroke="#4f46e5"
              strokeOpacity={0.28}
              strokeWidth={1.5}
              strokeDasharray="3 4"
            />
            {k1End && k1Crowd !== null && (
              <>
                <line
                  x1={xOf(0)}
                  y1={yOf(0)}
                  x2={xOf(k1End.x)}
                  y2={yOf(k1End.y)}
                  stroke="#4f46e5"
                  strokeWidth={2.8}
                  strokeLinecap="round"
                />
                <g
                  transform={`translate(${Math.min(xOf(k1End.x) - 12, W - 190)}, ${Math.max(
                    PAD.top + 8,
                    yOf(k1End.y) + 8
                  )})`}
                >
                  <rect width={154} height={24} rx={5} className="fill-indigo-600" />
                  <text
                    x={77}
                    y={16}
                    textAnchor="middle"
                    className="fill-white text-[11.5px] font-mono font-semibold"
                  >
                    T<tspan dy="2.5" fontSize="8.5">1</tspan>
                    <tspan dy="-2.5">: K</tspan>
                    <tspan dy="2.5" fontSize="8.5">Crowd</tspan>
                    <tspan dy="-2.5"> = {formatDe(k1Crowd, 2)}</tspan>
                  </text>
                </g>
              </>
            )}
          </g>
        )}

        {/* Layer 3: Phase 2 MWG Regression Line */}
        {showPhase2 && (
          <g>
            <line
              x1={xOf(0)}
              y1={yOf(0)}
              x2={xOf(k2TheoEnd.x)}
              y2={yOf(k2TheoEnd.y)}
              stroke="#ea580c"
              strokeOpacity={0.3}
              strokeWidth={1.5}
              strokeDasharray="3 4"
            />
            {k2End && k2Crowd !== null && (
              <>
                <line
                  x1={xOf(0)}
                  y1={yOf(0)}
                  x2={xOf(k2End.x)}
                  y2={yOf(k2End.y)}
                  stroke="#ea580c"
                  strokeWidth={2.8}
                  strokeLinecap="round"
                />
                <g
                  transform={`translate(${Math.min(xOf(k2End.x) - 12, W - 190)}, ${Math.min(
                    PAD.top + PLOT_H - 34,
                    Math.max(PAD.top + 38, yOf(k2End.y) - 12)
                  )})`}
                >
                  <rect width={154} height={24} rx={5} className="fill-amber-600" />
                  <text
                    x={77}
                    y={16}
                    textAnchor="middle"
                    className="fill-white text-[11.5px] font-mono font-semibold"
                  >
                    T<tspan dy="2.5" fontSize="8.5">2</tspan>
                    <tspan dy="-2.5">: K</tspan>
                    <tspan dy="2.5" fontSize="8.5">Crowd</tspan>
                    <tspan dy="-2.5"> = {formatDe(k2Crowd, 2)}</tspan>
                  </text>
                </g>
              </>
            )}
          </g>
        )}

        {/* Phase 1 Equilibrium Points (Indigo) */}
        {phase1Pts.map((pt) => {
          const isHovered = hovered?.id === pt.id;
          return (
            <circle
              key={pt.id}
              cx={xOf(pt.aEq)}
              cy={yOf(pt.bEq)}
              r={isHovered ? 7.5 : 5.4}
              className="point-pop fill-indigo-600 dark:fill-indigo-400 stroke-white dark:stroke-slate-900 cursor-pointer"
              strokeWidth={isHovered ? 2.2 : 1.5}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}

        {/* Phase 2 Equilibrium Points (Amber / Orange-Red) */}
        {phase2Pts.map((pt) => {
          const isHovered = hovered?.id === pt.id;
          return (
            <circle
              key={pt.id}
              cx={xOf(pt.aEq)}
              cy={yOf(pt.bEq)}
              r={isHovered ? 7.5 : 5.4}
              className="point-pop fill-amber-600 dark:fill-amber-400 stroke-white dark:stroke-slate-900 cursor-pointer"
              strokeWidth={isHovered ? 2.2 : 1.5}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}

        {/* Empty State */}
        {visiblePoints.length === 0 && (
          <g>
            <text
              x={PAD.left + PLOT_W / 2}
              y={PAD.top + PLOT_H / 2 - 8}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[16px] font-medium"
            >
              Warte auf Gleichgewichtspunkte aus dem Saal …
            </text>
            <text
              x={PAD.left + PLOT_W / 2}
              y={PAD.top + PLOT_H / 2 + 16}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-600 text-[12.5px]"
            >
              QR-Code scannen oder Taste „S“ für Demo-Schwarm (+25) drücken
            </text>
          </g>
        )}

        {/* Hover Tooltip */}
        {hovered && (
          <g
            transform={`translate(${
              xOf(hovered.aEq) > W - 210 ? xOf(hovered.aEq) - 186 : xOf(hovered.aEq) + 12
            }, ${Math.max(PAD.top + 8, yOf(hovered.bEq) - 36)})`}
            className="pointer-events-none"
          >
            <rect
              x={0}
              y={0}
              width={176}
              height={32}
              rx={6}
              className="fill-slate-900/95 dark:fill-slate-100/95"
            />
            <text
              x={88}
              y={20}
              textAnchor="middle"
              className="fill-white dark:fill-slate-900 text-[11px] font-mono font-medium"
            >
              T{hovered.phase === 1 ? '₁' : '₂'}: A={hovered.aEq}, B={hovered.bEq} (Start {hovered.a0}/{hovered.b0})
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
