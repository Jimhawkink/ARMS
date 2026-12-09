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

/**
 * Executive KCB Buni Till Performance Hub styled with bank-grade glassmorphic Till cards,
 * AuroraSelect searchable unit/tenant filters, share allocation meters, and clean non-overlapping estate chips.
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
            { value: '', label: `All Units (${opts.length})`, badge: `${opts.length}`, badgeTone: 'purple' },
            ...opts,
        ];
    }, [allTenants]);

    const tenantSelectOptions = useMemo<AuroraSelectOption[]>(() => {
        const opts: AuroraSelectOption[] = allTenants
            .filter((t) => t.tenant_name)
            .map((t) => ({
                value: String(t.tenant_id),
                label: t.tenant_name,
                subtitle: `${t.arms_units?.unit_name || 'Room'} · ${t.phone || ''}`,
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
        return [
            { value: '', label: `All Tenants (${opts.length})`, badge: `${opts.length}`, badgeTone: 'amber' },
            ...opts,
        ];
    }, [allTenants]);

    const fetchTotals = useCallback(async () => {
        setLoading(true);
        try {
            const cfgRes = await fetch('/api/kcb/location-config');
            const cfgData: any[] = cfgRes.ok ? await cfgRes.json() : [];

            const tillLocMap: Record<string, Set<string>> = {};
            for (const loc of cfgData) {
                const acc = loc.account_number?.trim();
                if (!acc) continue;
                if (!tillLocMap[acc]) tillLocMap[acc] = new Set();
                tillLocMap[acc].add(loc.location_name);
            }

            let query = supabase
                .from('arms_kcb_stk_requests')
                .select('invoice_number, amount_paid, tenant_id, created_at')
                .eq('status', 'Completed');

            if (dateFrom) query = (query as any).gte('created_at', `${dateFrom}T00:00:00`);
            if (dateTo) query = (query as any).lte('created_at', `${dateTo}T23:59:59`);
            if (filterTenant) {
                query = (query as any).eq('tenant_id', Number(filterTenant));
            } else if (filterUnit) {
                const unitTenantIds = allTenants.filter((t) => t.unit_id === Number(filterUnit)).map((t) => t.tenant_id);
                if (unitTenantIds.length > 0) query = (query as any).in('tenant_id', unitTenantIds);
            }

            const { data: rows } = await query;

            const totals: Record<string, { amount: number; count: number }> = {};
            for (const r of rows || []) {
                const inv = r.invoice_number || '';
                const acc = inv.split('-')[0];
                if (!acc) continue;
                if (!totals[acc]) totals[acc] = { amount: 0, count: 0 };
                totals[acc].amount += Number(r.amount_paid) || 0;
                totals[acc].count += 1;
            }

            const allAccounts = new Set([...Object.keys(tillLocMap), ...Object.keys(totals)]);
            const result: TillInfo[] = Array.from(allAccounts)
                .filter((acc) => tillLocMap[acc] && tillLocMap[acc].size > 0)
                .map((acc) => ({
                    accountNumber: acc,
                    locations: Array.from(tillLocMap[acc] || []).sort(),
                    totalAmount: totals[acc]?.amount || 0,
                    txnCount: totals[acc]?.count || 0,
                }))
                .sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));

            setTills(result);
            if (onSummary) {
                onSummary({
                    totalAmount: result.reduce((s, r) => s + r.totalAmount, 0),
                    txnCount: result.reduce((s, r) => s + r.txnCount, 0),
                    tillCount: result.length,
                });
            }
        } catch (e) {
            console.error('KCB panel error:', e);
        } finally {
            setLoading(false);
        }
    }, [dateFrom, dateTo, filterUnit, filterTenant, allTenants, onSummary]);

    useEffect(() => {
        fetchTotals();
    }, [fetchTotals]);

    // Realtime KCB STK sync
    useEffect(() => {
        const ch = supabase
            .channel('kcb-tills-panel-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'arms_kcb_stk_requests' }, () => {
                fetchTotals();
            })
            .subscribe();
        return () => {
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

    const THEMES = [
        {
            bg: 'linear-gradient(135deg, #064e3b 0%, #047857 42%, #059669 78%, #10b981 100%)',
            shadow: 'rgba(5,150,105,0.4)',
            accentBar: 'linear-gradient(90deg, #a7f3d0 0%, #34d399 100%)',
            orbBg: 'radial-gradient(circle at 30% 30%, #a7f3d0 0%, #10b981 55%, #065f46 100%)',
        },
        {
            bg: 'linear-gradient(135deg, #1e1b4b 0%, #1d4ed8 48%, #2563eb 82%, #0ea5e9 100%)',
            shadow: 'rgba(37,99,235,0.4)',
            accentBar: 'linear-gradient(90deg, #bae6fd 0%, #60a5fa 100%)',
            orbBg: 'radial-gradient(circle at 30% 30%, #bae6fd 0%, #3b82f6 55%, #1e3a8a 100%)',
        },
        {
            bg: 'linear-gradient(135deg, #3b0764 0%, #6d28d9 48%, #7c3aed 82%, #8b5cf6 100%)',
            shadow: 'rgba(124,58,237,0.4)',
            accentBar: 'linear-gradient(90deg, #e9d5ff 0%, #c084fc 100%)',
            orbBg: 'radial-gradient(circle at 30% 30%, #e9d5ff 0%, #8b5cf6 55%, #4c1d95 100%)',
        },
        {
            bg: 'linear-gradient(135deg, #78350f 0%, #b45309 48%, #d97706 82%, #f59e0b 100%)',
            shadow: 'rgba(217,119,6,0.4)',
            accentBar: 'linear-gradient(90deg, #fde68a 0%, #fbbf24 100%)',
            orbBg: 'radial-gradient(circle at 30% 30%, #fef08a 0%, #f59e0b 55%, #78350f 100%)',
        },
    ];

    const copyAcc = (e: React.MouseEvent, acc: string) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(acc);
        toast.success(`Copied KCB Till: ${acc}`);
    };

    return (
        <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] shadow-[0_10px_36px_rgba(15,40,90,0.09)] overflow-hidden">
            {/* Aurora Royal-Navy Till Header */}
            <div
                className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10"
                style={{ background: 'linear-gradient(125deg, #041d29 0%, #071b45 48%, #047857 100%)' }}
            >
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center text-emerald-300 shadow-inner">
                        <LuCreditCard size={19} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-white font-black text-xs sm:text-sm tracking-tight">
                                KCB BUNI TILL PERFORMANCE
                            </p>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/35 text-[9.5px] font-black text-emerald-200 uppercase">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                                {tills.length} Active Tills
                            </span>
                        </div>
                        <p className="text-emerald-100/90 text-[10.5px] font-medium mt-0.5">
                            Combined KCB Flow: <b className="text-white">{fmtKES(combinedTotal)}</b> ({combinedTxns}{' '}
                            settled receipts) · Live Gateway Telemetry
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <div className="bg-white/10 p-1 rounded-full border border-white/15 flex items-center gap-1">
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
                                className={`px-2.5 py-1 rounded-full text-[10px] font-black transition ${
                                    datePreset === p.k
                                        ? 'bg-emerald-400 text-slate-950 shadow-sm'
                                        : 'text-slate-200 hover:bg-white/10'
                                }`}
                            >
                                {p.l}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={fetchTotals}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[10.5px] font-black text-white transition"
                        title="Refresh till totals"
                    >
                        <LuRefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        <span>{loading ? 'Syncing…' : 'Sync Tills'}</span>
                    </button>
                </div>
            </div>

            {/* Glassmorphic Filter Control Bar (AuroraSelect replacing native select) */}
            <div className="px-4 py-3 border-b border-slate-100 bg-gradient-to-r from-[#f8fbff] to-[#f0f7ff]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-2xl border border-slate-200/80 shadow-sm focus-within:border-blue-400 transition">
                        <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <LuCalendar size={13} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                                From Date
                            </span>
                            <input
                                type="date"
                                value={dateFrom}
                                onChange={(e) => {
                                    setDateFrom(e.target.value);
                                    setDatePreset('all');
                                }}
                                className="w-full text-xs font-bold text-slate-800 bg-transparent outline-none"
                            />
                        </div>
                    </div>

                    <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-2xl border border-slate-200/80 shadow-sm focus-within:border-emerald-400 transition">
                        <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                            <LuCalendar size={13} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                                To Date
                            </span>
                            <input
                                type="date"
                                value={dateTo}
                                onChange={(e) => {
                                    setDateTo(e.target.value);
                                    setDatePreset('all');
                                }}
                                className="w-full text-xs font-bold text-slate-800 bg-transparent outline-none"
                            />
                        </div>
                    </div>

                    <AuroraSelect
                        value={filterUnit}
                        onChange={(val) => {
                            setFilterUnit(val);
                            setFilterTenant('');
                            setPage(1);
                        }}
                        options={unitSelectOptions}
                        accentColor="purple"
                        icon={<LuHouse size={13} />}
                        iconBgClass="bg-purple-100 text-purple-700"
                        placeholder="All Units"
                        searchPlaceholder="Filter unit or estate…"
                    />

                    <AuroraSelect
                        value={filterTenant}
                        onChange={(val) => {
                            setFilterTenant(val);
                            setFilterUnit('');
                            setPage(1);
                        }}
                        options={tenantSelectOptions}
                        accentColor="indigo"
                        icon={<LuUsers size={13} />}
                        iconBgClass="bg-amber-100 text-amber-700"
                        placeholder="All Tenants"
                        searchPlaceholder="Search tenant name or phone…"
                    />
                </div>

                {(dateFrom || dateTo || filterUnit || filterTenant) && (
                    <button
                        type="button"
                        onClick={() => {
                            applyPreset('all');
                            setFilterUnit('');
                            setFilterTenant('');
                        }}
                        className="mt-2.5 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-[10.5px] font-black text-rose-600 hover:bg-rose-100 transition"
                    >
                        <LuX size={11} /> Clear Filters
                    </button>
                )}
            </div>

            {/* Ultra-Rich Bank-Grade Till Cards Grid (Zero Overlap Estate Badges) */}
            <div
                className={`p-4 grid gap-3.5 ${
                    paginatedTills.length === 1
                        ? 'grid-cols-1 max-w-md'
                        : paginatedTills.length >= 3
                          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                          : 'grid-cols-1 lg:grid-cols-2'
                }`}
            >
                {tills.length === 0 && !loading && (
                    <p className="text-slate-400 text-xs text-center py-6 col-span-full">
                        No KCB tills configured yet. Go to <strong>Settings → KCB Buni Tills</strong> to configure.
                    </p>
                )}
                {paginatedTills.map((till, idx) => {
                    const g = THEMES[idx % THEMES.length];
                    const sharePct =
                        combinedTotal > 0 ? Math.round((till.totalAmount / combinedTotal) * 100) : 0;
                    const avgTicket =
                        till.txnCount > 0 ? Math.round(till.totalAmount / till.txnCount) : 0;
                    const visibleLocs = till.locations.slice(0, 8);
                    const overflowCount = Math.max(0, till.locations.length - visibleLocs.length);

                    return (
                        <div
                            key={till.accountNumber}
                            onClick={() =>
                                router.push(`/dashboard/kcb-transactions?search=${encodeURIComponent(till.accountNumber)}`)
                            }
                            className="relative overflow-hidden rounded-[22px] p-4 sm:p-5 cursor-pointer hover:-translate-y-0.5 transition-all duration-200 group flex flex-col justify-between gap-3"
                            style={{
                                background: g.bg,
                                boxShadow: `0 12px 30px -8px ${g.shadow}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                            }}
                        >
                            {/* Ambient Glass Glow & 3D Orb Watermark */}
                            <div
                                className="absolute -right-8 -top-8 w-28 h-28 rounded-full opacity-35 blur-[1px] pointer-events-none group-hover:scale-110 transition-transform duration-500"
                                style={{ background: g.orbBg }}
                            />
                            <div className="absolute -left-6 -bottom-10 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />

                            {/* Top Row: Till Number Badge + Copy + Transactions Pill */}
                            <div className="relative z-10 flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div
                                        className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0 border border-white/30"
                                        style={{
                                            background: g.orbBg,
                                            boxShadow: '0 6px 14px rgba(0,0,0,0.25), inset 0 2px 3px rgba(255,255,255,0.55)',
                                        }}
                                    >
                                        <LuCreditCard size={18} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-white font-black text-xs tracking-wider uppercase">
                                                KCB Buni Till {(safePage - 1) * PAGE_SIZE + idx + 1}
                                            </span>
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 border border-white/25 text-[9.5px] font-black text-white">
                                                <LuSparkles size={9} /> {sharePct}% Share
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={(e) => copyAcc(e, till.accountNumber)}
                                            className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-black/20 hover:bg-black/35 text-white/95 text-[10.5px] font-mono font-bold border border-white/15 transition"
                                            title="Click to copy KCB Till account number"
                                        >
                                            <span>#{till.accountNumber}</span>
                                            <FiCopy size={10} />
                                        </button>
                                    </div>
                                </div>

                                <div className="text-right shrink-0">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 border border-white/25 text-white text-[10.5px] font-black shadow-sm">
                                        <LuTrendingUp size={11} />
                                        {till.txnCount} txns
                                    </span>
                                </div>
                            </div>

                            {/* Center Row: Big Bold Inflow Amount + Share Progress Bar */}
                            <div className="relative z-10">
                                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                                    <p
                                        className={`text-white font-black text-2xl sm:text-[26px] font-mono tracking-tight leading-none ${
                                            loading ? 'opacity-50' : ''
                                        }`}
                                    >
                                        {fmtKES(till.totalAmount)}
                                    </p>
                                    <span className="text-[10.5px] font-black text-white/85 bg-black/20 px-2.5 py-0.5 rounded-full border border-white/15">
                                        Avg Ticket: {fmtShort(avgTicket)}
                                    </span>
                                </div>

                                <div className="mt-2.5">
                                    <div className="h-1.5 rounded-full bg-black/25 overflow-hidden">
                                        <div
                                            className="h-full rounded-full transition-all duration-500"
                                            style={{
                                                width: `${Math.max(4, sharePct)}%`,
                                                background: g.accentBar,
                                            }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Bottom Row: Wrapped Estate Chips (Never Overflows or Collides!) + Clean View CTA */}
                            <div className="relative z-10 pt-2.5 border-t border-white/20 flex items-end justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                                    {visibleLocs.map((locName) => (
                                        <span
                                            key={locName}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 border border-white/20 text-[9.5px] font-black uppercase tracking-wider text-white"
                                        >
                                            <LuBuilding2 size={9} className="shrink-0 opacity-85" />
                                            <span>{locName}</span>
                                        </span>
                                    ))}
                                    {overflowCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-lg bg-black/25 border border-white/20 text-[9.5px] font-black text-white">
                                            +{overflowCount} more
                                        </span>
                                    )}
                                </div>

                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white text-slate-900 text-[10.5px] font-black shadow-md group-hover:scale-105 transition shrink-0">
                                    <span>View</span>
                                    <LuArrowRight size={11} />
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
