'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import { getLocations } from '@/lib/supabase';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import AddChargeModal from '@/components/AddChargeModal';
import {
    LuArrowDownRight,
    LuArrowUpRight,
    LuBuilding2,
    LuCalendar,
    LuCheck,
    LuDollarSign,
    LuFileWarning,
    LuPlus,
    LuRefreshCw,
    LuRotateCcw,
    LuSearch,
    LuShield,
    LuSlidersHorizontal,
    LuTrash2,
    LuTriangleAlert,
    LuUsers,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';

type MainTab = 'adjustments' | 'penalties' | 'orphans';
type AdjFilter = 'all' | 'positive' | 'credit';
type PenFilter = 'all' | 'Active' | 'Waived' | 'Paid' | 'adjusted';

interface PendingConfirmAction {
    kind: 'revert_adjustment' | 'revert_all_adjustments' | 'revert_bill_snippet' | 'revert_penalty_status' | 'delete_penalty';
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'emerald' | 'rose' | 'indigo' | 'amber';
    payload: Record<string, any>;
    showResyncToggle?: boolean;
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

const CATEGORY_BADGE: Record<string, string> = {
    Credit: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Balance Adjustment': 'bg-amber-50 text-amber-800 border-amber-200',
    Water: 'bg-sky-50 text-sky-700 border-sky-200',
    Electricity: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    Garbage: 'bg-slate-100 text-slate-700 border-slate-200',
    Repairs: 'bg-rose-50 text-rose-700 border-rose-200',
    Roommate: 'bg-purple-50 text-purple-700 border-purple-200',
};

const monthLabel = (m: string) => {
    if (!m || m === 'all') return 'All Active Cycles';
    try {
        return new Date(`${m}-02`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
    } catch {
        return m;
    }
};

export default function AdjustmentsPage() {
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [mainTab, setMainTab] = useState<MainTab>('adjustments');
    const [adjFilter, setAdjFilter] = useState<AdjFilter>('all');
    const [penFilter, setPenFilter] = useState<PenFilter>('all');

    const [filterMonth, setFilterMonth] = useState<string>('all');
    const [filterLocation, setFilterLocation] = useState<string>('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);

    const [adjustments, setAdjustments] = useState<any[]>([]);
    const [orphanedBills, setOrphanedBills] = useState<any[]>([]);
    const [penalties, setPenalties] = useState<any[]>([]);
    const [tenantsList, setTenantsList] = useState<any[]>([]);
    const [allLocations, setAllLocations] = useState<any[]>([]);
    const [currentMonth, setCurrentMonth] = useState<string>('2026-12');
    const [summary, setSummary] = useState<any>({
        total_adjustments_count: 0,
        orphaned_bill_count: 0,
        total_added_charges: 0,
        total_credits_deducted: 0,
        net_adjustment_delta: 0,
        tenants_with_adjustments: 0,
        active_penalties_count: 0,
        active_penalties_amount: 0,
        waived_penalties_count: 0,
        waived_penalties_amount: 0,
        paid_penalties_count: 0,
        paid_penalties_amount: 0,
    });

    const [showNewModal, setShowNewModal] = useState(false);
    const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
    const [resyncAfterRevert, setResyncAfterRevert] = useState(true);
    const [waiveNoteInput, setWaiveNoteInput] = useState('');

    useGlobalSearchSync((q) => {
        setSearch(q);
        setPage(1);
    });

    const loadData = useCallback(
        async (quiet = false) => {
            if (!quiet) setLoading(true);
            topProgress.start();
            try {
                const params = new URLSearchParams();
                if (filterLocation) params.set('locationId', filterLocation);
                if (filterMonth) params.set('month', filterMonth);

                const [res, locs] = await Promise.all([
                    fetch(`/api/adjustments?${params.toString()}`),
                    getLocations().catch(() => []),
                ]);
                const data = await res.json();
                if (!res.ok || data.error) throw new Error(data.error || 'Failed to load adjustments ledger');

                setAdjustments(data.adjustments || []);
                setOrphanedBills(data.orphaned_bill_adjustments || []);
                setPenalties(data.penalties || []);
                setTenantsList(data.tenants || []);
                if (data.current_month) setCurrentMonth(data.current_month);
                if (data.summary) setSummary(data.summary);
                setAllLocations(locs || []);
            } catch (err: any) {
                toast.error(err.message || 'Failed to fetch adjustments');
            } finally {
                topProgress.done();
                setLoading(false);
            }
        },
        [filterLocation, filterMonth]
    );

    useEffect(() => {
        const savedLoc = localStorage.getItem('arms_location');
        if (savedLoc && savedLoc !== 'all') {
            setFilterLocation(savedLoc);
        }
        const handleLocChange = (e: any) => {
            const loc = e.detail?.locationId;
            setFilterLocation(loc && loc !== 'all' ? String(loc) : '');
            setPage(1);
        };
        window.addEventListener('arms-location-change', handleLocChange);
        return () => window.removeEventListener('arms-location-change', handleLocChange);
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const monthSelectOptions: AuroraSelectOption[] = useMemo(() => {
        const opts: AuroraSelectOption[] = [
            { value: 'all', label: 'All Cycles (Full History)', badge: 'All', badgeTone: 'blue' },
        ];
        const [cy, cm] = currentMonth.split('-').map(Number);
        for (let i = 0; i < 12; i++) {
            const d = new Date(cy, cm - 1 - i, 1);
            const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            opts.push({
                value: val,
                label: monthLabel(val),
                badge: val === currentMonth ? 'CURRENT' : undefined,
                badgeTone: 'emerald',
            });
        }
        return opts;
    }, [currentMonth]);

    const locationOptions: AuroraSelectOption[] = useMemo(
        () => [
            { value: '', label: 'All Estates', badge: String(allLocations.length), badgeTone: 'blue' },
            ...allLocations.map((loc: any) => ({
                value: String(loc.location_id),
                label: loc.location_name,
            })),
        ],
        [allLocations]
    );

    const filteredAdjustments = useMemo(() => {
        const q = search.trim().toLowerCase();
        return adjustments.filter((row) => {
            if (adjFilter === 'positive' && !row.is_positive) return false;
            if (adjFilter === 'credit' && row.is_positive) return false;
            if (!q) return true;
            return (
                row.tenant_name.toLowerCase().includes(q) ||
                row.unit_name.toLowerCase().includes(q) ||
                row.location_name.toLowerCase().includes(q) ||
                row.phone.toLowerCase().includes(q) ||
                row.category.toLowerCase().includes(q) ||
                row.description.toLowerCase().includes(q) ||
                row.billing_month.includes(q)
            );
        });
    }, [adjustments, adjFilter, search]);

    const filteredPenalties = useMemo(() => {
        const q = search.trim().toLowerCase();
        return penalties.filter((row) => {
            if (penFilter === 'adjusted' && !row.has_adjustments) return false;
            if (penFilter !== 'all' && penFilter !== 'adjusted' && row.status !== penFilter) return false;
            if (!q) return true;
            return (
                row.tenant_name.toLowerCase().includes(q) ||
                row.unit_name.toLowerCase().includes(q) ||
                row.location_name.toLowerCase().includes(q) ||
                row.phone.toLowerCase().includes(q) ||
                row.billing_month.includes(q) ||
                (row.reason || '').toLowerCase().includes(q)
            );
        });
    }, [penalties, penFilter, search]);

    const filteredOrphans = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return orphanedBills;
        return orphanedBills.filter(
            (row) =>
                row.tenant_name.toLowerCase().includes(q) ||
                row.unit_name.toLowerCase().includes(q) ||
                row.location_name.toLowerCase().includes(q) ||
                row.description.toLowerCase().includes(q)
        );
    }, [orphanedBills, search]);

    const activeDataset =
        mainTab === 'adjustments'
            ? filteredAdjustments
            : mainTab === 'penalties'
            ? filteredPenalties
            : filteredOrphans;

    const totalPages = Math.max(1, Math.ceil(activeDataset.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const pagedRows = activeDataset.slice((safePage - 1) * pageSize, safePage * pageSize);

    const executeConfirmedAction = async () => {
        if (!confirmAction) return;
        const { kind, payload } = confirmAction;
        setBusyId('confirm-modal');
        try {
            const finalPayload = {
                action: kind,
                ...payload,
                resyncPenalties: confirmAction.showResyncToggle ? resyncAfterRevert : undefined,
                reason:
                    kind === 'revert_penalty_status' && payload.toStatus === 'Waived'
                        ? waiveNoteInput.trim() || 'Waived from Adjustments & Penalties Control'
                        : payload.reason,
            };
            const res = await fetch('/api/adjustments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(finalPayload),
            });
            const json = await res.json();
            if (!res.ok || json.error) throw new Error(json.error || 'Revert action failed');

            toast.success(json.message || 'Action completed cleanly.');
            setConfirmAction(null);
            setWaiveNoteInput('');
            await loadData(true);
        } catch (err: any) {
            toast.error(err.message || 'Action failed');
        } finally {
            setBusyId(null);
        }
    };

    const handleQuickResyncPenalty = async (tenantId: number, month: string, tenantName: string) => {
        const key = `sync-${tenantId}-${month}`;
        setBusyId(key);
        try {
            const res = await fetch('/api/adjustments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'resync_tenant_penalty', tenantId, month }),
            });
            const json = await res.json();
            if (!res.ok || json.error) throw new Error(json.error || 'Sync failed');
            toast.success(`Re-evaluated ${month} late fee for ${tenantName}`);
            await loadData(true);
        } catch (err: any) {
            toast.error(err.message || 'Sync failed');
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-5 pb-16 font-sans text-slate-800">
            {/* ══════════════════════════════════════════════════════════════════
                1. EXECUTIVE PEARL-AURORA HEADER
            ══════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #4f46e5 52%, #059669 100%)' }}
                    >
                        <LuRotateCcw size={22} className="text-amber-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
                                Rent Adjustments &amp; Penalty Revert Center
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                ATOMIC LEDGER &amp; REVERT
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            Inspect every balance adjustment &amp; utility charge, safely revert errors across bills &amp; tenants, and restore or waive 10% late penalties cleanly.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(true)}
                        disabled={loading}
                        title="Refresh ledger"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-2xs disabled:opacity-60"
                    >
                        <LuRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                    </button>

                    <Link
                        href="/dashboard/penalties"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-black text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition"
                    >
                        <LuZap size={13} />
                        <span>Penalties Hub</span>
                    </Link>

                    <Link
                        href="/dashboard/payments"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition"
                    >
                        <LuWallet size={13} />
                        <span>Payments</span>
                    </Link>

                    <button
                        type="button"
                        onClick={() => setShowNewModal(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.28)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #1d4ed8 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        <LuPlus size={14} />
                        <span>New Adjustment</span>
                    </button>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                2. 6 SYMMETRICAL PEARL-AURORA 3D ORB KPI CARDS
            ══════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
                <UltraHeroCard
                    variant="amber"
                    icon={<LuSlidersHorizontal size={18} />}
                    value={String(summary.total_adjustments_count)}
                    label="Logged Adjustments"
                    sublabel={`${summary.tenants_with_adjustments} tenants affected`}
                    badge="Ledger"
                    onClick={() => {
                        setMainTab('adjustments');
                        setAdjFilter('all');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="blue"
                    icon={<LuArrowUpRight size={18} />}
                    value={`+${fmt(summary.total_added_charges)}`}
                    label="Added Charges (+)"
                    sublabel="Water, repairs & extra fees"
                    badge="Debit"
                    onClick={() => {
                        setMainTab('adjustments');
                        setAdjFilter('positive');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuArrowDownRight size={18} />}
                    value={`-${fmt(summary.total_credits_deducted)}`}
                    label="Credits / Waivers (-)"
                    sublabel="Balance deductions applied"
                    badge="Credit"
                    onClick={() => {
                        setMainTab('adjustments');
                        setAdjFilter('credit');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuDollarSign size={18} />}
                    value={`${summary.net_adjustment_delta >= 0 ? '+' : '-'}${fmt(Math.abs(summary.net_adjustment_delta))}`}
                    label="Net Ledger Impact"
                    sublabel="Charges minus reductions"
                    badge="Net"
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuZap size={18} />}
                    value={fmt(summary.active_penalties_amount)}
                    label={`Active 10% Penalties (${summary.active_penalties_count})`}
                    sublabel="Uncapped active late fees"
                    badge="Active"
                    pulse={summary.active_penalties_count > 0}
                    onClick={() => {
                        setMainTab('penalties');
                        setPenFilter('Active');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuShield size={18} />}
                    value={`${summary.waived_penalties_count} / ${summary.paid_penalties_count}`}
                    label="Waived / Paid Fees"
                    sublabel={`${fmt(summary.waived_penalties_amount)} waived · ${fmt(summary.paid_penalties_amount)} paid`}
                    badge="History"
                    onClick={() => {
                        setMainTab('penalties');
                        setPenFilter('Waived');
                        setPage(1);
                    }}
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                3. FILTER BAR & MAIN PEARL-AURORA CONTROL SURFACE
            ══════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.09)] overflow-hidden">
                {/* Top Toolbar: Main Tabs + Month + Estate + Search */}
                <div className="px-4 py-3.5 border-b border-slate-100 bg-gradient-to-r from-[#f8faff] via-white to-[#ecfdf5]/60 flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-1.5 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/80 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                setMainTab('adjustments');
                                setPage(1);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                                mainTab === 'adjustments'
                                    ? 'bg-gradient-to-r from-[#0f172a] to-indigo-700 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                            }`}
                        >
                            <LuSlidersHorizontal size={13} />
                            <span>Adjustments &amp; Revert</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black ${
                                    mainTab === 'adjustments'
                                        ? 'bg-white/20 text-white'
                                        : 'bg-white text-slate-700 border border-slate-200'
                                }`}
                            >
                                {adjustments.length}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setMainTab('penalties');
                                setPage(1);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                                mainTab === 'penalties'
                                    ? 'bg-gradient-to-r from-rose-600 to-amber-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                            }`}
                        >
                            <LuZap size={13} />
                            <span>Penalties Revert &amp; Audit</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black ${
                                    mainTab === 'penalties'
                                        ? 'bg-white/20 text-white'
                                        : 'bg-white text-slate-700 border border-slate-200'
                                }`}
                            >
                                {penalties.length}
                            </span>
                        </button>

                        {orphanedBills.length > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setMainTab('orphans');
                                    setPage(1);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                                    mainTab === 'orphans'
                                        ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-xs'
                                        : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                                }`}
                            >
                                <LuFileWarning size={13} />
                                <span>Orphan Bill Notes</span>
                                <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-black bg-white text-amber-800 border border-amber-300">
                                    {orphanedBills.length}
                                </span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap flex-1 justify-end min-w-[260px]">
                        <div className="w-[175px]">
                            <AuroraSelect
                                value={filterMonth}
                                onChange={(val) => {
                                    setFilterMonth(val);
                                    setPage(1);
                                }}
                                options={monthSelectOptions}
                                searchable={false}
                                accentColor="indigo"
                                icon={<LuCalendar size={12} />}
                                iconBgClass="bg-indigo-100 text-indigo-700"
                            />
                        </div>

                        <div className="w-[175px]">
                            <AuroraSelect
                                value={filterLocation}
                                onChange={(val) => {
                                    setFilterLocation(val);
                                    setPage(1);
                                }}
                                options={locationOptions}
                                placeholder="All Estates"
                                accentColor="emerald"
                                icon={<LuBuilding2 size={12} />}
                                iconBgClass="bg-emerald-100 text-emerald-700"
                            />
                        </div>

                        <div className="relative w-full sm:w-[230px]">
                            <LuSearch
                                size={13}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="Search tenant, unit, note..."
                                className="w-full pl-8 pr-7 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        setPage(1);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                >
                                    <LuX size={13} />
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Sub-Filter Bar */}
                <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between flex-wrap gap-2">
                    {mainTab === 'adjustments' ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {(
                                [
                                    { key: 'all', label: 'All Adjustments', count: adjustments.length },
                                    {
                                        key: 'credit',
                                        label: 'Credits / Reductions (-)',
                                        count: adjustments.filter((a) => !a.is_positive).length,
                                    },
                                    {
                                        key: 'positive',
                                        label: 'Added Charges (+)',
                                        count: adjustments.filter((a) => a.is_positive).length,
                                    },
                                ] as const
                            ).map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    onClick={() => {
                                        setAdjFilter(t.key);
                                        setPage(1);
                                    }}
                                    className={`px-3 py-1 rounded-full text-[11px] font-black border transition ${
                                        adjFilter === t.key
                                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    {t.label} ({t.count})
                                </button>
                            ))}
                        </div>
                    ) : mainTab === 'penalties' ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {(
                                [
                                    { key: 'all', label: 'All Penalties', count: penalties.length },
                                    {
                                        key: 'Active',
                                        label: 'Active',
                                        count: penalties.filter((p) => p.status === 'Active').length,
                                    },
                                    {
                                        key: 'Waived',
                                        label: 'Waived (Revertable)',
                                        count: penalties.filter((p) => p.status === 'Waived').length,
                                    },
                                    {
                                        key: 'Paid',
                                        label: 'Paid',
                                        count: penalties.filter((p) => p.status === 'Paid').length,
                                    },
                                    {
                                        key: 'adjusted',
                                        label: 'With Rent Adjustments',
                                        count: penalties.filter((p) => p.has_adjustments).length,
                                    },
                                ] as const
                            ).map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    onClick={() => {
                                        setPenFilter(t.key);
                                        setPage(1);
                                    }}
                                    className={`px-3 py-1 rounded-full text-[11px] font-black border transition ${
                                        penFilter === t.key
                                            ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    {t.label} ({t.count})
                                </button>
                            ))}
                        </div>
                    ) : (
                        <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                            <LuTriangleAlert size={13} />
                            <span>These bills carry adjustment snippets without a matching tenant tag and can be safely cleaned below.</span>
                        </p>
                    )}

                    <div className="flex items-center gap-2 ml-auto">
                        <span className="text-[11px] font-bold text-slate-400">
                            Showing {pagedRows.length} of {activeDataset.length}
                        </span>
                        <div className="w-[116px]">
                            <AuroraSelect
                                value={String(pageSize)}
                                onChange={(v) => {
                                    setPageSize(Number(v) || 25);
                                    setPage(1);
                                }}
                                searchable={false}
                                accentColor="indigo"
                                options={[
                                    { value: '15', label: '15 / page' },
                                    { value: '25', label: '25 / page', badge: 'Crisp', badgeTone: 'blue' },
                                    { value: '50', label: '50 / page' },
                                    { value: '100', label: '100 / page' },
                                ]}
                            />
                        </div>
                    </div>
                </div>

                {/* ── TAB 1 TABLE: ADJUSTMENTS LEDGER & REVERT ── */}
                {loading ? (
                    <div className="p-12 flex flex-col items-center justify-center gap-2.5 text-slate-500 text-xs font-bold">
                        <LuRefreshCw size={22} className="animate-spin text-indigo-600" />
                        <span>Auditing tenant adjustments &amp; penalties ledger…</span>
                    </div>
                ) : mainTab === 'adjustments' ? (
                    pagedRows.length === 0 ? (
                        <div className="p-12 text-center">
                            <p className="text-sm font-black text-slate-700">No rent adjustments found for this filter</p>
                            <p className="text-xs text-slate-400 mt-1">
                                Every `[ADJUSTMENT:]` charge or balance deduction applied via Pay Rent or Billing appears here with 1-click revert.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="py-2.5 px-4">Tenant &amp; Unit</th>
                                        <th className="py-2.5 px-3">Category &amp; Audit Note</th>
                                        <th className="py-2.5 px-3">Month &amp; Bill Ledger</th>
                                        <th className="py-2.5 px-3 text-right">Adjustment</th>
                                        <th className="py-2.5 px-3 text-right">Tenant Arrears &amp; 10% Fee</th>
                                        <th className="py-2.5 px-4 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {pagedRows.map((row) => {
                                        const catCls =
                                            CATEGORY_BADGE[row.category] ||
                                            (row.is_positive
                                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200');
                                        return (
                                            <tr key={row.id} className="hover:bg-blue-50/35 transition-colors">
                                                <td className="py-2.5 px-4 align-middle">
                                                    <div className="font-black text-slate-900 leading-tight flex items-center gap-1.5 flex-wrap">
                                                        <span>{row.tenant_name}</span>
                                                        {row.total_adj_count_for_tenant > 1 && (
                                                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                                                                {row.total_adj_count_for_tenant} tags
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                                                        {row.unit_name} · {row.location_name} · {row.phone || 'No phone'}
                                                    </div>
                                                </td>

                                                <td className="py-2.5 px-3 align-middle max-w-[260px]">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black border ${catCls}`}>
                                                        {row.category}
                                                    </span>
                                                    <p className="text-[11px] font-semibold text-slate-700 mt-1 truncate" title={row.description}>
                                                        {row.description}
                                                    </p>
                                                </td>

                                                <td className="py-2.5 px-3 align-middle">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-black text-slate-800">{row.billing_month}</span>
                                                        <span
                                                            className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                                                                row.bill_status === 'Paid'
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : row.bill_status === 'Partial'
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                            }`}
                                                        >
                                                            {row.bill_status}
                                                        </span>
                                                    </div>
                                                    <div className="text-[10.5px] text-slate-500 font-medium mt-0.5">
                                                        Rent {fmt(row.bill_rent_amount)} · Paid {fmt(row.bill_amount_paid)} · Bal{' '}
                                                        <b className="text-slate-800">
                                                            {row.bill_balance !== null ? fmt(row.bill_balance) : 'Unbilled'}
                                                        </b>
                                                    </div>
                                                </td>

                                                <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border ${
                                                            row.is_positive
                                                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        }`}
                                                    >
                                                        {row.is_positive ? '+' : '-'}
                                                        {fmt(Math.abs(row.amount))}
                                                    </span>
                                                </td>

                                                <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                                                    <div className="font-black text-slate-900">
                                                        {fmt(row.tenant_balance)}
                                                    </div>
                                                    {row.active_penalty_for_month > 0 ? (
                                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9.5px] font-black mt-0.5">
                                                            ⚡ +{fmt(row.active_penalty_for_month)} 10% fee
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400 font-medium">
                                                            Base {fmt(row.base_monthly_rent)}
                                                        </span>
                                                    )}
                                                </td>

                                                <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1.5 justify-end">
                                                        <button
                                                            type="button"
                                                            disabled={busyId !== null}
                                                            onClick={() => {
                                                                setResyncAfterRevert(true);
                                                                setConfirmAction({
                                                                    kind: 'revert_adjustment',
                                                                    title: `Revert Adjustment for ${row.tenant_name}?`,
                                                                    description: `Reverting "${row.category}: ${row.description}" (${row.is_positive ? '+' : '-'}${fmt(
                                                                        Math.abs(row.amount)
                                                                    )}) will restore the ${row.billing_month} bill ledger and recalculate ${row.tenant_name}'s total balance cleanly.`,
                                                                    confirmLabel: 'Revert Adjustment Now',
                                                                    tone: 'indigo',
                                                                    showResyncToggle: true,
                                                                    payload: {
                                                                        tenantId: row.tenant_id,
                                                                        rawTag: row.raw_tag,
                                                                    },
                                                                });
                                                            }}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-[11px] font-black shadow-2xs transition disabled:opacity-50"
                                                        >
                                                            <LuRotateCcw size={12} />
                                                            <span>Revert</span>
                                                        </button>

                                                        {row.total_adj_count_for_tenant > 1 && (
                                                            <button
                                                                type="button"
                                                                disabled={busyId !== null}
                                                                onClick={() => {
                                                                    setResyncAfterRevert(true);
                                                                    setConfirmAction({
                                                                        kind: 'revert_all_adjustments',
                                                                        title: `Revert ALL ${row.total_adj_count_for_tenant} Adjustments?`,
                                                                        description: `This will unwind all ${row.total_adj_count_for_tenant} adjustment tags on ${row.tenant_name} (${row.unit_name}) back to clean rent billing totals.`,
                                                                        confirmLabel: `Revert All (${row.total_adj_count_for_tenant})`,
                                                                        tone: 'rose',
                                                                        showResyncToggle: true,
                                                                        payload: { tenantId: row.tenant_id },
                                                                    });
                                                                }}
                                                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-black transition disabled:opacity-50"
                                                                title="Revert every adjustment on this tenant"
                                                            >
                                                                All ({row.total_adj_count_for_tenant})
                                                            </button>
                                                        )}

                                                        {row.billing_month >= '2026-12' && (
                                                            <button
                                                                type="button"
                                                                disabled={busyId !== null}
                                                                onClick={() =>
                                                                    handleQuickResyncPenalty(
                                                                        row.tenant_id,
                                                                        row.billing_month,
                                                                        row.tenant_name
                                                                    )
                                                                }
                                                                className="p-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition disabled:opacity-50"
                                                                title={`Re-check 10% late penalty for ${row.billing_month}`}
                                                            >
                                                                <LuZap size={13} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )
                ) : mainTab === 'penalties' ? (
                    /* ── TAB 2 TABLE: PENALTIES REVERT & AUDIT ── */
                    pagedRows.length === 0 ? (
                        <div className="p-12 text-center">
                            <p className="text-sm font-black text-slate-700">No penalty records match this filter</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="py-2.5 px-4">Tenant &amp; Unit</th>
                                        <th className="py-2.5 px-3">Cycle &amp; Reason</th>
                                        <th className="py-2.5 px-3">Bill Status</th>
                                        <th className="py-2.5 px-3 text-right">10% Penalty</th>
                                        <th className="py-2.5 px-3 text-center">Status</th>
                                        <th className="py-2.5 px-4 text-right">Revert &amp; Control Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {pagedRows.map((p) => (
                                        <tr key={p.penalty_id} className="hover:bg-rose-50/30 transition-colors">
                                            <td className="py-2.5 px-4 align-middle">
                                                <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                                                    <span>{p.tenant_name}</span>
                                                    {p.has_adjustments && (
                                                        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                            Adjusted ({p.adjustments_count})
                                                        </span>
                                                    )}
                                                    {p.move_in_exempt && (
                                                        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-50 text-amber-800 border border-amber-200">
                                                            Move-in 6th+ Exempt
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                                                    {p.unit_name} · {p.location_name} · {p.phone || '—'}
                                                </div>
                                            </td>

                                            <td className="py-2.5 px-3 align-middle max-w-[260px]">
                                                <div className="font-black text-slate-800">
                                                    {p.billing_month} · <span className="text-slate-500 font-semibold">{p.penalty_date}</span>
                                                </div>
                                                <p className="text-[10.5px] text-slate-500 truncate mt-0.5" title={p.waive_reason || p.reason}>
                                                    {p.status === 'Waived' && p.waive_reason ? `Waive reason: ${p.waive_reason}` : p.reason}
                                                </p>
                                            </td>

                                            <td className="py-2.5 px-3 align-middle">
                                                <div className="text-[11px] font-bold text-slate-700">
                                                    Rent {fmt(p.bill_rent_amount)} · Paid {fmt(p.bill_amount_paid)}
                                                </div>
                                                <div className="text-[10.5px] text-slate-500">
                                                    Bill Bal:{' '}
                                                    <b className="text-slate-800">
                                                        {p.bill_balance !== null ? fmt(p.bill_balance) : 'Unbilled'}
                                                    </b>{' '}
                                                    ({p.bill_status})
                                                </div>
                                            </td>

                                            <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                                                <span className="font-black text-slate-900 text-xs">{fmt(p.amount)}</span>
                                            </td>

                                            <td className="py-2.5 px-3 align-middle text-center">
                                                <span
                                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                                        p.status === 'Active'
                                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                            : p.status === 'Paid'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : 'bg-slate-100 text-slate-700 border-slate-300'
                                                    }`}
                                                >
                                                    {p.status}
                                                </span>
                                            </td>

                                            <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5 justify-end">
                                                    {p.status !== 'Active' ? (
                                                        <button
                                                            type="button"
                                                            disabled={busyId !== null}
                                                            onClick={() =>
                                                                setConfirmAction({
                                                                    kind: 'revert_penalty_status',
                                                                    title: `Restore Penalty #${p.penalty_id} to Active?`,
                                                                    description: `This reverses the "${p.status}" state on ${p.tenant_name}'s ${p.billing_month} 10% late fee (${fmt(
                                                                        p.amount
                                                                    )}) back to Active due.`,
                                                                    confirmLabel: 'Revert to Active',
                                                                    tone: 'emerald',
                                                                    payload: { penaltyId: p.penalty_id, toStatus: 'Active' },
                                                                })
                                                            }
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[11px] font-black shadow-2xs transition disabled:opacity-50"
                                                        >
                                                            <LuRotateCcw size={12} />
                                                            <span>Revert to Active</span>
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled={busyId !== null}
                                                            onClick={() => {
                                                                setWaiveNoteInput('');
                                                                setConfirmAction({
                                                                    kind: 'revert_penalty_status',
                                                                    title: `Waive 10% Penalty for ${p.tenant_name}?`,
                                                                    description: `Marks the ${p.billing_month} penalty (${fmt(
                                                                        p.amount
                                                                    )}) as Waived (you can revert it back to Active anytime here).`,
                                                                    confirmLabel: 'Waive Penalty',
                                                                    tone: 'amber',
                                                                    payload: { penaltyId: p.penalty_id, toStatus: 'Waived' },
                                                                });
                                                            }}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black transition disabled:opacity-50"
                                                        >
                                                            <LuShield size={12} />
                                                            <span>Waive</span>
                                                        </button>
                                                    )}

                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() =>
                                                            handleQuickResyncPenalty(
                                                                p.tenant_id,
                                                                p.billing_month,
                                                                p.tenant_name
                                                            )
                                                        }
                                                        className="p-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition disabled:opacity-50"
                                                        title="Re-audit payment dates against 5th midnight cutoff"
                                                    >
                                                        <LuRefreshCw size={13} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() =>
                                                            setConfirmAction({
                                                                kind: 'delete_penalty',
                                                                title: `Delete Penalty #${p.penalty_id}?`,
                                                                description: `Permanently deletes this ${p.billing_month} penalty row (${fmt(
                                                                    p.amount
                                                                )}) for ${p.tenant_name}. Note: if rent was unpaid after the 5th, an auto-sync will regenerate it unless Waived instead.`,
                                                                confirmLabel: 'Delete Permanently',
                                                                tone: 'rose',
                                                                payload: { penaltyId: p.penalty_id },
                                                            })
                                                        }
                                                        className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition disabled:opacity-50"
                                                        title="Remove penalty record"
                                                    >
                                                        <LuTrash2 size={13} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )
                ) : (
                    /* ── TAB 3 TABLE: ORPHANED BILL NOTE SNIPPETS ── */
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-amber-50/70 border-b border-amber-200/70 text-[10px] font-black uppercase tracking-wider text-amber-900">
                                    <th className="py-2.5 px-4">Tenant &amp; Unit</th>
                                    <th className="py-2.5 px-3">Bill &amp; Snippet</th>
                                    <th className="py-2.5 px-3 text-right">Bill Delta</th>
                                    <th className="py-2.5 px-4 text-right">Restore</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {pagedRows.map((o) => (
                                    <tr key={o.id} className="hover:bg-amber-50/40">
                                        <td className="py-2.5 px-4">
                                            <div className="font-black text-slate-900">{o.tenant_name}</div>
                                            <div className="text-[11px] text-slate-500">
                                                {o.unit_name} · {o.location_name}
                                            </div>
                                        </td>
                                        <td className="py-2.5 px-3">
                                            <div className="font-bold text-slate-800">
                                                {o.billing_month} · Bill #{o.billing_id} ({o.bill_status})
                                            </div>
                                            <div className="text-[11px] text-slate-600">{o.raw_snippet}</div>
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-black">
                                            {o.amount >= 0 ? `+${fmt(o.amount)}` : `-${fmt(Math.abs(o.amount))}`}
                                        </td>
                                        <td className="py-2.5 px-4 text-right">
                                            <button
                                                type="button"
                                                disabled={busyId !== null}
                                                onClick={() => {
                                                    setResyncAfterRevert(true);
                                                    setConfirmAction({
                                                        kind: 'revert_bill_snippet',
                                                        title: `Clean Orphaned Bill Adjustment?`,
                                                        description: `Removes ${o.raw_snippet} from Bill #${o.billing_id} (${o.billing_month}) for ${o.tenant_name} and restores the ledger balance cleanly.`,
                                                        confirmLabel: 'Clean & Restore Bill',
                                                        tone: 'amber',
                                                        showResyncToggle: true,
                                                        payload: {
                                                            tenantId: o.tenant_id,
                                                            billingId: o.billing_id,
                                                            rawSnippet: o.raw_snippet,
                                                            amount: o.amount,
                                                        },
                                                    });
                                                }}
                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
                                            >
                                                <LuRotateCcw size={12} />
                                                <span>Clean &amp; Restore</span>
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {activeDataset.length > 0 && (
                    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/60">
                        <AuroraPagination
                            page={safePage}
                            totalPages={totalPages}
                            totalItems={activeDataset.length}
                            pageSize={pageSize}
                            onPageChange={(p) => setPage(p)}
                        />
                    </div>
                )}
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                4. PEARL-AURORA CONFIRMATION MODAL
            ══════════════════════════════════════════════════════════════════ */}
            {confirmAction && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
                    <div className="bg-white rounded-[24px] border border-white shadow-2xl w-full max-w-md overflow-hidden">
                        <div
                            className="px-5 py-4 text-white flex items-center justify-between"
                            style={{
                                background:
                                    confirmAction.tone === 'rose'
                                        ? 'linear-gradient(120deg, #be123c, #e11d48)'
                                        : confirmAction.tone === 'emerald'
                                        ? 'linear-gradient(120deg, #047857, #10b981)'
                                        : confirmAction.tone === 'amber'
                                        ? 'linear-gradient(120deg, #b45309, #f59e0b)'
                                        : 'linear-gradient(120deg, #1e3a8a, #4f46e5)',
                            }}
                        >
                            <div className="flex items-center gap-2.5">
                                <LuRotateCcw size={18} />
                                <h3 className="text-sm font-black tracking-tight">{confirmAction.title}</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setConfirmAction(null)}
                                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition"
                            >
                                <LuX size={14} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4 text-xs text-slate-700">
                            <p className="leading-relaxed font-medium text-slate-700">{confirmAction.description}</p>

                            {confirmAction.kind === 'revert_penalty_status' &&
                                confirmAction.payload.toStatus === 'Waived' && (
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                                            Waive Reason (Audit Note)
                                        </label>
                                        <input
                                            type="text"
                                            value={waiveNoteInput}
                                            onChange={(e) => setWaiveNoteInput(e.target.value)}
                                            placeholder="e.g. Approved grace extension / cash paid before 5th..."
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
                                        />
                                    </div>
                                )}

                            {confirmAction.showResyncToggle && (
                                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={resyncAfterRevert}
                                        onChange={(e) => setResyncAfterRevert(e.target.checked)}
                                        className="mt-0.5 rounded border-blue-300 text-indigo-600 focus:ring-indigo-500"
                                    />
                                    <span className="text-[11px] font-semibold text-slate-700 leading-snug">
                                        Automatically re-check &amp; sync <b>10% late penalty</b> after reverting this adjustment (restores any Dec fee wrongly erased past the 5th grace cutoff).
                                    </span>
                                </label>
                            )}

                            <div className="flex items-center gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setConfirmAction(null)}
                                    disabled={busyId !== null}
                                    className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-black hover:bg-slate-50 transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={executeConfirmedAction}
                                    disabled={busyId !== null}
                                    className="flex-1 py-2.5 rounded-xl text-white font-black shadow-md transition disabled:opacity-60 flex items-center justify-center gap-1.5"
                                    style={{
                                        background:
                                            confirmAction.tone === 'rose'
                                                ? 'linear-gradient(95deg, #be123c, #e11d48)'
                                                : confirmAction.tone === 'emerald'
                                                ? 'linear-gradient(95deg, #047857, #10b981)'
                                                : confirmAction.tone === 'amber'
                                                ? 'linear-gradient(95deg, #b45309, #f59e0b)'
                                                : 'linear-gradient(95deg, #1d4ed8, #4f46e5)',
                                    }}
                                >
                                    <LuCheck size={14} />
                                    <span>{busyId ? 'Processing…' : confirmAction.confirmLabel}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Add Adjustment Modal */}
            <AddChargeModal
                isOpen={showNewModal}
                onClose={() => setShowNewModal(false)}
                tenants={tenantsList}
                onSuccess={() => loadData(true)}
            />
        </div>
    );
}
