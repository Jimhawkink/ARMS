'use client';

import React from 'react';
import Link from 'next/link';
import {
    LuArrowRight,
    LuBuilding2,
    LuCalendar,
    LuChartBar,
    LuChartColumn,
    LuClipboardCheck,
    LuCreditCard,
    LuDroplet,
    LuFileText,
    LuHouse,
    LuKey,
    LuMessageSquare,
    LuShield,
    LuShieldAlert,
    LuSmartphone,
    LuUsers,
    LuWallet,
    LuZap,
} from 'react-icons/lu';
import { fmtKES, fmtShort } from './UltraRentalCharts';

export interface ArmsModuleMatrixData {
    totalUnits: number;
    activeTenants: number;
    vacantUnits: number;
    occupancyRate: number;
    monthlyBilled: number;
    monthlyCollected: number;
    collectionRate: number;
    totalArrears: number;
    overdueTenantsCount: number;
    totalPenalties: number;
    paidTodayAmount: number;
    paidTodayCount: number;
    mpesaAdoptionRate: number;
    totalMpesa: number;
    totalCash: number;
    locationsCount: number;
    netMonthCollected: number;
    netMonthExpenses: number;
    netMonthProfit: number;
    operatingMargin: number;
    kcbTillTotal: number;
    kcbTillCount: number;
    kcbTxnCount: number;
    clearedArrearsCount: number;
}

type HealthTone = 'emerald' | 'blue' | 'amber' | 'rose' | 'purple' | 'cyan';

interface ModuleTile {
    id: string;
    title: string;
    category: string;
    primaryValue: string;
    primarySub: string;
    secondaryLabel: string;
    secondaryValue: string;
    healthBadge: string;
    healthTone: HealthTone;
    progressPct: number;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    gradient: string;
    mainHref: string;
    mainLabel: string;
    reportHref: string;
    reportLabel: string;
}

const TONE_CLASSES: Record<HealthTone, { pill: string; bar: string; border: string; iconBg: string }> = {
    emerald: {
        pill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        bar: 'from-emerald-500 to-teal-500',
        border: 'border-emerald-200/75 hover:border-emerald-400',
        iconBg: 'from-emerald-500 to-teal-600',
    },
    blue: {
        pill: 'bg-blue-100 text-blue-800 border-blue-200',
        bar: 'from-blue-500 to-indigo-500',
        border: 'border-blue-200/75 hover:border-blue-400',
        iconBg: 'from-blue-600 to-indigo-600',
    },
    amber: {
        pill: 'bg-amber-100 text-amber-800 border-amber-200',
        bar: 'from-amber-500 to-orange-500',
        border: 'border-amber-200/75 hover:border-amber-400',
        iconBg: 'from-amber-500 to-orange-600',
    },
    rose: {
        pill: 'bg-rose-100 text-rose-800 border-rose-200',
        bar: 'from-rose-500 to-pink-500',
        border: 'border-rose-200/75 hover:border-rose-400',
        iconBg: 'from-rose-500 to-pink-600',
    },
    purple: {
        pill: 'bg-purple-100 text-purple-800 border-purple-200',
        bar: 'from-purple-500 to-violet-500',
        border: 'border-purple-200/75 hover:border-purple-400',
        iconBg: 'from-purple-600 to-indigo-600',
    },
    cyan: {
        pill: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        bar: 'from-cyan-500 to-sky-500',
        border: 'border-cyan-200/75 hover:border-cyan-400',
        iconBg: 'from-cyan-500 to-blue-600',
    },
};

/**
 * 12-module side-by-side command matrix linking directly to every ARMS domain workflow.
 */
