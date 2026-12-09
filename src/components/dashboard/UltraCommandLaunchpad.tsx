'use client';

import React from 'react';
import Link from 'next/link';
import {
    LuArrowRight,
    LuBuilding2,
    LuCalendar,
    LuChartColumn,
    LuCreditCard,
    LuDroplet,
    LuFileText,
    LuHouse,
    LuLandmark,
    LuMessageSquare,
    LuSend,
    LuShieldAlert,
    LuSmartphone,
    LuSparkles,
    LuTrendingUp,
    LuTriangleAlert,
    LuUsers,
    LuWallet,
    LuZap,
} from 'react-icons/lu';
import { fmtKES, fmtShort } from './UltraRentalCharts';

export interface CommandLaunchpadMetrics {
    monthlyCollected: number;
    monthlyBilled: number;
    paidTodayCount: number;
    activeTenants: number;
    tenantsNewToday: number;
    collectionRate: number;
    totalUnits: number;
    vacantUnits: number;
    locationsCount: number;
    kcbTillTotal: number;
    kcbTillCount: number;
    mpesaAdoptionRate: number;
    overdueCount: number;
    totalArrears: number;
    totalPenalties: number;
}

interface LaunchTile {
    label: string;
    href: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    pill: string;
    sub: string;
    barGrad: string;
    orbBg: string;
    orbShadow: string;
    cardTint: string;
    borderTint: string;
    pillCls: string;
}

/**
 * Executive Pearl-Aurora 14-Module Quick Command Launchpad with 3D metallic orb icons
 * and live operational telemetry micro-badges.
 */
