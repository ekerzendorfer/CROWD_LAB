import React, { useMemo, useState } from 'react';
import type { AcidDefinition, TitrationPoint } from '../../types';
import {
  type AepEstimate,
  type HapEstimate,
  formatDe,
  generateTheoryCurve,
} from '../../utils/chemistry';

interface TitrationChartProps {
  points: TitrationPoint[];
  vMaxMl: number;
  vAcidMl: number;
  cAcidMolL: number;
  cBaseMolL: number;
  selectedAcid: AcidDefinition;
  showAep: boolean;
  showHap: boolean;
  showTheory: boolean;
  aepEstimate: AepEstimate;
  hapEstimate: HapEstimate;
}

const W = 840;
const H = 520;
const PAD = { top: 26, right: 32, bottom: 54, left: 62 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

export const TitrationChart: React.FC<TitrationChartProps> = ({
  points,
  vMaxMl,
  vAcidMl,
  cAcidMolL,
  cBaseMolL,
  selectedAcid,
  showAep,
  showHap,
  showTheory,
  aepEstimate,
  hapEstimate,
}) => {
  const [hovered, setHovered] = useState<TitrationPoint | null>(null);

  const xOf = (v: number) => PAD.left + (Math.max(0, Math.min(vMaxMl, v)) / vMaxMl) * PLOT_W;
  const yOf = (ph: number) => PAD.top + ((14 - Math.max(0, Math.min(14, ph))) / 14) * PLOT_H;

  const theoryPath = useMemo(() => {
    if (!showTheory) return '';
    const curve = generateTheoryCurve(
      { vAcidMl, cAcidMolL, cBaseMolL, pKa: selectedAcid.pKa },
      vMaxMl
    );
    return curve
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(pt.v).toFixed(1)},${yOf(pt.ph).toFixed(1)}`)
      .join(' ');
  }, [showTheory, vAcidMl, cAcidMolL, cBaseMolL, selectedAcid.pKa, vMaxMl]);

  const xTicks = [0, 5, 10, 15, 20, 25, 30, 35];
  const yTicks = [0, 2, 4, 6, 7, 8, 10, 12, 14];

  return (
    <div className="relative w-full h-full flex flex-col">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-full select-none"
        role="img"
        aria-label={`Titrationsdiagramm mit ${points.length} Messpunkten`}
        data-testid="titration-chart"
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

        {/* Horizontal Gridlines */}
        {yTicks.map((ph) => {
          const y = yOf(ph);
          const isNeutral = ph === 7;
          return (
            <g key={`y-${ph}`}>
              <line
                x1={PAD.left}
                x2={PAD.left + PLOT_W}
                y1={y}
                y2={y}
                className={
                  isNeutral
                    ? 'stroke-slate-300 dark:stroke-slate-700'
                    : 'stroke-slate-200/80 dark:stroke-slate-800/80'
                }
                strokeWidth={isNeutral ? 1.2 : 1}
                strokeDasharray={isNeutral ? '4 4' : undefined}
              />
              <text
                x={PAD.left - 12}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono"
              >
                {ph}
              </text>
            </g>
          );
        })}

        {/* Vertical Gridlines */}
        {xTicks.map((v) => {
          const x = xOf(v);
          return (
            <g key={`x-${v}`}>
              <line
                x1={x}
                x2={x}
                y1={PAD.top}
                y2={PAD.top + PLOT_H}
                className="stroke-slate-200/80 dark:stroke-slate-800/80"
                strokeWidth={1}
              />
              <text
                x={x}
                y={PAD.top + PLOT_H + 22}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono"
              >
                {v}
              </text>
            </g>
          );
        })}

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

        {/* Axis Titles */}
        <text
          x={PAD.left + PLOT_W / 2}
          y={H - 10}
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-300 text-[13px] font-semibold"
        >
          V(NaOH) in mL  (0,10 mol/L)
        </text>
        <text
          x={18}
          y={PAD.top + PLOT_H / 2}
          textAnchor="middle"
          transform={`rotate(-90, 18, ${PAD.top + PLOT_H / 2})`}
          className="fill-slate-700 dark:fill-slate-300 text-[13px] font-semibold"
        >
          pH-Wert
        </text>

        {/* Stage 2: HAP window shading & dashed projection lines */}
        {showHap && hapEstimate.vHap !== null && (
          <g>
            <rect
              x={xOf(Math.max(0, hapEstimate.vHap - hapEstimate.windowHalfWidth))}
              y={PAD.top}
              width={
                xOf(Math.min(vMaxMl, hapEstimate.vHap + hapEstimate.windowHalfWidth)) -
                xOf(Math.max(0, hapEstimate.vHap - hapEstimate.windowHalfWidth))
              }
              height={PLOT_H}
              className="fill-emerald-500/10 dark:fill-emerald-400/10"
            />
            {hapEstimate.pkaCrowd !== null && (
              <>
                <line
                  x1={xOf(hapEstimate.vHap)}
                  x2={xOf(hapEstimate.vHap)}
                  y1={PAD.top + PLOT_H}
                  y2={yOf(hapEstimate.pkaCrowd)}
                  stroke="#059669"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
                <line
                  x1={PAD.left}
                  x2={xOf(hapEstimate.vHap)}
                  y1={yOf(hapEstimate.pkaCrowd)}
                  y2={yOf(hapEstimate.pkaCrowd)}
                  stroke="#059669"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
                <circle
                  cx={xOf(hapEstimate.vHap)}
                  cy={yOf(hapEstimate.pkaCrowd)}
                  r={6.5}
                  fill="#059669"
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                {/* Label on pH axis */}
                <g transform={`translate(${PAD.left + 8}, ${yOf(hapEstimate.pkaCrowd) - 26})`}>
                  <rect
                    x={0}
                    y={0}
                    width={146}
                    height={23}
                    rx={5}
                    className="fill-emerald-600"
                  />
                  <text
                    x={73}
                    y={15}
                    textAnchor="middle"
                    className="fill-white text-[11px] font-mono font-semibold"
                  >
                    pK
                    <tspan dy="2.5" fontSize="8.5">
                      a,Crowd
                    </tspan>
                    <tspan dy="-2.5"> ≈ {formatDe(hapEstimate.pkaCrowd, 2)}</tspan>
                  </text>
                </g>
                {/* Label on V axis */}
                <g transform={`translate(${xOf(hapEstimate.vHap) - 46}, ${PAD.top + PLOT_H - 26})`}>
                  <rect
                    x={0}
                    y={0}
                    width={92}
                    height={20}
                    rx={4}
                    className="fill-emerald-600/90"
                  />
                  <text
                    x={46}
                    y={14}
                    textAnchor="middle"
                    className="fill-white text-[10.5px] font-mono font-medium"
                  >
                    HÄP {formatDe(hapEstimate.vHap, 1)} mL
                  </text>
                </g>
              </>
            )}
          </g>
        )}

        {/* Stage 1: AEP vertical marker */}
        {showAep && aepEstimate.reliable && aepEstimate.vAep !== null && (
          <g>
            <line
              x1={xOf(aepEstimate.vAep)}
              x2={xOf(aepEstimate.vAep)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              stroke="#d97706"
              strokeWidth={2}
              strokeDasharray="7 4"
            />
            {aepEstimate.phAep !== null && (
              <circle
                cx={xOf(aepEstimate.vAep)}
                cy={yOf(aepEstimate.phAep)}
                r={6}
                fill="#d97706"
                stroke="#ffffff"
                strokeWidth={2}
              />
            )}
            <g transform={`translate(${Math.min(xOf(aepEstimate.vAep) + 8, W - 156)}, ${PAD.top + 10})`}>
              <rect
                x={0}
                y={0}
                width={122}
                height={24}
                rx={5}
                className="fill-amber-600"
              />
              <text
                x={61}
                y={16}
                textAnchor="middle"
                className="fill-white text-[11.5px] font-mono font-semibold"
              >
                V
                <tspan dy="2.5" fontSize="8.5">
                  ÄP
                </tspan>
                <tspan dy="-2.5"> ≈ {formatDe(aepEstimate.vAep, 1)} mL</tspan>
              </text>
            </g>
          </g>
        )}

        {/* Stage 4: Exact theoretical titration curve */}
        {showTheory && theoryPath && (
          <path
            d={theoryPath}
            fill="none"
            stroke="#4f46e5"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="opacity-90"
          />
        )}

        {/* Crowd Measurement Scatter Points */}
        {points.map((pt) => {
          const cx = xOf(pt.v);
          const cy = yOf(pt.ph);
          const isHovered = hovered?.id === pt.id;
          return (
            <circle
              key={pt.id}
              cx={cx}
              cy={cy}
              r={isHovered ? 7.5 : 5.2}
              className={`point-pop cursor-pointer transition-opacity ${
                pt.isDemo
                  ? 'fill-indigo-500/85 dark:fill-indigo-400/90 stroke-white dark:stroke-slate-900'
                  : 'fill-indigo-600 dark:fill-indigo-400 stroke-white dark:stroke-slate-900'
              }`}
              strokeWidth={isHovered ? 2.2 : 1.4}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}

        {/* Empty State Prompt inside Chart */}
        {points.length === 0 && (
          <g>
            <text
              x={PAD.left + PLOT_W / 2}
              y={PAD.top + PLOT_H / 2 - 8}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[16px] font-medium"
            >
              Warte auf Messpunkte aus dem Saal …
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
              xOf(hovered.v) > W - 180 ? xOf(hovered.v) - 152 : xOf(hovered.v) + 12
            }, ${Math.max(PAD.top + 8, yOf(hovered.ph) - 34)})`}
            className="pointer-events-none"
          >
            <rect
              x={0}
              y={0}
              width={140}
              height={30}
              rx={6}
              className="fill-slate-900/95 dark:fill-slate-100/95"
            />
            <text
              x={70}
              y={19}
              textAnchor="middle"
              className="fill-white dark:fill-slate-900 text-[11px] font-mono font-medium"
            >
              V={formatDe(hovered.v, 1)} mL · pH={formatDe(hovered.ph, 2)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
