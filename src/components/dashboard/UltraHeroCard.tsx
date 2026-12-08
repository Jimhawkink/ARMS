'use client';

import React, { useId, useMemo } from 'react';
import Link from 'next/link';

export type OrbVariant = 'blue' | 'purple' | 'emerald' | 'amber' | 'cyan' | 'rose';

const VARIANTS: Record<
    OrbVariant,
    {
        cardBg: string;
        cardBorder: string;
        hoverShadow: string;
        orbBg: string;
        orbShadow: string;
        waveStart: string;
        waveEnd: string;
        pillCls: string;
    }
> = {
    blue: {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #f0f7ff 100%)',
        cardBorder: 'border-white/95',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(37,99,235,0.16)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #3b82f6 42%, #1d4ed8 82%, #1e40af 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(37,99,235,0.55), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#3b82f6',
        waveEnd: '#2563eb',
        pillCls: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
    },
    purple: {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #faf5ff 100%)',
        cardBorder: 'border-white/95',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(124,58,237,0.16)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #d8b4fe 0%, #a855f7 42%, #7c3aed 82%, #581c87 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(124,58,237,0.55), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#8b5cf6',
        waveEnd: '#7c3aed',
        pillCls: 'bg-[#f3e8ff] text-[#7c3aed] border-[#e9d5ff]',
    },
    emerald: {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #f0fdf4 100%)',
        cardBorder: 'border-white/95',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(16,185,129,0.16)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #86efac 0%, #22c55e 42%, #059669 82%, #064e3b 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(16,185,129,0.55), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#10b981',
        waveEnd: '#059669',
        pillCls: 'bg-[#d1fae5]/85 text-[#059669] border-[#a7f3d0]',
    },
    amber: {
        cardBg: 'linear-gradient(180deg, #fffcf5 0%, #fff9ec 45%, #fef3c7 100%)',
        cardBorder: 'border-amber-200/75',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(245,158,11,0.2)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #fde047 0%, #f59e0b 42%, #d97706 82%, #78350f 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(245,158,11,0.55), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#f59e0b',
        waveEnd: '#d97706',
        pillCls: 'bg-[#fef3c7] text-[#b45309] border-[#fde68a]',
    },
    cyan: {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #ecfeff 100%)',
        cardBorder: 'border-white/95',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(8,145,178,0.16)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #67e8f9 0%, #06b6d4 42%, #0891b2 82%, #164e63 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(8,145,178,0.55), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#06b6d4',
        waveEnd: '#0891b2',
        pillCls: 'bg-[#ecfeff] text-[#0e7490] border-[#a5f3fc]',
    },
    rose: {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #fff1f2 100%)',
        cardBorder: 'border-white/95',
        hoverShadow: 'hover:shadow-[0_12px_36px_rgba(225,29,72,0.16)]',
        orbBg: 'radial-gradient(circle at 32% 28%, #fda4af 0%, #f43f5e 42%, #e11d48 82%, #881337 100%)',
        orbShadow:
            '0 8px 20px -4px rgba(225,29,72,0.52), inset 0 2px 4px rgba(255,255,255,0.7), inset 0 -3px 5px rgba(0,0,0,0.22)',
        waveStart: '#f43f5e',
        waveEnd: '#e11d48',
        pillCls: 'bg-[#ffe4e6] text-[#be123c] border-[#fecdd3]',
    },
};

/**
 * Converts a numeric trend series into smooth SVG quadratic Bezier curve & area paths.
 */
