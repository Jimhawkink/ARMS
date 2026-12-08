'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { LuArrowRight, LuCreditCard, LuRefreshCw, LuX } from 'react-icons/lu';
import { fmtKES } from './UltraRentalCharts';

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

/**
 * Dynamic KCB Buni Till Performance panel styled with Executive Pearl-Aurora surfaces
 * and live till discovery from `/api/kcb/location-config`.
 */
export function KcbTillsDashPanel({
    allTenants,
    onSummary,
}: {
    allTenants: any[];
    onSummary?: (summary: KcbSummary) => void;
}) {
    const router = useRouter();
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [filterUnit, setFilterUnit] = useState('');
    const [filterTenant, setFilterTenant] = useState('');
    const [tills, setTills] = useState<TillInfo[]>([]);
    const [loading, setLoading] = useState(false);

    const unitOptions = useMemo(() => {
        const seen = new Set<string>();
        const opts: { id: number; name: string }[] = [];
        for (const t of allTenants) {
            const uid = t.unit_id;
            const uname = t.arms_units?.unit_name || '';
            const loc = t.arms_locations?.location_name || t.arms_units?.arms_locations?.location_name || '';
            if (uid && !seen.has(String(uid))) {
                seen.add(String(uid));
                opts.push({ id: uid, name: loc ? `${loc} – ${uname}` : uname });
            }
        }
        return opts.sort((a, b) => a.name.localeCompare(b.name));
    }, [allTenants]);

    const tenantOptions = useMemo(() => {
        return allTenants
            .filter((t) => t.tenant_name)
            .map((t) => ({ id: t.tenant_id, name: t.tenant_name }))
            .sort((a, b) => a.name.localeCompare(b.name));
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

    const inputCls =
        'w-full px-3 py-1.5 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none';

    const GRADIENTS = [
        { bg: 'linear-gradient(135deg,#047857 0%,#059669 48%,#10b981 100%)', shadow: 'rgba(5,150,105,0.35)' },
        { bg: 'linear-gradient(135deg,#1d4ed8 0%,#2563eb 48%,#3b82f6 100%)', shadow: 'rgba(37,99,235,0.35)' },
        { bg: 'linear-gradient(135deg,#6d28d9 0%,#7c3aed 48%,#8b5cf6 100%)', shadow: 'rgba(124,58,237,0.35)' },
        { bg: 'linear-gradient(135deg,#d97706 0%,#f59e0b 48%,#fbbf24 100%)', shadow: 'rgba(217,119,6,0.35)' },
    ];

    return (
        <div className="bg-white/90 backdrop-blur-xl border border-white/95 rounded-[22px] shadow-[0_6px_28px_rgba(20,50,120,0.06)] overflow-hidden">
            {/* Aurora Royal-Navy Till Header */}
            <div
                className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10"
                style={{ background: 'linear-gradient(135deg, #041d29 0%, #071b45 48%, #047857 100%)' }}
            >
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-emerald-300">
                        <LuCreditCard size={16} />
                    </div>
                    <div>
                        <p className="text-white font-black text-xs sm:text-sm tracking-tight">
                            KCB BUNI TILL PERFORMANCE
                        </p>
                        <p className="text-emerald-200/90 text-[10px] font-medium">
                            {tills.length > 0
                                ? `${tills.length} configured till${tills.length > 1 ? 's' : ''} · live collection telemetry`
                                : 'Discovering till configuration…'}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={fetchTotals}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-[10.5px] font-bold text-white transition"
                    title="Refresh till totals"
                >
                    <LuRefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                    <span>{loading ? 'Syncing…' : 'Sync Tills'}</span>
                </button>
            </div>

            {/* Filter Bar */}
            <div className="px-4 py-3 border-b border-slate-100 bg-[#f8faff]/70">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 mb-1 block">
                            From Date
                        </label>
                        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 mb-1 block">
                            To Date
                        </label>
                        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 mb-1 block">
                            Unit
                        </label>
                        <select
                            value={filterUnit}
                            onChange={(e) => {
                                setFilterUnit(e.target.value);
                                setFilterTenant('');
                            }}
                            className={inputCls}
                        >
                            <option value="">All Units</option>
                            {unitOptions.map((u) => (
                                <option key={u.id} value={u.id}>
                                    {u.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 mb-1 block">
                            Tenant
                        </label>
                        <select
                            value={filterTenant}
                            onChange={(e) => {
                                setFilterTenant(e.target.value);
                                setFilterUnit('');
                            }}
                            className={inputCls}
                        >
                            <option value="">All Tenants</option>
                            {tenantOptions.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                {(dateFrom || dateTo || filterUnit || filterTenant) && (
                    <button
                        type="button"
                        onClick={() => {
                            setDateFrom('');
                            setDateTo('');
                            setFilterUnit('');
                            setFilterTenant('');
                        }}
                        className="mt-2 text-[10.5px] font-bold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 transition"
                    >
                        <LuX size={12} /> Clear till filters
                    </button>
                )}
            </div>

            {/* Till Cards */}
            <div
                className={`p-4 grid gap-3 ${
                    tills.length === 1
                        ? 'grid-cols-1 max-w-sm'
                        : tills.length >= 3
                          ? 'grid-cols-1 sm:grid-cols-3'
                          : 'grid-cols-1 sm:grid-cols-2'
                }`}
            >
                {tills.length === 0 && !loading && (
                    <p className="text-slate-400 text-xs text-center py-4 col-span-full">
                        No KCB tills configured yet. Go to <strong>Settings → KCB Buni Tills</strong> to configure.
                    </p>
                )}
                {tills.map((till, idx) => {
                    const g = GRADIENTS[idx % GRADIENTS.length];
                    return (
                        <div
                            key={till.accountNumber}
                            onClick={() => router.push(`/dashboard/kcb-transactions?till=${till.accountNumber}`)}
                            className="relative overflow-hidden rounded-[18px] p-4 cursor-pointer hover:-translate-y-0.5 transition-all duration-200 group"
                            style={{ background: g.bg, boxShadow: `0 10px 24px -8px ${g.shadow}` }}
                        >
                            <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-white/15 group-hover:scale-125 transition-transform duration-500" />
                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-2">
                                    <div>
                                        <p className="text-white font-black text-xs tracking-wider uppercase leading-none">
                                            KCB Till {idx + 1}
                                        </p>
                                        <p className="text-white/80 text-[10px] font-mono mt-0.5">{till.accountNumber}</p>
                                    </div>
                                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[9.5px] font-black">
                                        {till.txnCount} txns
                                    </span>
                                </div>

                                <p className={`text-white font-black text-xl font-mono tracking-tight ${loading ? 'opacity-50' : ''}`}>
                                    {fmtKES(till.totalAmount)}
                                </p>
                            </div>

                            <div className="relative z-10 mt-3 pt-2 border-t border-white/25 flex items-center justify-between gap-2 text-[10px] text-white/90 font-bold">
                                <span className="uppercase tracking-wider truncate">{till.locations.join(' · ')}</span>
                                <span className="inline-flex items-center gap-0.5 flex-shrink-0">
                                    View <LuArrowRight size={11} />
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
