'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import toast from 'react-hot-toast';
import { FiCopy } from 'react-icons/fi';
import {
    LuArrowRight,
    LuBuilding2,
    LuCalendar,
    LuCreditCard,
    LuHouse,
    LuRefreshCw,
    LuSparkles,
    LuTrendingUp,
    LuUsers,
    LuX,
} from 'react-icons/lu';
import { AuroraPagination } from './AuroraPagination';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import { fmtKES, fmtShort } from './UltraRentalCharts';

export interface TillInfo {
    accountNumber: string;
    locations: string[];
    totalAmount: number;
    txnCount: number;
}

export interface KcbSummary {
    totalAmount: number;
    txnCount: number;
    tillCount: number;
}

const PAGE_SIZE = 10;

/** Bright Crystal Pearl-Aurora palettes matching /dashboard/penalties KPI cards. */
const PEARL_THEMES = [
    {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 48%, #ecfdf5 100%)',
        border: '#6ee7b7',
        shadow: '0 10px 28px -6px rgba(16,185,129,0.22), inset 0 1px 0 rgba(255,255,255,0.95)',
        topBar: 'linear-gradient(90deg, #059669 0%, #10b981 55%, #06b6d4 100%)',
        orbBg: 'radial-gradient(circle at 32% 28%, #86efac 0%, #22c55e 42%, #059669 82%, #064e3b 100%)',
        orbShadow: '0 8px 18px -4px rgba(16,185,129,0.52), inset 0 2px 3px rgba(255,255,255,0.75)',
        sharePill: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
        ctaBtn: 'linear-gradient(135deg, #059669 0%, #10b981 60%, #0d9488 100%)',
        trackBg: '#d1fae5',
        fillBar: 'linear-gradient(90deg, #059669 0%, #10b981 55%, #06b6d4 100%)',
        chipCls: 'bg-white text-emerald-800 border-emerald-200',
        accCls: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200',
        txnCls: 'bg-emerald-100/90 text-emerald-800 border-emerald-200',
        overflowCls: 'bg-emerald-600 text-white border-emerald-600',
        amountCls: 'text-emerald-700',
        waveStroke: '#10b981',
    },
    {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 48%, #eff6ff 100%)',
        border: '#93c5fd',
        shadow: '0 10px 28px -6px rgba(37,99,235,0.22), inset 0 1px 0 rgba(255,255,255,0.95)',
        topBar: 'linear-gradient(90deg, #2563eb 0%, #0ea5e9 55%, #06b6d4 100%)',
        orbBg: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #3b82f6 42%, #1d4ed8 82%, #1e40af 100%)',
        orbShadow: '0 8px 18px -4px rgba(37,99,235,0.52), inset 0 2px 3px rgba(255,255,255,0.75)',
        sharePill: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)',
        ctaBtn: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 60%, #06b6d4 100%)',
        trackBg: '#dbeafe',
        fillBar: 'linear-gradient(90deg, #2563eb 0%, #0ea5e9 55%, #06b6d4 100%)',
        chipCls: 'bg-white text-blue-800 border-blue-200',
        accCls: 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200',
        txnCls: 'bg-blue-100/90 text-blue-800 border-blue-200',
        overflowCls: 'bg-blue-600 text-white border-blue-600',
        amountCls: 'text-blue-700',
        waveStroke: '#3b82f6',
    },
    {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 48%, #faf5ff 100%)',
        border: '#d8b4fe',
        shadow: '0 10px 28px -6px rgba(124,58,237,0.22), inset 0 1px 0 rgba(255,255,255,0.95)',
        topBar: 'linear-gradient(90deg, #7c3aed 0%, #a855f7 55%, #ec4899 100%)',
        orbBg: 'radial-gradient(circle at 32% 28%, #d8b4fe 0%, #a855f7 42%, #7c3aed 82%, #581c87 100%)',
        orbShadow: '0 8px 18px -4px rgba(124,58,237,0.52), inset 0 2px 3px rgba(255,255,255,0.75)',
        sharePill: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
        ctaBtn: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 60%, #d946ef 100%)',
        trackBg: '#f3e8ff',
        fillBar: 'linear-gradient(90deg, #7c3aed 0%, #a855f7 55%, #ec4899 100%)',
        chipCls: 'bg-white text-purple-800 border-purple-200',
        accCls: 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200',
        txnCls: 'bg-purple-100/90 text-purple-800 border-purple-200',
        overflowCls: 'bg-purple-600 text-white border-purple-600',
        amountCls: 'text-purple-700',
        waveStroke: '#8b5cf6',
    },
    {
        cardBg: 'linear-gradient(180deg, #ffffff 0%, #ffffff 48%, #fffbeb 100%)',
        border: '#fcd34d',
        shadow: '0 10px 28px -6px rgba(217,119,6,0.22), inset 0 1px 0 rgba(255,255,255,0.95)',
        topBar: 'linear-gradient(90deg, #f59e0b 0%, #f97316 55%, #ef4444 100%)',
        orbBg: 'radial-gradient(circle at 32% 28%, #fde047 0%, #f59e0b 42%, #d97706 82%, #78350f 100%)',
        orbShadow: '0 8px 18px -4px rgba(245,158,11,0.52), inset 0 2px 3px rgba(255,255,255,0.75)',
        sharePill: 'linear-gradient(135deg, #f59e0b 0%, #f97316 100%)',
        ctaBtn: 'linear-gradient(135deg, #ea580c 0%, #f59e0b 100%)',
        trackBg: '#fef3c7',
        fillBar: 'linear-gradient(90deg, #f59e0b 0%, #f97316 55%, #ef4444 100%)',
        chipCls: 'bg-white text-amber-800 border-amber-200',
        accCls: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200',
        txnCls: 'bg-amber-100/90 text-amber-800 border-amber-200',
        overflowCls: 'bg-amber-600 text-white border-amber-600',
        amountCls: 'text-amber-700',
        waveStroke: '#f59e0b',
    },
];

