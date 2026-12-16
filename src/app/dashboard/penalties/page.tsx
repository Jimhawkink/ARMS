'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import { getLocations, getSettings, supabase } from '@/lib/supabase';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraPenaltiesDataGrid,
    type PenaltyTabKey,
    type PenaltySortKey,
} from '@/components/penalties/UltraPenaltiesDataGrid';
import {
    exportPenaltiesToExcel,
    exportPenaltiesToPDF,
    type PenaltyExportRow,
} from '@/lib/exportPortfolioDocs';
import type { OrgProfileMeta } from '@/lib/exportTenantsExcel';
import {
    Chart as ChartJS,
    ArcElement,
    Tooltip,
    Legend,
    CategoryScale,
    LinearScale,
    BarElement,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { FiDownload, FiEdit2, FiExternalLink, FiPrinter } from 'react-icons/fi';
import {
    LuBuilding2,
    LuCalendar,
    LuClock,
    LuDollarSign,
    LuFileSpreadsheet,
    LuFileText,
    LuFilter,
    LuRefreshCw,
    LuRotateCcw,
    LuSearch,
    LuShield,
    LuSparkles,
    LuTrendingUp,
    LuTriangleAlert,
    LuX,
    LuZap,
} from 'react-icons/lu';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;
const fmtDate = (d: string) => {
    if (!d) return '—';
    try {
        return new Date(d).toLocaleDateString('en-KE', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });
    } catch {
        return d;
    }
};
const monthLabel = (m: string) => {
    if (!m) return '—';
    try {
        return new Date(`${m}-02`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
    } catch {
        return m;
    }
};
const currentMonth = () => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
};

