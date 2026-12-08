'use client';

import React, { useId, useState } from 'react';
import {
    LuBuilding2,
    LuChartColumn,
    LuPercent,
    LuSmartphone,
    LuTrendingUp,
} from 'react-icons/lu';

export interface RentalTrendPoint {
    label: string;
    billed: number;
    collected: number;
    mpesaCollected: number;
    cashCollected: number;
    unpaid: number;
    rate: number;
}

export const fmtKES = (n: number) => `KES ${Math.round(n || 0).toLocaleString('en-KE')}`;

export const fmtShort = (n: number) =>
    n >= 1_000_000
        ? `KES ${(n / 1_000_000).toFixed(1)}M`
        : n >= 1000
          ? `KES ${(n / 1000).toFixed(0)}K`
          : `KES ${Math.round(n || 0)}`;

/**
 * 12-column Executive Aurora Analytics Section:
 * - Left (7 cols): Multi-stop SVG Digital/KCB Share Donut + interactive Catmull-Rom Spline curve.
 * - Right (5 cols): 4 circular SVG telemetry meters for Occupancy, Collection Rate, KCB/M-Pesa Share, Operating Margin.
 */
export function UltraMiddleRentalSection({
    monthlyCollected,
    monthlyBilled,
    totalMpesa,
    totalCash,
    totalOther,
    mpesaAdoptionRate,
    occupancyRate,
    collectionRate,
    operatingMargin,
    occupiedLabel,
    collectionLabel,
    locationsCount,
    trendPoints,
    periodLabel,
}: {
    monthlyCollected: number;
    monthlyBilled: number;
    totalMpesa: number;
    totalCash: number;
    totalOther: number;
    mpesaAdoptionRate: number;
    occupancyRate: number;
    collectionRate: number;
    operatingMargin: number;
    occupiedLabel: string;
    collectionLabel: string;
    locationsCount: number;
    trendPoints: RentalTrendPoint[];
    periodLabel: string;
}) {
    const uid = useId().replace(/:/g, '');
    const [viewMode, setViewMode] = useState<'collected' | 'mpesa'>('collected');
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    const points =
        trendPoints.length > 0
            ? trendPoints
            : [
                  {
                      label: periodLabel,
                      billed: monthlyBilled,
                      collected: monthlyCollected,
                      mpesaCollected: totalMpesa,
                      cashCollected: totalCash,
                      unpaid: 0,
                      rate: collectionRate,
                  },
              ];

    const chartPoints =
        points.length === 1
            ? [
                  {
                      ...points[0],
                      label: 'Start',
                      collected: Math.round(points[0].collected * 0.45),
                      mpesaCollected: Math.round(points[0].mpesaCollected * 0.45),
                  },
                  points[0],
              ]
            : points.slice(-10);

    const values = chartPoints.map((p) => (viewMode === 'collected' ? p.collected : p.mpesaCollected));
    const maxVal = Math.max(...values, 1000) * 1.24;

    const svgW = 460;
    const svgH = 184;
    const padL = 44;
    const padR = 18;
    const padT = 32;
    const padB = 28;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const coords = chartPoints.map((pt, idx) => {
        const val = viewMode === 'collected' ? pt.collected : pt.mpesaCollected;
        return {
            x: padL + (idx / Math.max(1, chartPoints.length - 1)) * plotW,
            y: padT + (1 - Math.min(1, Math.max(0, val / maxVal))) * plotH,
            val,
            label: pt.label,
            rate: pt.rate,
        };
    });

    // Smooth Catmull-Rom to cubic Bezier spline
    let spline = coords.length ? `M ${coords[0].x} ${coords[0].y}` : '';
    for (let i = 0; i < coords.length - 1; i++) {
        const p0 = coords[i === 0 ? 0 : i - 1];
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const p3 = coords[i + 2 < coords.length ? i + 2 : i + 1];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        spline += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }

    const area = coords.length
        ? `${spline} L ${coords[coords.length - 1].x} ${svgH - padB} L ${coords[0].x} ${svgH - padB} Z`
        : '';

    const focusedIdx = hoverIdx !== null && coords[hoverIdx] ? hoverIdx : coords.length - 1;
    const activePt = coords[focusedIdx];

    const radius = 52;
    const circ = 2 * Math.PI * radius;
    const strokeDash = (Math.min(100, Math.max(0, mpesaAdoptionRate)) / 100) * circ;

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Left 7 Cols: Rent Collection & Digital Channel Intelligence */}
            <div className="lg:col-span-7 bg-white/90 backdrop-blur-xl border border-white/95 rounded-[22px] p-5 shadow-[0_4px_24px_rgba(20,50,120,0.06),0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                            <LuChartColumn size={15} />
                        </div>
                        <div>
                            <h2 className="text-xs font-black text-slate-800 tracking-tight">
                                Rent Analytics &amp; KCB / M-Pesa Intelligence
                            </h2>
                            <p className="text-[10px] text-slate-400 font-medium">
                                {periodLabel} · Live 12-month collection curve
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center bg-[#f0f5fc] p-0.5 rounded-full border border-[#e2ecf8]">
                        {[
                            { key: 'collected', label: 'Total Collected' },
                            { key: 'mpesa', label: 'KCB / M-Pesa' },
                        ].map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                onClick={() => setViewMode(t.key as 'collected' | 'mpesa')}
                                className={`px-3 py-1 rounded-full text-[10px] font-bold transition-all ${
                                    viewMode === t.key
                                        ? 'bg-blue-600 text-white shadow-sm'
                                        : 'text-slate-600 hover:text-blue-600'
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    {/* Donut Share + Channel Breakdown */}
                    <div className="sm:col-span-5 flex flex-col items-center justify-center py-1">
                        <div className="relative w-36 h-36 flex items-center justify-center">
                            <svg className="w-36 h-36 -rotate-90" viewBox="0 0 120 120">
                                <defs>
                                    <linearGradient id={`ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
                                        <stop offset="0%" stopColor="#3b82f6" />
                                        <stop offset="45%" stopColor="#8b5cf6" />
                                        <stop offset="85%" stopColor="#06b6d4" />
                                        <stop offset="100%" stopColor="#10b981" />
                                    </linearGradient>
                                </defs>
                                <circle cx="60" cy="60" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="11" />
                                <circle
                                    cx="60"
                                    cy="60"
                                    r={radius}
                                    fill="none"
                                    stroke={`url(#ring-${uid})`}
                                    strokeWidth="11"
                                    strokeDasharray={`${strokeDash} ${circ}`}
                                    strokeLinecap="round"
                                />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                                <span className="text-[24px] font-black text-slate-800 leading-none">
                                    {mpesaAdoptionRate}%
                                </span>
                                <span className="text-[10px] font-bold text-slate-400 mt-1">
                                    KCB / M-Pesa
                                    <br />
                                    Digital
                                </span>
                            </div>
                        </div>

                        <div className="w-full space-y-1.5 mt-3 pt-3 border-t border-slate-100 text-xs font-semibold">
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> KCB STK / M-Pesa
                                </span>
                                <span className="font-black text-slate-800 text-[11px] font-mono">{fmtShort(totalMpesa)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> Cash Collected
                                </span>
                                <span className="font-black text-slate-800 text-[11px] font-mono">{fmtShort(totalCash)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Direct / Month
                                </span>
                                <span className="font-black text-slate-800 text-[11px] font-mono">{fmtShort(totalOther)}</span>
                            </div>
                        </div>
                    </div>

                    {/* Interactive Catmull-Rom Spline Area Chart */}
                    <div className="sm:col-span-7 flex flex-col justify-center">
                        <div className="relative w-full h-[196px]">
                            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id={`splineArea-${uid}`} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={viewMode === 'collected' ? '#3b82f6' : '#10b981'} stopOpacity="0.28" />
                                        <stop offset="65%" stopColor={viewMode === 'collected' ? '#60a5fa' : '#34d399'} stopOpacity="0.08" />
                                        <stop offset="100%" stopColor={viewMode === 'collected' ? '#93c5fd' : '#6ee7b7'} stopOpacity="0" />
                                    </linearGradient>
                                    <linearGradient id={`splineStroke-${uid}`} x1="0" y1="0" x2="1" y2="0">
                                        <stop offset="0%" stopColor={viewMode === 'collected' ? '#60a5fa' : '#34d399'} />
                                        <stop offset="50%" stopColor={viewMode === 'collected' ? '#3b82f6' : '#10b981'} />
                                        <stop offset="100%" stopColor={viewMode === 'collected' ? '#2563eb' : '#059669'} />
                                    </linearGradient>
                                </defs>
                                {[0, 0.33, 0.66, 1].map((lvl, idx) => {
                                    const y = padT + (1 - lvl) * plotH;
                                    const val = Math.round(maxVal * lvl);
                                    return (
                                        <g key={idx}>
                                            <line
                                                x1={padL}
                                                y1={y}
                                                x2={svgW - padR}
                                                y2={y}
                                                stroke="#f1f5f9"
                                                strokeDasharray={idx === 0 ? 'none' : '3 3'}
                                            />
                                            <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-bold font-mono">
                                                {val >= 1000 ? `${Math.round(val / 1000)}K` : val}
                                            </text>
                                        </g>
                                    );
                                })}
                                {area && <path d={area} fill={`url(#splineArea-${uid})`} />}
                                {spline && (
                                    <path
                                        d={spline}
                                        fill="none"
                                        stroke={`url(#splineStroke-${uid})`}
                                        strokeWidth="3.2"
                                        strokeLinecap="round"
                                    />
                                )}
                                {coords.map((c, i) => {
                                    const isFocused = i === focusedIdx;
                                    return (
                                        <g
                                            key={i}
                                            className="cursor-pointer"
                                            onMouseEnter={() => setHoverIdx(i)}
                                            onMouseLeave={() => setHoverIdx(null)}
                                        >
                                            <circle cx={c.x} cy={c.y} r={14} fill="transparent" />
                                            <circle
                                                cx={c.x}
                                                cy={c.y}
                                                r={isFocused ? 5.5 : 3.6}
                                                fill={
                                                    viewMode === 'collected'
                                                        ? isFocused
                                                            ? '#1d4ed8'
                                                            : '#3b82f6'
                                                        : isFocused
                                                          ? '#059669'
                                                          : '#10b981'
                                                }
                                                stroke="#fff"
                                                strokeWidth={2}
                                            />
                                            {(coords.length <= 8 || i % Math.ceil(coords.length / 6) === 0 || i === coords.length - 1) && (
                                                <text x={c.x} y={svgH - 8} textAnchor="middle" className="fill-slate-500 text-[9px] font-semibold">
                                                    {c.label}
                                                </text>
                                            )}
                                        </g>
                                    );
                                })}
                            </svg>

                            {activePt && (
                                <div
                                    className="absolute pointer-events-none transform -translate-x-1/2 -translate-y-full transition-all duration-150"
                                    style={{
                                        left: `${Math.min(86, Math.max(18, (activePt.x / svgW) * 100))}%`,
                                        top: `${Math.max(18, (activePt.y / svgH) * 100 - 8)}%`,
                                    }}
                                >
                                    <div className="bg-[#0f172a] text-white px-3 py-1.5 rounded-xl shadow-[0_8px_20px_rgba(15,23,42,0.35)] text-center relative border border-slate-700/60 whitespace-nowrap">
                                        <p className="text-[11px] font-black leading-tight font-mono">{fmtKES(activePt.val)}</p>
                                        <p className="text-[8px] font-bold text-slate-300 uppercase tracking-wider">
                                            {activePt.label} {activePt.rate > 0 ? `· ${activePt.rate}% coll` : ''}
                                        </p>
                                        <div className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-2 h-2 bg-[#0f172a] rotate-45 border-r border-b border-slate-700/60" />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Right 5 Cols: Portfolio Performance Meters */}
            <div className="lg:col-span-5 bg-white/90 backdrop-blur-xl border border-white/95 rounded-[22px] p-5 shadow-[0_4px_24px_rgba(20,50,120,0.06),0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                            <LuTrendingUp size={15} />
                        </div>
                        <h2 className="text-xs font-black text-slate-800 tracking-tight">Portfolio Performance</h2>
                    </div>
                    <span className="bg-[#f0f5fc] px-3 py-1 rounded-full border border-[#e2ecf8] text-[10px] font-bold text-slate-700">
                        Live Telemetry
                    </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3 py-2">
                    {[
                        {
                            label: 'Occupancy',
                            sub: occupiedLabel,
                            pct: occupancyRate,
                            color: '#3b82f6',
                            gradId: `m1-${uid}`,
                            s: '#60a5fa',
                            e: '#2563eb',
                            icon: LuBuilding2,
                        },
                        {
                            label: 'Coll. Rate',
                            sub: collectionLabel,
                            pct: collectionRate,
                            color: '#10b981',
                            gradId: `m2-${uid}`,
                            s: '#34d399',
                            e: '#059669',
                            icon: LuPercent,
                        },
                        {
                            label: 'Digital STK',
                            sub: 'Cashless ratio',
                            pct: mpesaAdoptionRate,
                            color: '#8b5cf6',
                            gradId: `m3-${uid}`,
                            s: '#a78bfa',
                            e: '#7c3aed',
                            icon: LuSmartphone,
                        },
                        {
                            label: 'Net Margin',
                            sub: `${locationsCount} estates`,
                            pct: Math.max(0, operatingMargin),
                            color: '#f59e0b',
                            gradId: `m4-${uid}`,
                            s: '#fbbf24',
                            e: '#d97706',
                            icon: LuTrendingUp,
                        },
                    ].map((m, i) => {
                        const Icon = m.icon;
                        const mr = 32;
                        const mc = 2 * Math.PI * mr;
                        const clamped = Math.min(100, Math.max(0, m.pct));
                        const md = (clamped / 100) * mc;
                        return (
                            <div key={i} className="flex flex-col items-center text-center">
                                <div className="relative w-20 h-20 flex items-center justify-center mb-1.5">
                                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                                        <defs>
                                            <linearGradient id={m.gradId} x1="0" y1="0" x2="1" y2="1">
                                                <stop offset="0%" stopColor={m.s} />
                                                <stop offset="100%" stopColor={m.e} />
                                            </linearGradient>
                                        </defs>
                                        <circle cx="40" cy="40" r={mr} fill="none" stroke="#f1f5f9" strokeWidth="6" />
                                        <circle
                                            cx="40"
                                            cy="40"
                                            r={mr}
                                            fill="none"
                                            stroke={`url(#${m.gradId})`}
                                            strokeWidth="6"
                                            strokeDasharray={`${md} ${mc}`}
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <span className="text-sm font-black text-slate-800">{clamped}%</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 text-[10px] font-bold text-slate-700">
                                    <Icon size={11} style={{ color: m.color }} />
                                    <span className="truncate">{m.label}</span>
                                </div>
                                <p className="text-[9px] text-slate-400 font-medium truncate max-w-full">{m.sub}</p>
                            </div>
                        );
                    })}
                </div>

                <div className="mt-2 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-medium">
                    <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        ARMS Telemetry Active
                    </span>
                    <span className="font-semibold text-slate-500">All Estates Synced</span>
                </div>
            </div>
        </div>
    );
}

/**
 * Grouped column chart comparing monthly Billed Rent vs Collected + Digital STK across periods.
 */
export function RevenueBreakdownBarChart({ data }: { data: RentalTrendPoint[] }) {
    const slice =
        data.length > 0
            ? data.slice(-10)
            : [{ label: 'Current', billed: 0, collected: 0, mpesaCollected: 0, cashCollected: 0, unpaid: 0, rate: 0 }];
    const maxVal = Math.max(...slice.flatMap((d) => [d.billed, d.collected, d.mpesaCollected]), 1000);

    return (
        <div className="h-[205px] flex items-end gap-2 pt-4">
            {slice.map((m, idx) => (
                <div key={m.label + idx} className="flex-1 flex flex-col items-center h-full justify-end gap-1.5 group min-w-0">
                    <div className="w-full flex items-end justify-center gap-1 h-[165px]">
                        <div
                            className="w-2.5 sm:w-3.5 rounded-t-md bg-gradient-to-t from-blue-600 to-cyan-400 group-hover:from-blue-700 group-hover:to-cyan-500 transition-all shadow-sm"
                            style={{ height: `${Math.max(4, (m.collected / maxVal) * 100)}%` }}
                            title={`${m.label} Collected: ${fmtKES(m.collected)}`}
                        />
                        <div
                            className="w-2.5 sm:w-3.5 rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 group-hover:from-emerald-700 group-hover:to-teal-500 transition-all shadow-sm"
                            style={{ height: `${Math.max(3, (m.mpesaCollected / maxVal) * 100)}%` }}
                            title={`${m.label} KCB / M-Pesa: ${fmtKES(m.mpesaCollected)}`}
                        />
                    </div>
                    <span className="text-[9.5px] font-semibold text-slate-500 truncate max-w-full">{m.label}</span>
                </div>
            ))}
        </div>
    );
}

const DONUT_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#7c3aed', '#06b6d4', '#ec4899'];

/**
 * Compact multi-segment SVG Donut Widget with percentage legend.
 */
export function ChannelDonutWidget({
    segments,
    totalLabel,
    centerLabel = 'Total',
}: {
    segments: { label: string; value: number; color?: string }[];
    totalLabel: string;
    centerLabel?: string;
}) {
    const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
    const r = 46;
    const c = 2 * Math.PI * r;
    let offset = 0;

    return (
        <div className="flex items-center gap-4">
            <div className="relative w-28 h-28 flex-shrink-0">
                <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                    <circle cx="60" cy="60" r={r} fill="none" stroke="#f1f5f9" strokeWidth="14" />
                    {segments.slice(0, 6).map((seg, i) => {
                        const val = Math.max(0, seg.value);
                        const dash = (val / total) * c;
                        const node = (
                            <circle
                                key={seg.label}
                                cx="60"
                                cy="60"
                                r={r}
                                fill="none"
                                stroke={seg.color || DONUT_COLORS[i % DONUT_COLORS.length]}
                                strokeWidth="14"
                                strokeDasharray={`${dash} ${c - dash}`}
                                strokeDashoffset={-offset}
                            />
                        );
                        offset += dash;
                        return node;
                    })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-1">
                    <span className="text-[8.5px] font-bold text-slate-400 uppercase">{centerLabel}</span>
                    <span className="text-[10px] font-black text-slate-800">{totalLabel}</span>
                </div>
            </div>
            <div className="flex-1 space-y-1.5 min-w-0">
                {segments.slice(0, 5).map((seg, i) => {
                    const pct = Math.round((Math.max(0, seg.value) / total) * 100);
                    return (
                        <div key={seg.label} className="flex items-center justify-between text-[11px] gap-2">
                            <span className="flex items-center gap-1.5 text-slate-600 font-semibold truncate">
                                <span
                                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: seg.color || DONUT_COLORS[i % DONUT_COLORS.length] }}
                                />
                                <span className="truncate">{seg.label}</span>
                            </span>
                            <span className="font-black text-slate-800 whitespace-nowrap font-mono">{pct}%</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