/**
 * Bright Pearl-Aurora KCB Buni Till Performance Hub styled to match /dashboard/penalties cards,
 * with glowing 3D metallic orbs, bright gradient pills, searchable AuroraSelect controls, and wrapped estate badges.
 */
export function KcbTillsDashPanel({
    allTenants,
    onSummary,
}: {
    allTenants: any[];
    onSummary?: (summary: KcbSummary) => void;
}) {
    const router = useRouter();
    const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | 'month'>('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [filterUnit, setFilterUnit] = useState('');
    const [filterTenant, setFilterTenant] = useState('');
    const [tills, setTills] = useState<TillInfo[]>([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);

    const applyPreset = (preset: 'all' | 'today' | '7d' | 'month') => {
        setDatePreset(preset);
        setPage(1);
        const now = new Date();
        const iso = (d: Date) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (preset === 'all') {
            setDateFrom('');
            setDateTo('');
        } else if (preset === 'today') {
            const t = iso(now);
            setDateFrom(t);
            setDateTo(t);
        } else if (preset === '7d') {
            const d = new Date(now);
            d.setDate(d.getDate() - 7);
            setDateFrom(iso(d));
            setDateTo(iso(now));
        } else if (preset === 'month') {
            setDateFrom(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
            setDateTo(iso(now));
        }
    };

    const unitSelectOptions = useMemo<AuroraSelectOption[]>(() => {
        const seen = new Set<string>();
        const opts: AuroraSelectOption[] = [];
        for (const t of allTenants) {
            const uid = t.unit_id;
            const uname = t.arms_units?.unit_name || '';
            const loc = t.arms_locations?.location_name || t.arms_units?.arms_locations?.location_name || '';
            if (uid && !seen.has(String(uid))) {
                seen.add(String(uid));
                opts.push({
                    value: String(uid),
                    label: uname || `Unit ${uid}`,
                    subtitle: loc || undefined,
                });
            }
        }
        opts.sort((a, b) => a.label.localeCompare(b.label));
        return [
            { value: '', label: `All Units (${opts.length})`, subtitle: 'Show every room across estates' },
            ...opts,
        ];
    }, [allTenants]);

    const tenantSelectOptions = useMemo<AuroraSelectOption[]>(() => {
        const list = allTenants
            .filter((t) => t.status === 'Active' || t.tenant_name)
            .slice()
            .sort((a, b) => (a.tenant_name || '').localeCompare(b.tenant_name || ''))
            .map((t) => ({
                value: String(t.tenant_id),
                label: t.tenant_name || `Tenant #${t.tenant_id}`,
                subtitle: `${t.arms_units?.unit_name || 'No Unit'} · ${t.arms_locations?.location_name || 'Estate'}`,
            }));
        return [
            { value: '', label: `All Tenants (${list.length})`, subtitle: 'Aggregate across all payers' },
            ...list,
        ];
    }, [allTenants]);

    const fetchTotals = useCallback(async () => {
        setLoading(true);
        try {
            const p = new URLSearchParams();
            if (dateFrom) p.set('dateFrom', dateFrom);
            if (dateTo) p.set('dateTo', dateTo);
            if (filterUnit) p.set('unitId', filterUnit);
            if (filterTenant) p.set('tenantId', filterTenant);
            const res = await fetch(`/api/kcb/location-config?${p}`);
            const data = await res.json();
            if (res.ok && data.summary) {
                setTills(data.summary);
                const totalAmount = data.summary.reduce((s: number, t: TillInfo) => s + (t.totalAmount || 0), 0);
                const txnCount = data.summary.reduce((s: number, t: TillInfo) => s + (t.txnCount || 0), 0);
                onSummary?.({ totalAmount, txnCount, tillCount: data.summary.length });
            }
        } catch {
            // Silently ignore network blips
        }
        setLoading(false);
    }, [dateFrom, dateTo, filterUnit, filterTenant, onSummary]);

    useEffect(() => {
        fetchTotals();
    }, [fetchTotals]);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const scheduleRefresh = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                fetchTotals();
            }, 600);
        };
        const ch = supabase
            .channel('kcb_tills_panel_realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'arms_kcb_stk_requests' }, scheduleRefresh)
            .subscribe();

        return () => {
            if (timer) clearTimeout(timer);
            supabase.removeChannel(ch);
        };
    }, [fetchTotals]);

    const combinedTotal = useMemo(
        () => tills.reduce((s, t) => s + (t.totalAmount || 0), 0),
        [tills]
    );
    const combinedTxns = useMemo(
        () => tills.reduce((s, t) => s + (t.txnCount || 0), 0),
        [tills]
    );

    const totalPages = Math.max(1, Math.ceil(tills.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const paginatedTills = tills.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const copyAcc = (e: React.MouseEvent, acc: string) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(acc);
        toast.success(`Copied KCB Till: ${acc}`);
    };

    return (
        <div className="bg-white border border-white rounded-[24px] shadow-[0_10px_36px_rgba(15,40,90,0.08)] overflow-hidden">
            {/* Top 3px Bright Emerald-Cyan-Blue Rainbow Hairline */}
            <div
                className="h-1 w-full"
                style={{ background: 'linear-gradient(90deg, #10b981 0%, #06b6d4 45%, #3b82f6 80%, #8b5cf6 100%)' }}
            />

            {/* Bright Snow-White Pearl Header (Compact Executive Proportions) */}
            <div
                className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-b border-slate-100"
                style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f0fdf4 52%, #eff6ff 100%)' }}
            >
                <div className="flex items-center gap-2.5">
                    <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{
                            background: 'radial-gradient(circle at 32% 28%, #86efac 0%, #10b981 45%, #047857 100%)',
                            boxShadow: '0 6px 14px -3px rgba(16,185,129,0.5), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                        }}
                    >
                        <LuCreditCard size={15} />
                    </div>
                    <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <h2 className="text-slate-900 font-black text-xs tracking-tight">
                                KCB BUNI TILL PERFORMANCE
                            </h2>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-[9px] font-black text-emerald-700 uppercase">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {tills.length} Active
                            </span>
                        </div>
                        <p className="text-slate-500 text-[10px] font-medium">
                            Combined Flow: <b className="text-emerald-700">{fmtKES(combinedTotal)}</b> ({combinedTxns}{' '}
                            receipts)
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="bg-white p-0.5 rounded-full border border-slate-200 shadow-sm flex items-center gap-0.5">
                        {(
                            [
                                { k: 'all', l: 'All Time' },
                                { k: 'today', l: 'Today' },
                                { k: '7d', l: '7 Days' },
                                { k: 'month', l: 'Month' },
                            ] as const
                        ).map((p) => (
                            <button
                                key={p.k}
                                type="button"
                                onClick={() => applyPreset(p.k)}
                                className={`px-2 py-0.5 rounded-full text-[9.5px] font-black transition ${
                                    datePreset === p.k
                                        ? 'text-white shadow-sm'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                                style={
                                    datePreset === p.k
                                        ? { background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)' }
                                        : undefined
                                }
                            >
                                {p.l}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={fetchTotals}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black text-white shadow-sm hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)' }}
                        title="Refresh till totals"
                    >
                        <LuRefreshCw size={11} className={loading ? 'animate-spin' : ''} />
                        <span>Sync Tills</span>
                    </button>
                </div>
            </div>

            {/* Compact Filter Bar (Sleek 1-Line Controls) */}
            <div className="px-4 py-2 border-b border-slate-100 bg-gradient-to-r from-[#f8fbff] via-white to-[#f0fdf9]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="flex items-center gap-2 px-2.5 py-1 bg-white rounded-xl border border-blue-200/85 shadow-sm focus-within:border-blue-400 transition">
                        <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <LuCalendar size={12} />
                        </span>
                        <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => {
                                setDateFrom(e.target.value);
                                setDatePreset('all');
                            }}
                            title="From Date"
                            className="w-full text-[11.5px] font-bold text-slate-800 bg-transparent outline-none"
                        />
                    </div>

                    <div className="flex items-center gap-2 px-2.5 py-1 bg-white rounded-xl border border-emerald-200/85 shadow-sm focus-within:border-emerald-400 transition">
                        <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                            <LuCalendar size={12} />
                        </span>
                        <input
                            type="date"
                            value={dateTo}
                            onChange={(e) => {
                                setDateTo(e.target.value);
                                setDatePreset('all');
                            }}
                            title="To Date"
                            className="w-full text-[11.5px] font-bold text-slate-800 bg-transparent outline-none"
                        />
                    </div>

                    <AuroraSelect
                        value={filterUnit}
                        onChange={(v) => {
                            setFilterUnit(v);
                            setPage(1);
                        }}
                        options={unitSelectOptions}
                        placeholder="All Units"
                        searchPlaceholder="Search unit..."
                        icon={<LuHouse size={12} />}
                        iconBgClass="bg-purple-100 text-purple-700"
                        accentColor="purple"
                        searchable
                    />

                    <AuroraSelect
                        value={filterTenant}
                        onChange={(v) => {
                            setFilterTenant(v);
                            setPage(1);
                        }}
                        options={tenantSelectOptions}
                        placeholder="All Tenants"
                        searchPlaceholder="Search tenant..."
                        icon={<LuUsers size={12} />}
                        iconBgClass="bg-amber-100 text-amber-700"
                        accentColor="blue"
                        searchable
                    />
                </div>

                {(dateFrom || dateTo || filterUnit || filterTenant) && (
                    <button
                        type="button"
                        onClick={() => {
                            setDateFrom('');
                            setDateTo('');
                            setDatePreset('all');
                            setFilterUnit('');
                            setFilterTenant('');
                            setPage(1);
                        }}
                        className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[9.5px] font-black transition"
                    >
                        <LuX size={10} /> Clear Filters
                    </button>
                )}
            </div>

            {/* Compact Crystal Pearl-Aurora Till Cards Grid */}
            <div
                className={`p-3.5 bg-[#f8fbff]/60 grid gap-3 ${
                    paginatedTills.length === 1
                        ? 'grid-cols-1 max-w-md'
                        : paginatedTills.length >= 3
                          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                          : 'grid-cols-1 lg:grid-cols-2'
                }`}
            >
                {tills.length === 0 && !loading && (
                    <p className="text-slate-400 text-xs text-center py-5 col-span-full">
                        No KCB tills configured yet. Go to <strong>Settings → KCB Buni Tills</strong> to configure.
                    </p>
                )}
                {paginatedTills.map((till, idx) => {
                    const g = PEARL_THEMES[idx % PEARL_THEMES.length];
                    const sharePct =
                        combinedTotal > 0 ? Math.round((till.totalAmount / combinedTotal) * 100) : 0;
                    const avgTicket =
                        till.txnCount > 0 ? Math.round(till.totalAmount / till.txnCount) : 0;
                    const visibleLocs = till.locations.slice(0, 7);
                    const overflowCount = Math.max(0, till.locations.length - visibleLocs.length);

                    return (
                        <div
                            key={till.accountNumber}
                            onClick={() =>
                                router.push(`/dashboard/kcb-transactions?search=${encodeURIComponent(till.accountNumber)}`)
                            }
                            className="relative overflow-hidden rounded-[18px] p-3.5 cursor-pointer hover:-translate-y-0.5 transition-all duration-200 group flex flex-col justify-between gap-2"
                            style={{
                                background: g.cardBg,
                                border: `1.5px solid ${g.border}`,
                                boxShadow: g.shadow,
                            }}
                        >
                            {/* Top Vivid Gradient Hairline Ribbon */}
                            <div
                                className="absolute top-0 inset-x-0 h-[3px]"
                                style={{ background: g.topBar }}
                            />

                            {/* Subtle Bottom Signature Pearl Wave */}
                            <svg
                                viewBox="0 0 220 42"
                                preserveAspectRatio="none"
                                className="absolute bottom-0 right-0 w-40 h-8 opacity-20 pointer-events-none"
                            >
                                <path
                                    d="M0,34 Q70,28 135,14 T220,6 L220,42 L0,42 Z"
                                    fill={g.waveStroke}
                                />
                            </svg>

                            {/* Compact Top Row: Glossy 3D Orb + Till Title + Copy + Txns Pill */}
                            <div className="relative z-10 flex items-center justify-between gap-2 pt-0.5">
                                <div className="flex items-center gap-2 min-w-0">
                                    <div
                                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition-transform"
                                        style={{ background: g.orbBg, boxShadow: g.orbShadow }}
                                    >
                                        <LuCreditCard size={15} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-slate-900 font-black text-[11px] tracking-wider uppercase">
                                                KCB Buni Till {(safePage - 1) * PAGE_SIZE + idx + 1}
                                            </span>
                                            <span
                                                className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-full text-[9px] font-black text-white shadow-sm"
                                                style={{ background: g.sharePill }}
                                            >
                                                <LuSparkles size={8} /> {sharePct}%
                                            </span>
                                            <button
                                                type="button"
                                                onClick={(e) => copyAcc(e, till.accountNumber)}
                                                className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md text-[9.5px] font-mono font-bold border transition ${g.accCls}`}
                                                title="Copy KCB Till number"
                                            >
                                                <span>#{till.accountNumber}</span>
                                                <FiCopy size={9} />
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9.5px] font-black shrink-0 ${g.txnCls}`}
                                >
                                    <LuTrendingUp size={10} />
                                    {till.txnCount} txns
                                </span>
                            </div>

                            {/* Compact Amount Figure + Avg Ticket + Meter Bar */}
                            <div className="relative z-10">
                                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                                    <p
                                        className={`font-black text-lg sm:text-xl font-mono tracking-tight leading-none ${g.amountCls} ${
                                            loading ? 'opacity-50' : ''
                                        }`}
                                    >
                                        {fmtKES(till.totalAmount)}
                                    </p>
                                    <span className="text-[9.5px] font-black text-slate-600 bg-white px-2 py-0.5 rounded-full border border-slate-200 shadow-sm">
                                        Avg: {fmtShort(avgTicket)}
                                    </span>
                                </div>

                                <div className="mt-1.5">
                                    <div
                                        className="h-1.5 rounded-full overflow-hidden"
                                        style={{ backgroundColor: g.trackBg }}
                                    >
                                        <div
                                            className="h-full rounded-full transition-all duration-500"
                                            style={{
                                                width: `${Math.max(4, sharePct)}%`,
                                                background: g.fillBar,
                                            }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Bottom Row: Compact Estate Chips + Bright View CTA */}
                            <div className="relative z-10 pt-2 border-t border-slate-200/75 flex items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                                    {visibleLocs.map((locName) => (
                                        <span
                                            key={locName}
                                            className={`inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-md border text-[8.5px] font-black uppercase tracking-wider shadow-sm ${g.chipCls}`}
                                        >
                                            <LuBuilding2 size={8} className="shrink-0 opacity-80" />
                                            <span>{locName}</span>
                                        </span>
                                    ))}
                                    {overflowCount > 0 && (
                                        <span
                                            className={`px-1.5 py-[1px] rounded-md border text-[8.5px] font-black shadow-sm ${g.overflowCls}`}
                                        >
                                            +{overflowCount}
                                        </span>
                                    )}
                                </div>

                                <span
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-white text-[9.5px] font-black shadow-sm group-hover:scale-105 transition shrink-0"
                                    style={{ background: g.ctaBtn }}
                                >
                                    <span>View</span>
                                    <LuArrowRight size={10} />
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>

            {tills.length > PAGE_SIZE && (
                <AuroraPagination
                    page={safePage}
                    totalPages={totalPages}
                    totalItems={tills.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setPage}
                />
            )}
        </div>
    );
}