export default function PenaltiesPage() {
    const router = useRouter();

    const [tenants, setTenants] = useState<any[]>([]);
    const [allLocations, setAllLocations] = useState<any[]>([]);
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});
    const [summary, setSummary] = useState<any>({
        total_tenants_penalized: 0,
        total_penalty_accrued: 0,
        total_rent_owed: 0,
        grand_total_due: 0,
        days_elapsed: 0,
        total_waived_amount: 0,
        total_paid_amount: 0,
        penalty_rate: '10%',
    });

    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [exporting, setExporting] = useState(false);

    // Filters
    const [filterMonth, setFilterMonth] = useState(currentMonth());
    const [filterLocation, setFilterLocation] = useState('');
    const [statusTab, setStatusTab] = useState<PenaltyTabKey>('all');
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState<PenaltySortKey>('due_desc');

    // Selection & Pagination (keeps existing crisp 35-row page density default)
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(35);
    useGlobalSearchSync((q) => { setSearch(q); setPage(1); });

    // Modals
    const [selectedTenantDetails, setSelectedTenantDetails] = useState<any>(null);
    const [waiveModalTenant, setWaiveModalTenant] = useState<any>(null);
    const [waiveReason, setWaiveReason] = useState('');
    const [waiving, setWaiving] = useState(false);

    const [editModalTenant, setEditModalTenant] = useState<any>(null);
    const [editPenaltyAmount, setEditPenaltyAmount] = useState('');
    const [editReason, setEditReason] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    const monthOptions = useMemo(() => {
        const opts = [];
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            opts.push({ val, label: monthLabel(val) });
        }
        return opts;
    }, []);

    const loadData = useCallback(
        async (autoTrigger = false) => {
            if (!autoTrigger) setLoading(true);
            topProgress.start();
            try {
                const params = new URLSearchParams();
                if (filterMonth) params.set('month', filterMonth);
                if (filterLocation) params.set('locationId', filterLocation);

                const [res, locs, settingsRows] = await Promise.all([
                    fetch(`/api/penalties?${params.toString()}`),
                    getLocations().catch(() => []),
                    getSettings().catch(() => []),
                ]);
                if (!res.ok) throw new Error('Failed to load penalties data');
                const data = await res.json();

                setTenants(data.tenants || []);
                if (data.summary) setSummary(data.summary);
                setAllLocations(locs || []);

                const settingsMap: Record<string, string> = {};
                (settingsRows || []).forEach((row: any) => {
                    if (row?.setting_key) settingsMap[row.setting_key] = row.setting_value || '';
                });
                setOrgProfile({
                    companyName: settingsMap.company_name || undefined,
                    phone: settingsMap.company_phone || undefined,
                    email: settingsMap.company_email || undefined,
                    address: settingsMap.company_address || undefined,
                    logoUrl: settingsMap.company_logo_url || undefined,
                });
            } catch (e: any) {
                toast.error(e.message || 'Error loading penalties');
            } finally {
                topProgress.done();
                setLoading(false);
                setSyncing(false);
            }
        },
        [filterMonth, filterLocation]
    );

    // Global location switcher sync + Auto-Generate on Mount (starts 6th)
    useEffect(() => {
        const savedLoc = localStorage.getItem('arms_location');
        if (savedLoc && savedLoc !== 'all') {
            setFilterLocation(savedLoc);
        }

        const today = new Date();
        const day = today.getDate();
        if (day >= 6) {
            setSyncing(true);
            fetch('/api/penalties', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({}),
            })
                .then((r) => r.json())
                .then((res) => {
                    if (res.generated > 0) {
                        toast.success(
                            `⚡ Auto-applied ${res.generated} penalties (10% flat) across unpaid tenants`
                        );
                    }
                })
                .catch(() => {})
                .finally(() => {
                    loadData(true);
                });
        } else {
            loadData();
        }

        const handleLocChange = (e: any) => {
            const nextLoc = e.detail ? String(e.detail) : '';
            setFilterLocation(nextLoc);
            setPage(1);
        };
        window.addEventListener('arms-location-change', handleLocChange);
        return () => window.removeEventListener('arms-location-change', handleLocChange);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // Real-time stream on penalties / payments / billing
    useEffect(() => {
        const channel = supabase
            .channel('penalties-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'arms_penalties' }, () => {
                loadData(true);
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'arms_payments' }, () => {
                loadData(true);
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [loadData]);

    const handleRecalculate = async () => {
        setSyncing(true);
        try {
            const syncRes = await fetch('/api/penalties', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'recalculate_from_rent',
                    month: filterMonth,
                    locationId: filterLocation ? Number(filterLocation) : undefined,
                }),
            }).then((r) => r.json());
            if (syncRes.error) throw new Error(syncRes.error);

            const res = await fetch('/api/penalties', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    locationId: filterLocation ? Number(filterLocation) : undefined,
                }),
            }).then((r) => r.json());

            if (res.error) throw new Error(res.error);
            const updatedN = syncRes.updatedCount || 0;
            toast.success(
                updatedN > 0
                    ? `Synced ${updatedN} penalty record(s) from tenant rent (${filterMonth})!`
                    : `All penalties for ${filterMonth} verified in sync with tenant rent.`
            );
            await loadData();
        } catch (e: any) {
            toast.error(e.message || 'Recalculation error');
        } finally {
            setSyncing(false);
        }
    };

    const openEditPenalty = (t: any) => {
        setEditModalTenant(t);
        setEditPenaltyAmount(
            String(
                t.total_penalty > 0
                    ? t.total_penalty
                    : t.expected_tenant_penalty || Math.round((t.monthly_rent || 0) * 0.1)
            )
        );
        setEditReason('');
    };

    const handleEditPenaltySave = async () => {
        if (!editModalTenant) return;
        const amt = Math.round(Number(editPenaltyAmount));
        if (isNaN(amt) || amt < 0) {
            toast.error('Please enter a valid penalty amount (>= 0)');
            return;
        }
        setSavingEdit(true);
        try {
            const res = await fetch('/api/penalties', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'update_amount',
                    tenantId: editModalTenant.tenant_id,
                    month: filterMonth,
                    amount: amt,
                    reason: editReason.trim() || `Adjusted penalty (${filterMonth})`,
                }),
            }).then((r) => r.json());
            if (res.error) throw new Error(res.error);
            toast.success(`Updated penalty for ${editModalTenant.tenant_name} to ${fmt(amt)}`);
            setEditModalTenant(null);
            await loadData();
        } catch (e: any) {
            toast.error(e.message || 'Failed to update penalty');
        } finally {
            setSavingEdit(false);
        }
    };

    const handleWaiveConfirm = async () => {
        if (!waiveReason.trim()) {
            toast.error('Please enter a reason for waiving');
            return;
        }
        setWaiving(true);
        try {
            const res = await fetch('/api/penalties', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'waive_tenant',
                    tenantId: waiveModalTenant.tenant_id,
                    month: filterMonth,
                    waivedBy: 'Admin',
                    reason: waiveReason,
                }),
            }).then((r) => r.json());

            if (res.error) throw new Error(res.error);
            toast.success(`Waived penalties for ${waiveModalTenant.tenant_name}`);
            setWaiveModalTenant(null);
            setWaiveReason('');
            await loadData();
        } catch (e: any) {
            toast.error(e.message || 'Failed to waive penalty');
        } finally {
            setWaiving(false);
        }
    };

    // Dropdown Options (AuroraSelect)
    const estateOptions = useMemo<AuroraSelectOption[]>(() => {
        const map: Record<string, { id: string; name: string }> = {};
        allLocations.forEach((l: any) => {
            if (l.location_id && l.location_name) {
                map[String(l.location_id)] = { id: String(l.location_id), name: l.location_name };
            }
        });
        tenants.forEach((t) => {
            if (t.location_id && t.location_name) {
                map[String(t.location_id)] = { id: String(t.location_id), name: t.location_name };
            }
        });
        const sorted = Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
        return [
            { value: '', label: `All Estates (${sorted.length})` },
            ...sorted.map((l) => ({ value: l.id, label: l.name })),
        ];
    }, [allLocations, tenants]);

    const monthSelectOptions = useMemo<AuroraSelectOption[]>(
        () => monthOptions.map((m) => ({ value: m.val, label: m.label })),
        [monthOptions]
    );

    const sortSelectOptions: AuroraSelectOption[] = [
        { value: 'due_desc', label: 'Highest Rent + Penalty' },
        { value: 'penalty_desc', label: 'Highest Penalty Fee' },
        { value: 'name_asc', label: 'Tenant Name (A → Z)' },
    ];

    // Base search filtering (independent of status tab)
    const searchFiltered = useMemo(() => {
        if (!search.trim()) return [...tenants];
        const q = search.toLowerCase();
        return tenants.filter(
            (t) =>
                (t.tenant_name || '').toLowerCase().includes(q) ||
                (t.phone || '').toLowerCase().includes(q) ||
                (t.unit_name || '').toLowerCase().includes(q) ||
                (t.location_name || '').toLowerCase().includes(q)
        );
    }, [tenants, search]);

    const tabCounts = useMemo<Record<PenaltyTabKey, number>>(
        () => ({
            all: searchFiltered.length,
            penalized: searchFiltered.filter((t) => t.penalty_days > 0).length,
            paid: searchFiltered.filter((t) => t.paid_amount > 0).length,
            waived: searchFiltered.filter((t) => t.waived_amount > 0).length,
        }),
        [searchFiltered]
    );

    const filteredTenants = useMemo(() => {
        let list = [...searchFiltered];
        if (statusTab === 'penalized') list = list.filter((t) => t.penalty_days > 0);
        else if (statusTab === 'paid') list = list.filter((t) => t.paid_amount > 0);
        else if (statusTab === 'waived') list = list.filter((t) => t.waived_amount > 0);

        if (sortBy === 'due_desc') {
            list.sort((a, b) => b.total_rent_plus_penalty - a.total_rent_plus_penalty);
        } else if (sortBy === 'penalty_desc') {
            list.sort((a, b) => b.total_penalty - a.total_penalty);
        } else {
            list.sort((a, b) => (a.tenant_name || '').localeCompare(b.tenant_name || ''));
        }
        return list;
    }, [searchFiltered, statusTab, sortBy]);

    const totals = useMemo(() => {
        return filteredTenants.reduce(
            (acc, t) => {
                acc.monthly_rent += Number(t.monthly_rent || 0);
                acc.rent_balance += Number(t.rent_balance || 0);
                acc.total_penalty += Number(t.total_penalty || 0);
                acc.total_due += Number(t.total_rent_plus_penalty || 0);
                acc.overall_arrears += Number(t.overall_arrears || 0);
                return acc;
            },
            { monthly_rent: 0, rent_balance: 0, total_penalty: 0, total_due: 0, overall_arrears: 0 }
        );
    }, [filteredTenants]);

    // Estate Exposure Telemetry Chart
    const estateChart = useMemo(() => {
        const byEstate: Record<string, { rent: number; penalty: number }> = {};
        filteredTenants.forEach((t) => {
            const key = t.location_name || 'Main Estate';
            if (!byEstate[key]) byEstate[key] = { rent: 0, penalty: 0 };
            byEstate[key].rent += Number(t.rent_balance || 0);
            byEstate[key].penalty += Number(t.total_penalty || 0);
        });
        const sorted = Object.entries(byEstate)
            .sort((a, b) => b[1].rent + b[1].penalty - (a[1].rent + a[1].penalty))
            .slice(0, 8);
        return {
            labels: sorted.map(([k]) => k),
            rentValues: sorted.map(([, v]) => v.rent),
            penaltyValues: sorted.map(([, v]) => v.penalty),
        };
    }, [filteredTenants]);

    const estateBarData = {
        labels: estateChart.labels.length > 0 ? estateChart.labels : ['No Arrears'],
        datasets: [
            {
                label: 'Unpaid Rent (KES)',
                data: estateChart.rentValues.length > 0 ? estateChart.rentValues : [0],
                backgroundColor: '#2563eb',
                borderRadius: 6,
            },
            {
                label: '10% Late Penalties (KES)',
                data: estateChart.penaltyValues.length > 0 ? estateChart.penaltyValues : [0],
                backgroundColor: '#e11d48',
                borderRadius: 6,
            },
        ],
    };

    const estateBarOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                position: 'top' as const,
                labels: {
                    boxWidth: 10,
                    usePointStyle: true,
                    font: { size: 10, family: 'Inter, sans-serif', weight: '700' },
                },
            },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` ${c.dataset.label}: ${fmt(c.parsed.y || 0)}` },
            },
        },
        scales: {
            y: {
                beginAtZero: true,
                grid: { color: 'rgba(226, 232, 240, 0.7)' },
                ticks: {
                    callback: (v: any) => `${(Number(v) / 1000).toFixed(0)}K`,
                    font: { size: 10, family: 'Inter, sans-serif', weight: '600' },
                    color: '#64748b',
                },
                border: { display: false },
            },
            x: {
                grid: { display: false },
                ticks: { font: { size: 10, family: 'Inter, sans-serif', weight: '700' }, color: '#334155' },
                border: { display: false },
            },
        },
    };

    const activePenSum = Number(summary.total_penalty_accrued || 0);
    const paidPenSum = Number(summary.total_paid_amount || 0);
    const waivedPenSum = Number(summary.total_waived_amount || 0);

    const recoveryDonutData = {
        labels: ['Active Penalties Due', 'Penalties Paid', 'Waived Penalties'],
        datasets: [
            {
                data: [
                    activePenSum > 0 || (paidPenSum === 0 && waivedPenSum === 0) ? Math.max(activePenSum, paidPenSum === 0 && waivedPenSum === 0 ? 1 : 0) : 0,
                    paidPenSum,
                    waivedPenSum,
                ],
                backgroundColor: ['#e11d48', '#059669', '#64748b'],
                borderWidth: 3,
                borderColor: '#ffffff',
                hoverOffset: 6,
            },
        ],
    };

    const recoveryDonutOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
            legend: {
                position: 'bottom' as const,
                labels: {
                    boxWidth: 10,
                    usePointStyle: true,
                    font: { size: 10, family: 'Inter, sans-serif', weight: '700' },
                },
            },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` ${c.label}: ${fmt(c.parsed || 0)}` },
            },
        },
    };

    const paginatedTenants = useMemo(() => {
        const start = (page - 1) * pageSize;
        return filteredTenants.slice(start, start + pageSize);
    }, [filteredTenants, page, pageSize]);

    // Selection helpers
    const toggleSelectRow = (tenantId: number) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(tenantId)) next.delete(tenantId);
            else next.add(tenantId);
            return next;
        });
    };

    const toggleSelectAllVisible = () => {
        setSelectedIds((prev) => {
            const allSelected =
                paginatedTenants.length > 0 &&
                paginatedTenants.every((t) => prev.has(Number(t.tenant_id)));
            const next = new Set(prev);
            paginatedTenants.forEach((t) => {
                const id = Number(t.tenant_id);
                if (allSelected) next.delete(id);
                else next.add(id);
            });
            return next;
        });
    };

    const selectedItems = useMemo(
        () => filteredTenants.filter((t) => selectedIds.has(Number(t.tenant_id))),
        [filteredTenants, selectedIds]
    );

    // Exports (Org-Branded Excel, PDF & CSV)
    const mapToExportRows = useCallback(
        (list: any[]): PenaltyExportRow[] =>
            list.map((t, idx) => ({
                no: idx + 1,
                tenantName: t.tenant_name || '—',
                phone: t.phone || '—',
                unitName: t.unit_name || '—',
                locationName: t.location_name || '—',
                monthlyRent: Number(t.monthly_rent || 0),
                rentBalance: Number(t.rent_balance || 0),
                penaltyDays: Number(t.penalty_days || 0),
                penaltyRate: t.penalty_rate || '10%',
                totalPenalty: Number(t.total_penalty || 0),
                totalDue: Number(t.total_rent_plus_penalty || 0),
                overallArrears: Number(t.overall_arrears || 0),
                status: t.penalty_status || (t.penalty_days > 0 ? 'Active Penalty' : 'Clear'),
            })),
        []
    );

    const handleExportExcel = async (subset?: any[]) => {
        const list = subset || filteredTenants;
        if (!list.length) {
            toast.error('No records to export');
            return;
        }
        setExporting(true);
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            const rows = mapToExportRows(list);
            await exportPenaltiesToExcel(
                rows,
                subset
                    ? `Selected Penalties Schedule — ${monthLabel(filterMonth)} (${rows.length})`
                    : `Late Rent Penalties Schedule — ${monthLabel(filterMonth)}`,
                user.name || 'ARMS Admin',
                orgProfile
            );
            toast.success(`Exported ${rows.length} rows to Executive Excel!`);
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed');
        } finally {
            setExporting(false);
        }
    };

    const handleExportPDF = (subset?: any[]) => {
        const list = subset || filteredTenants;
        if (!list.length) {
            toast.error('No records to export');
            return;
        }
        const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
        const rows = mapToExportRows(list);
        exportPenaltiesToPDF(
            rows,
            subset
                ? `Selected Penalties Schedule — ${monthLabel(filterMonth)} (${rows.length})`
                : `Late Rent Penalties Schedule — ${monthLabel(filterMonth)}`,
            user.name || 'ARMS Admin',
            orgProfile
        );
    };

    const handleExportCSV = () => {
        if (filteredTenants.length === 0) {
            toast.error('No records to export');
            return;
        }
        const headers = [
            'Tenant ID',
            'Tenant Name',
            'Phone',
            'Unit',
            'Estate',
            'Base Rent',
            'Unpaid Rent',
            'Penalty Days',
            'Rate',
            'Total Penalty',
            'Rent + Penalty (Total Due)',
            'Overall Debt',
            'Status',
        ];
        const rows = filteredTenants.map((t) => [
            t.tenant_id,
            `"${t.tenant_name}"`,
            `"${t.phone}"`,
            `"${t.unit_name}"`,
            `"${t.location_name}"`,
            t.monthly_rent,
            t.rent_balance,
            t.penalty_days,
            t.penalty_rate,
            t.total_penalty,
            t.total_rent_plus_penalty,
            t.overall_arrears,
            t.penalty_status,
        ]);
        const csvContent =
            'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
        const link = document.createElement('a');
        link.setAttribute('href', encodeURI(csvContent));
        link.setAttribute('download', `ARMS_Penalties_${filterMonth}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Downloaded CSV!');
    };

    const filterMonthShort = useMemo(() => {
        try {
            return new Date(`${filterMonth}-02`).toLocaleDateString('en-KE', { month: 'short' });
        } catch {
            return filterMonth;
        }
    }, [filterMonth]);

    const hasActiveFilters = Boolean(search || filterLocation || statusTab !== 'all');

    if (loading) {
        return (
            <div className="min-h-[480px] flex flex-col items-center justify-center gap-4">
                <div className="relative">
                    <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl animate-pulse"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #dc2626 100%)' }}
                    >
                        <LuZap size={28} />
                    </div>
                    <div className="absolute -inset-2.5 rounded-full border-2 border-rose-300 animate-ping opacity-35" />
                </div>
                <div className="text-center">
                    <p className="text-base font-black text-slate-800 tracking-tight">
                        Auditing 10% Late Penalty Engine
                    </p>
                    <p className="text-xs text-slate-400 mt-1 font-medium">
                        Cross-checking grace period cutoff (5th midnight) and tenant arrears…
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-5 pb-16 font-sans text-slate-800">
            {/* ══════════════════════════════════════════════════════════════════
                1. EXECUTIVE PEARL-AURORA PENALTY COMMAND HEADER
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #dc2626 55%, #f59e0b 100%)' }}
                    >
                        <LuZap size={22} className="text-amber-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
                                Late Rent Penalties &amp; Arrears Enforcement
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                                10% FLAT FEE · DUE FROM 6TH
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            Grace ends 5th midnight · <b className="text-rose-700">{summary.total_tenants_penalized}</b>{' '}
                            penalized in <b className="text-slate-800">{monthLabel(filterMonth)}</b> · Penalty Accrued{' '}
                            <b className="text-rose-700">{fmt(summary.total_penalty_accrued)}</b>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(true)}
                        disabled={syncing}
                        title="Refresh penalties ledger"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs disabled:opacity-60"
                    >
                        <LuRefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExportExcel()}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.02] transition disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                    >
                        <LuFileSpreadsheet size={14} />
                        <span>{exporting ? 'Exporting…' : `Excel (${filteredTenants.length})`}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExportPDF()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(190,18,60,0.28)] hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(95deg, #be123c 0%, #e11d48 55%, #7c3aed 100%)' }}
                    >
                        <LuFileText size={14} />
                        <span>Export PDF</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                    >
                        <FiDownload size={13} />
                        <span>CSV</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                    >
                        <FiPrinter size={13} />
                        <span>Print</span>
                    </button>

                    <Link
                        href="/dashboard/adjustments"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition"
                    >
                        <LuRotateCcw size={13} />
                        <span>Adjustments &amp; Revert</span>
                    </Link>

                    <button
                        type="button"
                        onClick={handleRecalculate}
                        disabled={syncing}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(220,38,38,0.34)] hover:scale-[1.02] active:scale-95 transition disabled:opacity-50"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #be123c 55%, #ea580c 100%)' }}
                    >
                        <LuZap size={14} className={syncing ? 'animate-spin' : ''} />
                        <span>{syncing ? 'Syncing…' : 'Recalculate & Sync'}</span>
                    </button>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                2. 6 SYMMETRICAL 3D-ORB PEARL HERO KPI CARDS
            ══════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
                <UltraHeroCard
                    variant="rose"
                    icon={<LuTriangleAlert size={18} />}
                    value={String(summary.total_tenants_penalized || 0)}
                    label="Penalized Tenants"
                    sublabel="Uncleared past 5th grace"
                    badge={summary.total_tenants_penalized > 0 ? 'Active' : 'Clear'}
                    pulse={(summary.total_tenants_penalized || 0) > 0}
                    onClick={() => {
                        setStatusTab(statusTab === 'penalized' ? 'all' : 'penalized');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuClock size={18} />}
                    value="10% Flat Fee"
                    label="Policy Status"
                    sublabel={`${summary.days_elapsed || 0}d past grace period`}
                    badge="Monthly Rate"
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuZap size={18} />}
                    value={fmt(summary.total_penalty_accrued)}
                    label="Total Penalties"
                    sublabel="@ 10% of effective rent"
                    badge="Accrued"
                    trendSeries={estateChart.penaltyValues}
                    onClick={() => setSortBy('penalty_desc')}
                />
                <UltraHeroCard
                    variant="blue"
                    icon={<LuDollarSign size={18} />}
                    value={fmt(summary.total_rent_owed)}
                    label={`Unpaid Rent (${filterMonthShort})`}
                    sublabel="Base rent balance owed"
                    badge={filterMonthShort}
                    trendSeries={estateChart.rentValues}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuTrendingUp size={18} />}
                    value={fmt(summary.grand_total_due)}
                    label="Rent + Penalty"
                    sublabel={`${filterMonthShort} collectible total`}
                    badge="Month Due"
                    onClick={() => setSortBy('due_desc')}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuShield size={18} />}
                    value={fmt(summary.total_debt_accrued || totals.overall_arrears)}
                    label="Total Debt (All-Time)"
                    sublabel="Cumulative + penalties"
                    badge="Portfolio"
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                3. PENALTY EXPOSURE & RECOVERY TELEMETRY STRIP
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)]">
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center">
                                <LuTrendingUp size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    Estate Rent Arrears &amp; 10% Penalty Exposure
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    Principal rent balance vs late penalty accrual per property
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-black text-rose-700">
                            {monthLabel(filterMonth)}
                        </span>
                    </div>
                    <div className="h-[175px]">
                        <Bar data={estateBarData} options={estateBarOpts} />
                    </div>
                </div>

                <div className="lg:col-span-5 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                                <LuSparkles size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    Penalty Settlement &amp; Waiver Funnel
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    Active exposure vs cleared &amp; waived fee concessions
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="h-[145px]">
                        <Doughnut data={recoveryDonutData} options={recoveryDonutOpts} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                        <div className="rounded-xl bg-rose-50/80 border border-rose-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-rose-700">Active Due</p>
                            <p className="text-xs font-black text-rose-900 font-mono">{fmt(activePenSum)}</p>
                        </div>
                        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-emerald-700">Paid Fees</p>
                            <p className="text-xs font-black text-emerald-900 font-mono">{fmt(paidPenSum)}</p>
                        </div>
                        <div className="rounded-xl bg-slate-100 border border-slate-200 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-slate-600">Waived</p>
                            <p className="text-xs font-black text-slate-800 font-mono">{fmt(waivedPenSum)}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                4. PEARL-AURORA PRECISION FILTER DECK (USING AuroraSelect)
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print bg-white/95 backdrop-blur-xl rounded-[24px] p-4 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center border border-rose-200">
                            <LuFilter size={13} />
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-slate-800">
                            Audit Search &amp; Period Controls
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black">
                            {filteredTenants.length} matching
                        </span>
                    </div>

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setFilterLocation('');
                                setStatusTab('all');
                                setSortBy('due_desc');
                                setPage(1);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition"
                        >
                            <LuX size={11} />
                            <span>Reset Filters</span>
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuSearch size={11} className="text-rose-600" />
                            <span>Search Tenant / Unit / Phone</span>
                        </label>
                        <div className="relative">
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="Search tenant name, room, phone…"
                                className="w-full pl-9 pr-8 py-2.5 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                            />
                            <LuSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                    <LuX size={13} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuBuilding2 size={11} className="text-blue-600" />
                            <span>Estate / Location</span>
                        </label>
                        <AuroraSelect
                            value={filterLocation}
                            onChange={(val) => {
                                setFilterLocation(val);
                                setPage(1);
                            }}
                            options={estateOptions}
                            accentColor="blue"
                            icon={<LuBuilding2 size={13} />}
                            iconBgClass="bg-blue-100 text-blue-700"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCalendar size={11} className="text-emerald-600" />
                            <span>Billing Month</span>
                        </label>
                        <AuroraSelect
                            value={filterMonth}
                            onChange={(val) => {
                                setFilterMonth(val);
                                setPage(1);
                            }}
                            options={monthSelectOptions}
                            accentColor="emerald"
                            searchable={false}
                            icon={<LuCalendar size={13} />}
                            iconBgClass="bg-emerald-100 text-emerald-700"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuTrendingUp size={11} className="text-purple-600" />
                            <span>Sort Order</span>
                        </label>
                        <AuroraSelect
                            value={sortBy}
                            onChange={(val) => setSortBy(val as PenaltySortKey)}
                            options={sortSelectOptions}
                            accentColor="indigo"
                            searchable={false}
                        />
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                5. COMPACT EXECUTIVE PENALTIES DATA GRID (ROWS KEPT TIGHT)
            ══════════════════════════════════════════════════════════════════ */}
            <UltraPenaltiesDataGrid
                monthTitle={monthLabel(filterMonth)}
                tenants={paginatedTenants}
                totalCount={searchFiltered.length}
                filteredCount={filteredTenants.length}
                tabCounts={tabCounts}
                statusTab={statusTab}
                onStatusTabChange={(t) => {
                    setStatusTab(t);
                    setPage(1);
                }}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                }}
                sortBy={sortBy}
                onSortChange={setSortBy}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelectRow}
                onToggleSelectAllVisible={toggleSelectAllVisible}
                onClearSelection={() => setSelectedIds(new Set())}
                onExportSelectedExcel={() => handleExportExcel(selectedItems)}
                onExportSelectedPDF={() => handleExportPDF(selectedItems)}
                daysElapsed={summary.days_elapsed || 0}
                totals={totals}
                onViewDetails={setSelectedTenantDetails}
                onEditPenalty={openEditPenalty}
                onWaivePenalty={setWaiveModalTenant}
                onPayRent={(tid) => router.push(`/dashboard/payments?tenantId=${tid}`)}
            />

            {/* ── Modal: Penalty Breakdown ── */}
            {selectedTenantDetails && (
                <div
                    className="fixed inset-0 z-50 bg-[#071b45]/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => setSelectedTenantDetails(null)}
                >
                    <div
                        className="bg-white rounded-[24px] shadow-2xl max-w-md w-full overflow-hidden border border-rose-100 text-xs animate-scaleUp"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="p-4 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(95deg, #071b45 0%, #be123c 60%, #ea580c 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                                    <LuTriangleAlert size={16} className="text-amber-300" />
                                </div>
                                <div>
                                    <h3 className="font-black text-sm text-white">
                                        {selectedTenantDetails.tenant_name}
                                    </h3>
                                    <p className="text-[10px] text-rose-100">
                                        {selectedTenantDetails.unit_name} · {selectedTenantDetails.location_name} ·{' '}
                                        {selectedTenantDetails.phone}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedTenantDetails(null)}
                                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                            >
                                <LuX size={14} />
                            </button>
                        </div>

                        <div className="p-4 space-y-3">
                            <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 rounded-2xl border border-slate-200 text-center">
                                <div>
                                    <p className="text-[9px] font-black uppercase text-slate-400">Rent Balance</p>
                                    <p className="font-black text-slate-900 font-mono">
                                        {fmt(selectedTenantDetails.rent_balance)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[9px] font-black uppercase text-slate-400">Total Penalty</p>
                                    <p className="font-black text-rose-600 font-mono">
                                        +{fmt(selectedTenantDetails.total_penalty)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[9px] font-black uppercase text-slate-400">Total Due</p>
                                    <p className="font-black text-emerald-700 font-mono">
                                        {fmt(selectedTenantDetails.total_rent_plus_penalty)}
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <p className="text-[10px] font-black uppercase text-slate-500 flex justify-between">
                                    <span>Charged Penalty (10% flat starting 6th)</span>
                                    <span className="text-rose-600">10% Late Fee</span>
                                </p>
                                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white">
                                    {selectedTenantDetails.active_penalties?.length > 0 ? (
                                        selectedTenantDetails.active_penalties.map((p: any, i: number) => (
                                            <div
                                                key={p.penalty_id}
                                                className="p-2.5 flex items-center justify-between text-[11px]"
                                            >
                                                <div className="flex items-center gap-2">
                                                    <span className="w-5 h-5 rounded-full bg-rose-100 text-rose-700 font-mono text-[10px] font-black flex items-center justify-center">
                                                        {i + 1}
                                                    </span>
                                                    <div>
                                                        <p className="font-bold text-slate-800">{fmtDate(p.penalty_date)}</p>
                                                        <p className="text-[9px] text-slate-400">
                                                            Late rent penalty (10% flat)
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="font-mono font-black text-rose-600">
                                                    +{fmt(p.amount)}
                                                </span>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="p-4 text-center text-slate-400 text-xs">
                                            No active penalty entries in this view
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setWaiveModalTenant(selectedTenantDetails);
                                        setSelectedTenantDetails(null);
                                    }}
                                    className="flex-1 py-2 text-[11px] font-black rounded-full border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700 transition"
                                >
                                    Waive All Penalties
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.push(`/dashboard/payments?tenantId=${selectedTenantDetails.tenant_id}`)
                                    }
                                    className="flex-1 py-2 text-[11px] font-black rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 text-white transition flex items-center justify-center gap-1 shadow-xs"
                                >
                                    Collect Payment <FiExternalLink size={11} />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Modal: Edit / Adjust Penalty (Shared-Room Safe) ── */}
            {editModalTenant && (
                <div
                    className="fixed inset-0 z-50 bg-[#071b45]/60 backdrop-blur-md flex items-center justify-center p-4 text-xs animate-fadeIn"
                    onClick={() => setEditModalTenant(null)}
                >
                    <div
                        className="bg-white rounded-[24px] shadow-2xl max-w-md w-full overflow-hidden border border-indigo-100 animate-scaleUp"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="p-4 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #0ea5e9 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                                    <FiEdit2 size={15} />
                                </div>
                                <div>
                                    <h3 className="font-black text-sm text-white">Adjust / Recalculate Penalty</h3>
                                    <p className="text-[10px] text-blue-100 mt-0.5">
                                        {editModalTenant.tenant_name} · {editModalTenant.unit_name} (
                                        {monthLabel(filterMonth)})
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setEditModalTenant(null)}
                                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                            >
                                <LuX size={14} />
                            </button>
                        </div>

                        <div className="p-4 space-y-3">
                            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                                <div className="grid grid-cols-2 gap-2 text-[11px]">
                                    <div>
                                        <span className="text-[9px] font-black uppercase text-slate-400 block">
                                            Tenant Monthly Rent
                                        </span>
                                        <span className="font-black text-slate-900 font-mono">
                                            {fmt(editModalTenant.tenant_monthly_rent || editModalTenant.monthly_rent)}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-[9px] font-black uppercase text-slate-400 block">
                                            Room Base Rent
                                        </span>
                                        <span className="font-black text-slate-900 font-mono">
                                            {editModalTenant.unit_monthly_rent > 0
                                                ? fmt(editModalTenant.unit_monthly_rent)
                                                : '—'}
                                        </span>
                                    </div>
                                </div>

                                {editModalTenant.is_shared && (
                                    <div className="p-2 rounded-xl bg-violet-50 border border-violet-200 text-[10px] text-violet-900 font-semibold">
                                        Shared / Custom Room Detected: Tenant rent differs from room base rent. Pick the
                                        correct 10% preset or enter a custom amount below.
                                    </div>
                                )}

                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setEditPenaltyAmount(
                                                String(
                                                    editModalTenant.expected_tenant_penalty ??
                                                        Math.round(
                                                            (editModalTenant.tenant_monthly_rent ||
                                                                editModalTenant.monthly_rent ||
                                                                0) * 0.1
                                                        )
                                                )
                                            )
                                        }
                                        className="px-2.5 py-1 rounded-full text-[10px] font-black bg-indigo-600 hover:bg-indigo-700 text-white transition"
                                    >
                                        10% of Tenant Rent (
                                        {fmt(
                                            editModalTenant.expected_tenant_penalty ??
                                                Math.round(
                                                    (editModalTenant.tenant_monthly_rent ||
                                                        editModalTenant.monthly_rent ||
                                                        0) * 0.1
                                                )
                                        )}
                                        )
                                    </button>
                                    {editModalTenant.unit_monthly_rent > 0 &&
                                        Math.round(editModalTenant.unit_monthly_rent * 0.1) !==
                                            editModalTenant.expected_tenant_penalty && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setEditPenaltyAmount(
                                                        String(Math.round(editModalTenant.unit_monthly_rent * 0.1))
                                                    )
                                                }
                                                className="px-2.5 py-1 rounded-full text-[10px] font-black bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition"
                                            >
                                                10% of Room Base (
                                                {fmt(Math.round(editModalTenant.unit_monthly_rent * 0.1))})
                                            </button>
                                        )}
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                <div>
                                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                                        Penalty Amount (KES) *
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={editPenaltyAmount}
                                        onChange={(e) => setEditPenaltyAmount(e.target.value)}
                                        className="w-full text-sm font-black font-mono border border-slate-200 rounded-2xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                                        placeholder="e.g. 450"
                                    />
                                </div>
                                <div>
                                    <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                                        Reason / Note (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        value={editReason}
                                        onChange={(e) => setEditReason(e.target.value)}
                                        placeholder="e.g. Adjusted after rent update / shared room split"
                                        className="w-full text-xs border border-slate-200 rounded-2xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setEditModalTenant(null)}
                                    className="flex-1 py-2 text-[11px] font-black rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleEditPenaltySave}
                                    disabled={savingEdit}
                                    className="flex-1 py-2 text-[11px] font-black rounded-full bg-gradient-to-r from-[#071b45] to-indigo-600 text-white transition disabled:opacity-50"
                                >
                                    {savingEdit ? 'Saving…' : 'Save Penalty'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Modal: Waive Confirmation ── */}
            {waiveModalTenant && (
                <div
                    className="fixed inset-0 z-50 bg-[#071b45]/60 backdrop-blur-md flex items-center justify-center p-4 text-xs animate-fadeIn"
                    onClick={() => setWaiveModalTenant(null)}
                >
                    <div
                        className="bg-white rounded-[24px] shadow-2xl max-w-sm w-full overflow-hidden border border-orange-100 animate-scaleUp"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="p-4 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(95deg, #071b45 0%, #c2410c 55%, #f59e0b 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                                    <LuShield size={16} />
                                </div>
                                <div>
                                    <h3 className="font-black text-sm text-white">Waive Late Penalty Fee</h3>
                                    <p className="text-[10px] text-amber-100 mt-0.5">
                                        {waiveModalTenant.tenant_name} · {fmt(waiveModalTenant.total_penalty)}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setWaiveModalTenant(null)}
                                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                            >
                                <LuX size={14} />
                            </button>
                        </div>

                        <div className="p-4 space-y-3">
                            <p className="text-[11px] text-slate-600">
                                Forgive <strong>{fmt(waiveModalTenant.total_penalty)}</strong> (
                                {waiveModalTenant.penalty_days} days) for{' '}
                                <strong>{waiveModalTenant.tenant_name}</strong>.
                            </p>

                            <div>
                                <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                                    Reason for Waiver *
                                </label>
                                <textarea
                                    value={waiveReason}
                                    onChange={(e) => setWaiveReason(e.target.value)}
                                    rows={2}
                                    placeholder="e.g. Bank settlement delay, medical emergency…"
                                    className="w-full text-xs border border-slate-200 rounded-2xl p-2.5 focus:outline-none focus:ring-1 focus:ring-orange-400 resize-none"
                                />
                            </div>

                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setWaiveModalTenant(null);
                                        setWaiveReason('');
                                    }}
                                    className="flex-1 py-2 text-[11px] font-black rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleWaiveConfirm}
                                    disabled={waiving || !waiveReason.trim()}
                                    className="flex-1 py-2 text-[11px] font-black rounded-full bg-gradient-to-r from-orange-600 to-rose-600 text-white transition disabled:opacity-50"
                                >
                                    {waiving ? 'Waiving…' : 'Confirm Waiver'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