export function UltraModuleMatrix({ data }: { data: ArmsModuleMatrixData }) {
    const tiles: ModuleTile[] = [
        {
            id: 'payments',
            title: 'Rent Payments & Receipts',
            category: 'Collections Desk',
            primaryValue: fmtKES(data.monthlyCollected),
            primarySub: `Today: ${fmtShort(data.paidTodayAmount)} (${data.paidTodayCount} txns)`,
            secondaryLabel: '12-Mo Cash / Digital',
            secondaryValue: `${fmtShort(data.totalCash)} / ${fmtShort(data.totalMpesa)}`,
            healthBadge: `${data.collectionRate}% Collected`,
            healthTone: data.collectionRate >= 80 ? 'emerald' : 'amber',
            progressPct: Math.max(8, data.collectionRate),
            icon: LuWallet,
            gradient: 'from-white via-emerald-50/50 to-teal-50/40',
            mainHref: '/dashboard/payments',
            mainLabel: 'Log Payment',
            reportHref: '/dashboard/prepayments',
            reportLabel: 'Prepayments',
        },
        {
            id: 'kcb_tills',
            title: 'KCB Buni Tills & STK',
            category: 'Automated Gateway',
            primaryValue: fmtKES(data.kcbTillTotal),
            primarySub: `${data.kcbTillCount} configured till${data.kcbTillCount !== 1 ? 's' : ''} · ${data.kcbTxnCount} settled`,
            secondaryLabel: 'Digital Adoption Rate',
            secondaryValue: `${data.mpesaAdoptionRate}% Cashless`,
            healthBadge: 'STK LIVE',
            healthTone: 'cyan',
            progressPct: Math.max(12, data.mpesaAdoptionRate),
            icon: LuCreditCard,
            gradient: 'from-white via-cyan-50/45 to-sky-50/40',
            mainHref: '/dashboard/kcb-transactions',
            mainLabel: 'KCB Ledger',
            reportHref: '/dashboard/mpesa-transactions',
            reportLabel: 'M-Pesa Txns',
        },
        {
            id: 'tenants',
            title: 'Tenants & Lease Directory',
            category: 'Occupant Master',
            primaryValue: `${data.activeTenants} Active`,
            primarySub: `Across ${data.locationsCount} estates · ${data.totalUnits} total rooms`,
            secondaryLabel: 'Available Units',
            secondaryValue: `${data.vacantUnits} Vacant`,
            healthBadge: `${data.occupancyRate}% Occupied`,
            healthTone: 'blue',
            progressPct: Math.max(10, data.occupancyRate),
            icon: LuUsers,
            gradient: 'from-white via-blue-50/50 to-indigo-50/40',
            mainHref: '/dashboard/tenants',
            mainLabel: 'Tenants',
            reportHref: '/dashboard/agreements',
            reportLabel: 'Agreements',
        },
        {
            id: 'billing',
            title: 'Monthly Billing Ledger',
            category: 'Rent Invoicing',
            primaryValue: fmtKES(data.monthlyBilled),
            primarySub: `FIFO arrears recovery: ${data.clearedArrearsCount} settlements`,
            secondaryLabel: 'Collected vs Billed',
            secondaryValue: `${fmtShort(data.monthlyCollected)} / ${fmtShort(data.monthlyBilled)}`,
            healthBadge: `${data.collectionRate}% Rate`,
            healthTone: 'purple',
            progressPct: Math.max(10, data.collectionRate),
            icon: LuCalendar,
            gradient: 'from-white via-purple-50/45 to-violet-50/35',
            mainHref: '/dashboard/billing',
            mainLabel: 'Billing Grid',
            reportHref: '/dashboard/reports',
            reportLabel: 'Statements',
        },
        {
            id: 'unpaid',
            title: 'Unpaid Rent & Arrears',
            category: 'Credit Recovery',
            primaryValue: fmtKES(data.totalArrears),
            primarySub: `${data.overdueTenantsCount} tenants with open balance`,
            secondaryLabel: 'Penalty Exposure',
            secondaryValue: fmtKES(data.totalPenalties),
            healthBadge: data.overdueTenantsCount > 0 ? `${data.overdueTenantsCount} Due` : 'All Clear',
            healthTone: data.overdueTenantsCount > 0 ? 'rose' : 'emerald',
            progressPct: data.totalArrears > 0 ? Math.min(100, Math.max(15, data.overdueTenantsCount)) : 100,
            icon: LuShieldAlert,
            gradient: 'from-white via-rose-50/50 to-pink-50/35',
            mainHref: '/dashboard/unpaid',
            mainLabel: 'Unpaid Rent',
            reportHref: '/dashboard/demand-letters',
            reportLabel: 'Demand Letters',
        },
        {
            id: 'penalties',
            title: 'Late Penalties (10% Flat)',
            category: 'Grace Period Control',
            primaryValue: fmtKES(data.totalPenalties),
            primarySub: 'Applies past 5th grace date automatically',
            secondaryLabel: 'Overdue Accounts',
            secondaryValue: `${data.overdueTenantsCount} Folios`,
            healthBadge: data.totalPenalties > 0 ? 'Active Fees' : 'Zero Active',
            healthTone: data.totalPenalties > 0 ? 'amber' : 'emerald',
            progressPct: data.totalPenalties > 0 ? 70 : 100,
            icon: LuZap,
            gradient: 'from-white via-amber-50/50 to-orange-50/35',
            mainHref: '/dashboard/penalties',
            mainLabel: 'Penalties',
            reportHref: '/dashboard/analytics',
            reportLabel: 'Analytics',
        },
        {
            id: 'properties',
            title: 'Estates, Units & Valuations',
            category: 'Asset Portfolio',
            primaryValue: `${data.locationsCount} Estates · ${data.totalUnits} Units`,
            primarySub: `${data.activeTenants} occupied · ${data.vacantUnits} ready for move-in`,
            secondaryLabel: 'Occupancy Efficiency',
            secondaryValue: `${data.occupancyRate}% Fill`,
            healthBadge: `${data.occupancyRate}% Active`,
            healthTone: 'blue',
            progressPct: Math.max(10, data.occupancyRate),
            icon: LuHouse,
            gradient: 'from-white via-sky-50/45 to-blue-50/40',
            mainHref: '/dashboard/units',
            mainLabel: 'Units',
            reportHref: '/dashboard/locations',
            reportLabel: 'Locations',
        },
        {
            id: 'expenses_net',
            title: 'Expenses & Net Yield',
            category: 'Financial P&L',
            primaryValue: fmtKES(data.netMonthProfit),
            primarySub: `Inflow ${fmtShort(data.netMonthCollected)} − OpEx ${fmtShort(data.netMonthExpenses)}`,
            secondaryLabel: 'Operating Margin',
            secondaryValue: `${data.operatingMargin}% Net`,
            healthBadge: data.netMonthProfit >= 0 ? 'Surplus' : 'Deficit',
            healthTone: data.netMonthProfit >= 0 ? 'emerald' : 'rose',
            progressPct: Math.max(10, Math.min(100, Math.abs(data.operatingMargin))),
            icon: LuChartBar,
            gradient: 'from-white via-teal-50/45 to-emerald-50/35',
            mainHref: '/dashboard/expenses',
            mainLabel: 'Expenses',
            reportHref: '/dashboard/petty-cash',
            reportLabel: 'Petty Cash',
        },
        {
            id: 'utilities',
            title: 'Utilities & Prepaid Tokens',
            category: 'Metered Sub-Billing',
            primaryValue: 'Water & Tokens',
            primarySub: 'Monthly water meter readings & KPLC token vending',
            secondaryLabel: 'Scope',
            secondaryValue: `${data.locationsCount} Estates`,
            healthBadge: 'Metered',
            healthTone: 'cyan',
            progressPct: 86,
            icon: LuDroplet,
            gradient: 'from-white via-cyan-50/45 to-teal-50/35',
            mainHref: '/dashboard/utilities',
            mainLabel: 'Utilities',
            reportHref: '/dashboard/prepaid',
            reportLabel: 'Prepaid',
        },
        {
            id: 'comms',
            title: 'Tenant Chat & SMS Hub',
            category: 'Live Messaging',
            primaryValue: 'APK + SMS Hub',
            primarySub: 'Real-time mobile app chat, reminders & broadcasts',
            secondaryLabel: 'Audience',
            secondaryValue: `${data.activeTenants} Tenants`,
            healthBadge: 'Realtime',
            healthTone: 'purple',
            progressPct: 94,
            icon: LuMessageSquare,
            gradient: 'from-white via-indigo-50/45 to-purple-50/35',
            mainHref: '/dashboard/chats',
            mainLabel: 'Tenant Chat',
            reportHref: '/dashboard/sms',
            reportLabel: 'SMS Hub',
        },
        {
            id: 'pin_access',
            title: 'APK PIN & Access Control',
            category: 'Tenant Mobile Security',
            primaryValue: 'Self-Service PIN',
            primarySub: 'Reset tenant mobile PINs & monitor RBAC roles',
            secondaryLabel: 'Staff & RBAC',
            secondaryValue: 'Protected',
            healthBadge: 'Secured',
            healthTone: 'amber',
            progressPct: 100,
            icon: LuKey,
            gradient: 'from-white via-amber-50/45 to-yellow-50/35',
            mainHref: '/dashboard/pin-management',
            mainLabel: 'PIN Desk',
            reportHref: '/dashboard/users',
            reportLabel: 'Users & RBAC',
        },
        {
            id: 'checklists',
            title: 'Checklists, Staff & Reports',
            category: 'Estate Operations',
            primaryValue: 'Ops & Exports',
            primarySub: 'Room move-in checklists, caretakers & PDF statements',
            secondaryLabel: 'Reports Suite',
            secondaryValue: 'Ready',
            healthBadge: 'Audit Ready',
            healthTone: 'emerald',
            progressPct: 90,
            icon: LuClipboardCheck,
            gradient: 'from-white via-emerald-50/45 to-sky-50/35',
            mainHref: '/dashboard/checklists',
            mainLabel: 'Checklists',
            reportHref: '/dashboard/caretakers',
            reportLabel: 'Caretakers',
        },
    ];

    return (
        <div className="bg-white/90 backdrop-blur-xl rounded-[24px] border border-white/95 shadow-[0_6px_28px_rgba(20,50,120,0.06)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                    <div
                        className="w-8 h-8 rounded-xl text-white flex items-center justify-center shadow-sm"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 60%, #10b981 100%)' }}
                    >
                        <LuChartColumn size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-black text-slate-900 tracking-tight">
                            ARMS Command Matrix · 12 Live Estate Domains
                        </h3>
                        <p className="text-[10.5px] text-slate-400 font-medium">
                            Side-by-side portfolio health tiles linking directly to every workspace module
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Link
                        href="/dashboard/analytics"
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[10.5px] font-black text-blue-700 hover:bg-blue-100 transition"
                    >
                        <LuSmartphone size={12} /> Super Analytics
                    </Link>
                    <Link
                        href="/dashboard/reports"
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[10.5px] font-black text-emerald-700 hover:bg-emerald-100 transition"
                    >
                        <LuFileText size={12} /> Full Statements
                    </Link>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {tiles.map((t) => {
                    const tone = TONE_CLASSES[t.healthTone];
                    const Icon = t.icon;
                    return (
                        <div
                            key={t.id}
                            className={`rounded-[18px] border ${tone.border} bg-gradient-to-br ${t.gradient} p-3.5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-[0_10px_28px_rgba(20,50,120,0.1)] hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-2.5`}
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <div
                                            className={`w-8 h-8 rounded-xl bg-gradient-to-br ${tone.iconBg} text-white flex items-center justify-center flex-shrink-0 shadow-sm`}
                                        >
                                            <Icon size={15} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[11.5px] font-black text-slate-900 truncate leading-tight">
                                                {t.title}
                                            </p>
                                            <p className="text-[9.5px] font-semibold text-slate-400 truncate">
                                                {t.category}
                                            </p>
                                        </div>
                                    </div>
                                    <span
                                        className={`text-[9px] font-black px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${tone.pill}`}
                                    >
                                        {t.healthBadge}
                                    </span>
                                </div>

                                <p className="text-base font-black text-slate-900 font-mono tracking-tight truncate">
                                    {t.primaryValue}
                                </p>
                                <p className="text-[10px] text-slate-500 font-medium truncate mt-0.5">{t.primarySub}</p>
                            </div>

                            <div className="space-y-2">
                                <div className="h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full bg-gradient-to-r ${tone.bar}`}
                                        style={{ width: `${Math.min(100, Math.max(6, t.progressPct))}%` }}
                                    />
                                </div>

                                <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-slate-400 font-semibold truncate">{t.secondaryLabel}:</span>
                                    <span className="font-black text-slate-700 font-mono whitespace-nowrap">
                                        {t.secondaryValue}
                                    </span>
                                </div>

                                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2">
                                    <Link
                                        href={t.mainHref}
                                        className="inline-flex items-center gap-1 text-[10.5px] font-black text-blue-700 hover:text-blue-900 transition"
                                    >
                                        <span>{t.mainLabel}</span>
                                        <LuArrowRight size={11} />
                                    </Link>
                                    <Link
                                        href={t.reportHref}
                                        className="text-[10px] font-bold text-slate-500 hover:text-slate-800 transition"
                                    >
                                        {t.reportLabel}
                                    </Link>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                    <LuBuilding2 size={13} className="text-blue-600" />
                    <span>All {data.locationsCount} estates synchronized in real time</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <LuShield size={13} />
                    <span>RBAC &amp; KCB Buni Auto-Sync Guarded</span>
                </span>
            </div>
        </div>
    );
}