function buildSparklinePaths(rawSeries?: number[]): { line: string; area: string } {
    const w = 200;
    const h = 60;
    const padTop = 10;
    const padBot = 50;

    if (!rawSeries || rawSeries.length === 0) {
        return {
            line: `M0,44 Q60,36 120,40 T${w},28`,
            area: `M0,44 Q60,36 120,40 T${w},28 L${w},${h} L0,${h} Z`,
        };
    }

    const ptsInput = rawSeries.length === 1 ? [0, rawSeries[0]] : rawSeries;
    const minVal = Math.min(...ptsInput);
    const maxVal = Math.max(...ptsInput);
    const span = maxVal - minVal;

    const coords = ptsInput.map((val, idx) => {
        const x = (idx / Math.max(1, ptsInput.length - 1)) * w;
        const norm = span > 0 ? (val - minVal) / span : val > 0 ? 0.65 : 0.12;
        const y = padBot - norm * (padBot - padTop);
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

    if (coords.length === 2) {
        const line = `M${coords[0].x},${coords[0].y} L${coords[1].x},${coords[1].y}`;
        return {
            line,
            area: `${line} L${w},${h} L0,${h} Z`,
        };
    }

    let line = `M${coords[0].x},${coords[0].y}`;
    for (let i = 1; i < coords.length - 1; i++) {
        const midX = Number(((coords[i].x + coords[i + 1].x) / 2).toFixed(1));
        const midY = Number(((coords[i].y + coords[i + 1].y) / 2).toFixed(1));
        line += ` Q${coords[i].x},${coords[i].y} ${midX},${midY}`;
    }
    const last = coords[coords.length - 1];
    line += ` T${last.x},${last.y}`;

    return {
        line,
        area: `${line} L${w},${h} L0,${h} Z`,
    };
}

export interface UltraHeroCardProps {
    variant?: OrbVariant;
    icon: React.ReactNode;
    value: string | number;
    label: string;
    sublabel?: string;
    badge?: string;
    trendSeries?: number[];
    pulse?: boolean;
    href?: string;
    onClick?: () => void;
}

/**
 * 3D glowing-orb executive KPI card with real data-driven sparkline & pearl-aurora surface.
 */
export function UltraHeroCard({
    variant = 'blue',
    icon,
    value,
    label,
    sublabel,
    badge,
    trendSeries,
    pulse = false,
    href,
    onClick,
}: UltraHeroCardProps) {
    const uid = useId().replace(/:/g, '');
    const v = VARIANTS[variant];
    const paths = useMemo(() => buildSparklinePaths(trendSeries), [trendSeries]);

    const content = (
        <div
            className={`group relative border ${v.cardBorder} rounded-[20px] px-3.5 py-3 shadow-[0_4px_22px_rgba(20,50,120,0.06),0_1px_3px_rgba(0,0,0,0.03)] ${v.hoverShadow} hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between gap-2 min-h-[100px]`}
            style={{ background: v.cardBg }}
        >
            {/* Top Row: Glowing Orb + Label + Pill Badge */}
            <div className="flex items-center justify-between gap-2 relative z-10 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0 transition-transform duration-200 group-hover:scale-105 relative"
                        style={{ background: v.orbBg, boxShadow: v.orbShadow }}
                    >
                        {icon}
                        {pulse && (
                            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 ring-2 ring-white" />
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] font-bold text-slate-600 truncate leading-tight">{label}</p>
                </div>

                {badge && (
                    <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${v.pillCls}`}>
                        {badge}
                    </span>
                )}
            </div>

            {/* Bottom Row: Prominent Figure + Sublabel */}
            <div className="relative z-10 min-w-0 pl-0.5">
                <p className="text-[15.5px] sm:text-[17px] font-black text-slate-900 tracking-tight leading-tight font-mono truncate">
                    {value}
                </p>
                {sublabel && (
                    <p className="text-[9.5px] font-semibold text-slate-500 mt-0.5 truncate">{sublabel}</p>
                )}
            </div>

            {/* Data-Driven Trend Sparkline */}
            <svg
                viewBox="0 0 200 60"
                className="absolute right-0 bottom-0 w-[62%] h-11 pointer-events-none opacity-85"
                preserveAspectRatio="none"
            >
                <defs>
                    <linearGradient id={`stroke-${uid}`} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={v.waveStart} stopOpacity="0.15" />
                        <stop offset="100%" stopColor={v.waveEnd} stopOpacity="1" />
                    </linearGradient>
                    <linearGradient id={`area-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={v.waveStart} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={v.waveStart} stopOpacity="0.01" />
                    </linearGradient>
                </defs>
                <path d={paths.area} fill={`url(#area-${uid})`} />
                <path
                    d={paths.line}
                    fill="none"
                    stroke={`url(#stroke-${uid})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                />
            </svg>
        </div>
    );

    if (href) {
        return (
            <Link href={href} className="block">
                {content}
            </Link>
        );
    }
    if (onClick) {
        return (
            <button type="button" onClick={onClick} className="block w-full text-left">
                {content}
            </button>
        );
    }
    return content;
}