export function UltraCommandLaunchpad({ metrics }: { metrics: CommandLaunchpadMetrics }) {
    const tiles: LaunchTile[] = [
        {
            label: 'Payments',
            href: '/dashboard/payments',
            icon: LuWallet,
            pill: fmtShort(metrics.monthlyCollected),
            sub: `${metrics.paidTodayCount} receipts today`,
            barGrad: 'linear-gradient(90deg, #059669, #10b981)',
            orbBg: 'radial-gradient(circle at 30% 28%, #86efac 0%, #10b981 48%, #047857 100%)',
            orbShadow: '0 6px 14px -3px rgba(5,150,105,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%)',
            borderTint: '#bbf7d0',
            pillCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        },
        {
            label: 'Tenants',
            href: '/dashboard/tenants',
            icon: LuUsers,
            pill: `${metrics.activeTenants} Active`,
            sub: metrics.tenantsNewToday > 0 ? `+${metrics.tenantsNewToday} today` : 'Active folios',
            barGrad: 'linear-gradient(90deg, #1d4ed8, #3b82f6)',
            orbBg: 'radial-gradient(circle at 30% 28%, #93c5fd 0%, #3b82f6 48%, #1d4ed8 100%)',
            orbShadow: '0 6px 14px -3px rgba(37,99,235,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #eff6ff 100%)',
            borderTint: '#bfdbfe',
            pillCls: 'bg-blue-50 text-blue-700 border-blue-200',
        },
        {
            label: 'Billing',
            href: '/dashboard/billing',
            icon: LuFileText,
            pill: `${metrics.collectionRate}% Rate`,
            sub: `Billed ${fmtShort(metrics.monthlyBilled)}`,
            barGrad: 'linear-gradient(90deg, #4338ca, #6366f1)',
            orbBg: 'radial-gradient(circle at 30% 28%, #c7d2fe 0%, #6366f1 48%, #4338ca 100%)',
            orbShadow: '0 6px 14px -3px rgba(79,70,229,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #eef2ff 100%)',
            borderTint: '#c7d2fe',
            pillCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        },
        {
            label: 'Units',
            href: '/dashboard/units',
            icon: LuHouse,
            pill: `${metrics.totalUnits} Rooms`,
            sub: `${metrics.vacantUnits} vacant ready`,
            barGrad: 'linear-gradient(90deg, #0284c7, #38bdf8)',
            orbBg: 'radial-gradient(circle at 30% 28%, #bae6fd 0%, #0ea5e9 48%, #0284c7 100%)',
            orbShadow: '0 6px 14px -3px rgba(2,132,199,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #f0f9ff 100%)',
            borderTint: '#bae6fd',
            pillCls: 'bg-sky-50 text-sky-700 border-sky-200',
        },
        {
            label: 'Estates',
            href: '/dashboard/locations',
            icon: LuBuilding2,
            pill: `${metrics.locationsCount} Sites`,
            sub: 'Properties matrix',
            barGrad: 'linear-gradient(90deg, #0f766e, #14b8a6)',
            orbBg: 'radial-gradient(circle at 30% 28%, #99f6e4 0%, #14b8a6 48%, #0f766e 100%)',
            orbShadow: '0 6px 14px -3px rgba(15,118,110,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #f0fdfa 100%)',
            borderTint: '#99f6e4',
            pillCls: 'bg-teal-50 text-teal-700 border-teal-200',
        },
        {
            label: 'KCB Tills',
            href: '/dashboard/kcb-transactions',
            icon: LuCreditCard,
            pill: `${metrics.kcbTillCount} Tills`,
            sub: fmtShort(metrics.kcbTillTotal),
            barGrad: 'linear-gradient(90deg, #0891b2, #06b6d4)',
            orbBg: 'radial-gradient(circle at 30% 28%, #a5f3fc 0%, #06b6d4 48%, #0891b2 100%)',
            orbShadow: '0 6px 14px -3px rgba(8,145,178,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #ecfeff 100%)',
            borderTint: '#a5f3fc',
            pillCls: 'bg-cyan-50 text-cyan-800 border-cyan-200',
        },
        {
            label: 'M-Pesa Txns',
            href: '/dashboard/mpesa-transactions',
            icon: LuSmartphone,
            pill: `${metrics.mpesaAdoptionRate}% Dig.`,
            sub: 'C2B Paybill stream',
            barGrad: 'linear-gradient(90deg, #16a34a, #22c55e)',
            orbBg: 'radial-gradient(circle at 30% 28%, #bbf7d0 0%, #22c55e 48%, #15803d 100%)',
            orbShadow: '0 6px 14px -3px rgba(22,163,74,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%)',
            borderTint: '#86efac',
            pillCls: 'bg-green-50 text-green-700 border-green-200',
        },
        {
            label: 'Unpaid Rent',
            href: '/dashboard/unpaid',
            icon: LuTriangleAlert,
            pill: `${metrics.overdueCount} Due`,
            sub: fmtShort(metrics.totalArrears),
            barGrad: 'linear-gradient(90deg, #e11d48, #f43f5e)',
            orbBg: 'radial-gradient(circle at 30% 28%, #fecdd3 0%, #f43f5e 48%, #be123c 100%)',
            orbShadow: '0 6px 14px -3px rgba(225,29,72,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #fff1f2 100%)',
            borderTint: '#fecdd3',
            pillCls: 'bg-rose-50 text-rose-700 border-rose-200',
        },
        {
            label: 'Penalties',
            href: '/dashboard/penalties',
            icon: LuZap,
            pill: '10% Fee',
            sub: fmtShort(metrics.totalPenalties),
            barGrad: 'linear-gradient(90deg, #d97706, #f59e0b)',
            orbBg: 'radial-gradient(circle at 30% 28%, #fef08a 0%, #f59e0b 48%, #b45309 100%)',
            orbShadow: '0 6px 14px -3px rgba(217,119,6,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #fffbeb 100%)',
            borderTint: '#fde68a',
            pillCls: 'bg-amber-50 text-amber-800 border-amber-200',
        },
        {
            label: 'Prepayments',
            href: '/dashboard/prepayments',
            icon: LuCalendar,
            pill: 'Future+',
            sub: 'Advance horizon',
            barGrad: 'linear-gradient(90deg, #6d28d9, #8b5cf6)',
            orbBg: 'radial-gradient(circle at 30% 28%, #e9d5ff 0%, #8b5cf6 48%, #6d28d9 100%)',
            orbShadow: '0 6px 14px -3px rgba(109,40,217,0.48), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #faf5ff 100%)',
            borderTint: '#ddd6fe',
            pillCls: 'bg-purple-50 text-purple-700 border-purple-200',
        },
        {
            label: 'Utilities',
            href: '/dashboard/utilities',
            icon: LuDroplet,
            pill: 'Meters',
            sub: 'Water & Electricity',
            barGrad: 'linear-gradient(90deg, #0369a1, #38bdf8)',
            orbBg: 'radial-gradient(circle at 30% 28%, #bae6fd 0%, #0284c7 48%, #0369a1 100%)',
            orbShadow: '0 6px 14px -3px rgba(3,105,161,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #eff6ff 100%)',
            borderTint: '#93c5fd',
            pillCls: 'bg-blue-50 text-blue-700 border-blue-200',
        },
        {
            label: 'Tenant Chat',
            href: '/dashboard/chats',
            icon: LuMessageSquare,
            pill: 'Live Desk',
            sub: 'Support & alerts',
            barGrad: 'linear-gradient(90deg, #4f46e5, #818cf8)',
            orbBg: 'radial-gradient(circle at 30% 28%, #c7d2fe 0%, #4f46e5 48%, #3730a3 100%)',
            orbShadow: '0 6px 14px -3px rgba(79,70,229,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #eef2ff 100%)',
            borderTint: '#c7d2fe',
            pillCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        },
        {
            label: 'SMS Hub',
            href: '/dashboard/sms',
            icon: LuSend,
            pill: 'Broadcast',
            sub: 'Rent reminders',
            barGrad: 'linear-gradient(90deg, #ea580c, #fb923c)',
            orbBg: 'radial-gradient(circle at 30% 28%, #fed7aa 0%, #f97316 48%, #c2410c 100%)',
            orbShadow: '0 6px 14px -3px rgba(234,88,12,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #fff7ed 100%)',
            borderTint: '#fed7aa',
            pillCls: 'bg-orange-50 text-orange-700 border-orange-200',
        },
        {
            label: 'Analytics',
            href: '/dashboard/analytics',
            icon: LuChartColumn,
            pill: '12-Mo BI',
            sub: 'Forecast & risk',
            barGrad: 'linear-gradient(90deg, #2563eb, #60a5fa)',
            orbBg: 'radial-gradient(circle at 30% 28%, #bfdbfe 0%, #2563eb 48%, #1e40af 100%)',
            orbShadow: '0 6px 14px -3px rgba(37,99,235,0.45), inset 0 1.5px 3px rgba(255,255,255,0.65)',
            cardTint: 'linear-gradient(180deg, #ffffff 0%, #f0f7ff 100%)',
            borderTint: '#93c5fd',
            pillCls: 'bg-blue-50 text-blue-700 border-blue-200',
        },
    ];

    return (
        <div className="bg-white/95 backdrop-blur-xl border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] rounded-[24px] p-4 sm:p-5">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3.5">
                <div className="flex items-center gap-2.5">
                    <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
                        style={{
                            background: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #2563eb 50%, #059669 100%)',
                            boxShadow: '0 6px 14px -3px rgba(37,99,235,0.45), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                        }}
                    >
                        <LuSparkles size={15} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight">
                                Quick Command Launchpad (14 Modules)
                            </h2>
                            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[9.5px] font-black text-blue-700">
                                LIVE TELEMETRY
                            </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-medium">
                            Instant executive routing with real-time operational figures across all ARMS modules
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <Link
                        href="/dashboard/kcb-transactions"
                        className="text-[11px] font-black text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                    >
                        <span>KCB Live</span> <LuArrowRight size={12} />
                    </Link>
                    <Link
                        href="/dashboard/reports"
                        className="text-[11px] font-black text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80"
                    >
                        <span>Financial Reports</span> <LuArrowRight size={12} />
                    </Link>
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                {tiles.map((t) => {
                    const Icon = t.icon;
                    return (
                        <Link
                            key={t.href}
                            href={t.href}
                            className="group relative overflow-hidden flex flex-col justify-between p-2.5 rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,40,90,0.12)]"
                            style={{
                                background: t.cardTint,
                                border: `1.5px solid ${t.borderTint}`,
                                boxShadow: '0 2px 10px rgba(15,40,90,0.04), inset 0 1px 0 rgba(255,255,255,0.95)',
                            }}
                        >
                            {/* Top Hairline Aurora Accent */}
                            <div className="h-[2.5px] w-full rounded-full mb-2" style={{ background: t.barGrad }} />

                            {/* Top Row: Compact 3D Metallic Orb + Live Micro Pill */}
                            <div className="flex items-center justify-between gap-1 mb-1.5">
                                <div
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition-transform"
                                    style={{ background: t.orbBg, boxShadow: t.orbShadow }}
                                >
                                    <Icon size={13} />
                                </div>
                                <span
                                    className={`px-1.5 py-[1px] rounded-full text-[8.5px] font-black border truncate max-w-[70px] ${t.pillCls}`}
                                >
                                    {t.pill}
                                </span>
                            </div>

                            {/* Title & Telemetry Subline */}
                            <div className="min-w-0">
                                <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-black text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                                        {t.label}
                                    </span>
                                    <LuArrowRight
                                        size={10}
                                        className="text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0"
                                    />
                                </div>
                                <p className="text-[9.5px] font-semibold text-slate-400 truncate mt-0.5">{t.sub}</p>
                            </div>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}

/**
 * Predictive Cashflow & Risk Intelligence Strip powered by live billing, pace, and vacancy stats.
 */
export function ExecutiveIntelligenceStrip({
    monthlyCollected,
    monthlyBilled,
    currentDay,
    daysInMonth,
    criticalTenantsCount,
    criticalDebtSum,
    vacantUnitsCount,
    vacancyOpportunityLoss,
    operatingMargin,
    mpesaAdoptionRate,
}: {
    monthlyCollected: number;
    monthlyBilled: number;
    currentDay: number;
    daysInMonth: number;
    criticalTenantsCount: number;
    criticalDebtSum: number;
    vacantUnitsCount: number;
    vacancyOpportunityLoss: number;
    operatingMargin: number;
    mpesaAdoptionRate: number;
}) {
    const projectedEndMonth = Math.round((monthlyCollected / Math.max(1, currentDay)) * daysInMonth);
    const projectedPct =
        monthlyBilled > 0 ? Math.min(130, Math.round((projectedEndMonth / monthlyBilled) * 100)) : 100;
    const aheadOfTarget = projectedEndMonth >= monthlyBilled;

    const intelCards = [
        {
            href: '/dashboard/reports',
            title: 'EOM Forecast',
            icon: LuTrendingUp,
            pill: aheadOfTarget ? 'Ahead of Pace' : `${projectedPct}% Target`,
            value: fmtKES(projectedEndMonth),
            valueCls: 'text-slate-900',
            sub: `Projected vs ${fmtShort(monthlyBilled)} billed`,
            cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #eff6ff 100%)',
            border: '#bfdbfe',
            topBar: 'linear-gradient(90deg, #2563eb, #06b6d4)',
            orbBg: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #3b82f6 48%, #1d4ed8 100%)',
            orbShadow: '0 6px 14px -3px rgba(37,99,235,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
            pillCls: aheadOfTarget
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200',
            waveStroke: '#3b82f6',
        },
        {
            href: '/dashboard/unpaid',
            title: 'Delinquency Alert',
            icon: LuShieldAlert,
            pill: `${criticalTenantsCount} High Risk`,
            value: fmtKES(criticalDebtSum),
            valueCls: 'text-rose-700',
            sub: 'Tenants 2+ months overdue',
            cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #fff1f2 100%)',
            border: '#fecdd3',
            topBar: 'linear-gradient(90deg, #e11d48, #f97316)',
            orbBg: 'radial-gradient(circle at 32% 28%, #fda4af 0%, #f43f5e 48%, #e11d48 100%)',
            orbShadow: '0 6px 14px -3px rgba(225,29,72,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
            pillCls: 'bg-rose-50 text-rose-700 border-rose-200',
            waveStroke: '#f43f5e',
        },
        {
            href: '/dashboard/units',
            title: 'Vacancy Upside',
            icon: LuHouse,
            pill: `${vacantUnitsCount} Vacant`,
            value: `${fmtKES(vacancyOpportunityLoss)}/mo`,
            valueCls: 'text-amber-800',
            sub: 'Untapped monthly rent potential',
            cardBg: 'linear-gradient(180deg, #fffcf5 0%, #fff9ec 50%, #fef3c7 100%)',
            border: '#fde68a',
            topBar: 'linear-gradient(90deg, #f59e0b, #ea580c)',
            orbBg: 'radial-gradient(circle at 32% 28%, #fde047 0%, #f59e0b 48%, #d97706 100%)',
            orbShadow: '0 6px 14px -3px rgba(245,158,11,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
            pillCls: 'bg-amber-100/80 text-amber-800 border-amber-200',
            waveStroke: '#f59e0b',
        },
        {
            href: '/dashboard/analytics',
            title: 'Treasury Efficiency',
            icon: LuLandmark,
            pill: `${mpesaAdoptionRate}% Digital`,
            value: `${operatingMargin}% Margin`,
            valueCls: 'text-emerald-700',
            sub: 'Net yield after expenses',
            cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 55%, #ecfdf5 100%)',
            border: '#a7f3d0',
            topBar: 'linear-gradient(90deg, #059669, #10b981)',
            orbBg: 'radial-gradient(circle at 32% 28%, #86efac 0%, #10b981 48%, #047857 100%)',
            orbShadow: '0 6px 14px -3px rgba(16,185,129,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
            pillCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            waveStroke: '#10b981',
        },
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {intelCards.map((c) => {
                const Icon = c.icon;
                return (
                    <Link
                        key={c.href}
                        href={c.href}
                        className="group relative overflow-hidden rounded-[18px] p-3 hover:-translate-y-0.5 transition-all"
                        style={{
                            background: c.cardBg,
                            border: `1.5px solid ${c.border}`,
                            boxShadow: '0 6px 20px rgba(15,40,90,0.06), inset 0 1px 0 rgba(255,255,255,0.95)',
                        }}
                    >
                        <div className="absolute top-0 inset-x-0 h-[3px]" style={{ background: c.topBar }} />
                        <svg
                            viewBox="0 0 160 32"
                            preserveAspectRatio="none"
                            className="absolute bottom-0 right-0 w-32 h-6 opacity-20 pointer-events-none"
                        >
                            <path d="M0,26 Q55,20 100,10 T160,4 L160,32 L0,32 Z" fill={c.waveStroke} />
                        </svg>
                        <div className="relative z-10 flex items-center justify-between gap-2 mb-1.5 pt-0.5">
                            <div className="flex items-center gap-2 min-w-0">
                                <span
                                    className="w-7 h-7 rounded-xl flex items-center justify-center text-white shrink-0"
                                    style={{ background: c.orbBg, boxShadow: c.orbShadow }}
                                >
                                    <Icon size={13} />
                                </span>
                                <span className="text-[10.5px] font-black text-slate-700 truncate">{c.title}</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border shrink-0 ${c.pillCls}`}>
                                {c.pill}
                            </span>
                        </div>
                        <p className={`relative z-10 text-base sm:text-[17px] font-black font-mono leading-tight ${c.valueCls}`}>
                            {c.value}
                        </p>
                        <p className="relative z-10 text-[10px] text-slate-500 font-medium mt-0.5 truncate">
                            {c.sub}
                        </p>
                    </Link>
                );
            })}
        </div>
    );
}
