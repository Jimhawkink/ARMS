'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
    getLocations,
    addLocation,
    updateLocation,
    deleteLocation,
    getUnits,
    getTenants,
    getSettings,
} from '@/lib/supabase';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import { FiEdit2, FiMapPin, FiPlus, FiSave, FiTrash2, FiX } from 'react-icons/fi';
import {
    LuArrowRight,
    LuArrowUpDown,
    LuBuilding2,
    LuFileSpreadsheet,
    LuFileText,
    LuHouse,
    LuLayers,
    LuRefreshCw,
    LuSearch,
    LuShieldAlert,
    LuSlidersHorizontal,
    LuSparkles,
    LuTrendingUp,
    LuUsers,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    exportLocationsToExcel,
    exportLocationsToPDF,
    type LocationExportRow,
} from '@/lib/exportPortfolioDocs';
import type { OrgProfileMeta } from '@/lib/exportTenantsExcel';

type LocationTab = 'all' | 'arrears' | 'vacancies' | 'cards';
type LocationSortKey =
    | 'code'
    | 'name'
    | 'totalUnits'
    | 'occupiedUnits'
    | 'vacantUnits'
    | 'occupancyPct'
    | 'activeTenants'
    | 'monthlyRentRoll'
    | 'totalArrears';

const fmt = (n: number) => `KES ${(Number(n) || 0).toLocaleString()}`;

export default function LocationsPage() {
    const [locations, setLocations] = useState<any[]>([]);
    const [summaries, setSummaries] = useState<Record<number, any>>({});
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    // Filter, View & Pagination state
    const [activeTab, setActiveTab] = useState<LocationTab>('all');
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState<LocationSortKey>('monthlyRentRoll');
    const [sortAsc, setSortAsc] = useState(false);
    const [compact, setCompact] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    useGlobalSearchSync((q) => { setSearch(q); setPage(1); });

    // Add/Edit Modal state
    const [showModal, setShowModal] = useState(false);
    const [editItem, setEditItem] = useState<any>(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ location_name: '', address: '', description: '' });

    const loadData = useCallback(async () => {
        setLoading(true);
        topProgress.start();
        try {
            const [locs, allUnits, allTenants, settingsRows] = await Promise.all([
                getLocations(),
                getUnits(),
                getTenants(),
                getSettings().catch(() => []),
            ]);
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

            setLocations(locs || []);
            const sums: Record<number, any> = {};
            for (const loc of locs || []) {
                const locUnits = (allUnits || []).filter((u: any) => u.location_id === loc.location_id && u.active !== false);
                const locTenants = (allTenants || []).filter((t: any) => t.location_id === loc.location_id && t.status === 'Active');
                const occupiedUnits = locUnits.filter((u: any) => u.status === 'Occupied').length;
                const vacantUnits = Math.max(0, locUnits.length - occupiedUnits);
                const occupancyPct = locUnits.length > 0 ? Math.round((occupiedUnits / locUnits.length) * 100) : 0;
                const monthlyRentRoll = locTenants.length > 0
                    ? locTenants.reduce((s: number, t: any) => s + (Number(t.monthly_rent) || 0), 0)
                    : locUnits.reduce((s: number, u: any) => s + (Number(u.monthly_rent) || 0), 0);
                sums[loc.location_id] = {
                    totalUnits: locUnits.length,
                    occupiedUnits,
                    vacantUnits,
                    occupancyPct,
                    activeTenants: locTenants.length,
                    monthlyRentRoll,
                    totalArrears: locTenants.reduce((sum: number, t: any) => sum + (Number(t.balance) || 0), 0),
                };
            }
            setSummaries(sums);
        } catch {
            toast.error('Failed to load estate portfolio');
        } finally {
            topProgress.done();
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const openAdd = () => {
        setEditItem(null);
        setForm({ location_name: '', address: '', description: '' });
        setShowModal(true);
    };

    const openEdit = (loc: any) => {
        setEditItem(loc);
        setForm({ location_name: loc.location_name, address: loc.address || '', description: loc.description || '' });
        setShowModal(true);
    };

    const handleSave = async () => {
        if (!form.location_name.trim()) {
            toast.error('Property / Location name is required');
            return;
        }
        setSaving(true);
        try {
            if (editItem) {
                await updateLocation(editItem.location_id, form);
                toast.success('Estate updated!');
            } else {
                await addLocation(form);
                toast.success('New estate added!');
            }
            setShowModal(false);
            loadData();
        } catch {
            toast.error('Failed to save estate');
        }
        setSaving(false);
    };

    const handleDelete = async (id: number, name: string) => {
        if (!confirm(`Deactivate estate "${name}"?`)) return;
        try {
            await deleteLocation(id);
            toast.success('Estate removed');
            loadData();
        } catch {
            toast.error('Failed to deactivate estate');
        }
    };

    const enrichedLocations = useMemo(() => {
        return locations.map((loc) => {
            const s = summaries[loc.location_id] || {};
            return {
                ...loc,
                code: `LOC-${String(loc.location_id).padStart(4, '0')}`,
                totalUnits: s.totalUnits || 0,
                occupiedUnits: s.occupiedUnits || 0,
                vacantUnits: s.vacantUnits || 0,
                occupancyPct: s.occupancyPct || 0,
                activeTenants: s.activeTenants || 0,
                monthlyRentRoll: s.monthlyRentRoll || 0,
                totalArrears: s.totalArrears || 0,
            };
        });
    }, [locations, summaries]);

    const filteredLocations = useMemo(() => {
        let list = [...enrichedLocations];
        if (activeTab === 'arrears') list = list.filter((l) => l.totalArrears > 0);
        else if (activeTab === 'vacancies') list = list.filter((l) => l.vacantUnits > 0);

        if (search.trim()) {
            const q = search.toLowerCase().trim();
            list = list.filter(
                (l) =>
                    l.location_name?.toLowerCase().includes(q) ||
                    l.address?.toLowerCase().includes(q) ||
                    l.description?.toLowerCase().includes(q) ||
                    l.code.toLowerCase().includes(q)
            );
        }

        const dir = sortAsc ? 1 : -1;
        list.sort((a, b) => {
            if (sortBy === 'code') return (a.location_id - b.location_id) * dir;
            if (sortBy === 'name') return (a.location_name || '').localeCompare(b.location_name || '') * dir;
            return ((Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0)) * dir;
        });
        return list;
    }, [enrichedLocations, activeTab, search, sortBy, sortAsc]);

    const totalPages = Math.max(1, Math.ceil(filteredLocations.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const paginated = filteredLocations.slice((safePage - 1) * pageSize, safePage * pageSize);

    const kpiTotals = useMemo(() => {
        const totalUnits = enrichedLocations.reduce((s, l) => s + l.totalUnits, 0);
        const occupiedUnits = enrichedLocations.reduce((s, l) => s + l.occupiedUnits, 0);
        const vacantUnits = enrichedLocations.reduce((s, l) => s + l.vacantUnits, 0);
        const activeTenants = enrichedLocations.reduce((s, l) => s + l.activeTenants, 0);
        const monthlyRentRoll = enrichedLocations.reduce((s, l) => s + l.monthlyRentRoll, 0);
        const totalArrears = enrichedLocations.reduce((s, l) => s + l.totalArrears, 0);
        const occupancyPct = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;
        const arrearsEstatesCount = enrichedLocations.filter((l) => l.totalArrears > 0).length;
        const vacancyEstatesCount = enrichedLocations.filter((l) => l.vacantUnits > 0).length;
        const topEstate = [...enrichedLocations].sort((a, b) => b.monthlyRentRoll - a.monthlyRentRoll)[0];
        return {
            totalUnits,
            occupiedUnits,
            vacantUnits,
            activeTenants,
            monthlyRentRoll,
            totalArrears,
            occupancyPct,
            arrearsEstatesCount,
            vacancyEstatesCount,
            topEstate,
        };
    }, [enrichedLocations]);

    const handleSort = (field: LocationSortKey) => {
        if (sortBy === field) {
            setSortAsc((v) => !v);
        } else {
            setSortBy(field);
            setSortAsc(field === 'name' || field === 'code');
        }
        setPage(1);
    };

    const buildExportRows = (): LocationExportRow[] =>
        filteredLocations.map((l, idx) => ({
            no: idx + 1,
            code: l.code,
            name: l.location_name || '',
            address: l.address || '',
            description: l.description || '',
            totalUnits: l.totalUnits,
            occupiedUnits: l.occupiedUnits,
            vacantUnits: l.vacantUnits,
            occupancyPct: l.occupancyPct,
            activeTenants: l.activeTenants,
            monthlyRentRoll: l.monthlyRentRoll,
            totalArrears: l.totalArrears,
        }));

    const handleExportExcel = async () => {
        if (filteredLocations.length === 0) {
            toast.error('No estates to export');
            return;
        }
        setExporting(true);
        const t = toast.loading(`Generating Ultra Excel for ${filteredLocations.length} estates…`);
        try {
            await exportLocationsToExcel(buildExportRows(), 'Property Estates & Occupancy Schedule', 'ARMS Admin', orgProfile);
            toast.success('Exported Estate Portfolio to Ultra Excel!', { id: t });
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed', { id: t });
        }
        setExporting(false);
    };

    const handleExportPDF = () => {
        if (filteredLocations.length === 0) {
            toast.error('No estates to export');
            return;
        }
        exportLocationsToPDF(buildExportRows(), 'Property Estates & Occupancy Schedule', 'ARMS Admin', orgProfile);
    };

    const sortOptions: AuroraSelectOption[] = [
        { value: 'monthlyRentRoll', label: 'Sort: Monthly Rent Roll', subtitle: 'Highest earning estates', badge: 'KES', badgeTone: 'emerald' },
        { value: 'totalArrears', label: 'Sort: Arrears Balance', subtitle: 'Highest debt exposure', badge: 'Debt', badgeTone: 'rose' },
        { value: 'occupancyPct', label: 'Sort: Occupancy %', subtitle: 'Efficiency ranking', badge: '%', badgeTone: 'blue' },
        { value: 'totalUnits', label: 'Sort: Total Units', subtitle: 'Largest properties first', badge: 'Units', badgeTone: 'purple' },
        { value: 'vacantUnits', label: 'Sort: Vacant Units', subtitle: 'Most rooms available', badge: 'Open', badgeTone: 'amber' },
        { value: 'name', label: 'Sort: Estate Name', subtitle: 'Alphabetical A–Z', badge: 'A–Z', badgeTone: 'slate' },
    ];

    const pad = compact ? 'py-2 px-2.5' : 'py-3 px-3';

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[420px] gap-3">
                <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-lg animate-pulse"
                    style={{ background: 'linear-gradient(135deg, #071b45, #1d4ed8, #059669)' }}
                >
                    <LuBuilding2 size={24} />
                </div>
                <p className="text-sm font-black text-slate-700 tracking-tight">Loading Estate Portfolio…</p>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 pb-16 font-sans text-slate-800">
            {/* 1. EXECUTIVE AURORA COMMAND HEADER */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                    >
                        <LuBuilding2 size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                                Property Estates &amp; Locations Master
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {locations.length} PROPERTIES LIVE
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            <b className="text-slate-800">{kpiTotals.totalUnits}</b> units ({kpiTotals.occupiedUnits} occupied ·{' '}
                            <b className="text-emerald-700">{kpiTotals.occupancyPct}%</b>) · Monthly Roll{' '}
                            <b className="text-blue-700">{fmt(kpiTotals.monthlyRentRoll)}</b>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={loadData}
                        title="Refresh estates"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs"
                    >
                        <LuRefreshCw size={15} />
                    </button>

                    <button
                        type="button"
                        onClick={handleExportExcel}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.02] transition disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                    >
                        <LuFileSpreadsheet size={14} />
                        <span>{exporting ? 'Exporting…' : `Excel (${filteredLocations.length})`}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleExportPDF}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(190,18,60,0.28)] hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(95deg, #be123c 0%, #e11d48 55%, #7c3aed 100%)' }}
                    >
                        <LuFileText size={14} />
                        <span>Export PDF</span>
                    </button>

                    <button
                        type="button"
                        onClick={openAdd}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.38)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        <FiPlus size={15} />
                        <span>Add Estate / Location</span>
                    </button>
                </div>
            </div>

            {/* 2. 8 SYMMETRIC ULTRA 3D-ORB PEARL HERO CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuBuilding2 size={20} />}
                    value={String(locations.length)}
                    label="Total Property Estates"
                    sublabel={`${kpiTotals.arrearsEstatesCount} with arrears · ${kpiTotals.vacancyEstatesCount} with vacancies`}
                    badge="Active Portfolio"
                    trendSeries={enrichedLocations.map((l) => l.totalUnits)}
                    onClick={() => { setActiveTab('all'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuHouse size={20} />}
                    value={String(kpiTotals.totalUnits)}
                    label="Configured Units Pool"
                    sublabel={`${kpiTotals.occupiedUnits} occupied · ${kpiTotals.vacantUnits} ready`}
                    badge="Units"
                    trendSeries={enrichedLocations.map((l) => l.totalUnits)}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuTrendingUp size={20} />}
                    value={`${kpiTotals.occupancyPct}%`}
                    label="Portfolio Occupancy Rate"
                    sublabel={`${kpiTotals.occupiedUnits} of ${kpiTotals.totalUnits} rooms leased`}
                    badge={kpiTotals.occupancyPct >= 80 ? 'Strong' : 'Growing'}
                    trendSeries={enrichedLocations.map((l) => l.occupancyPct)}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuUsers size={20} />}
                    value={String(kpiTotals.vacantUnits)}
                    label="Vacant Ready Units"
                    sublabel={`Across ${kpiTotals.vacancyEstatesCount} property estate(s)`}
                    badge={kpiTotals.vacantUnits > 0 ? 'Available' : '100% Full'}
                    pulse={kpiTotals.vacantUnits > 0}
                    onClick={() => { setActiveTab('vacancies'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="blue"
                    icon={<LuUsers size={20} />}
                    value={String(kpiTotals.activeTenants)}
                    label="Active Tenant Leases"
                    sublabel="Verified active occupancy"
                    badge="Tenants"
                    trendSeries={enrichedLocations.map((l) => l.activeTenants)}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuWallet size={20} />}
                    value={fmt(kpiTotals.monthlyRentRoll)}
                    label="Monthly Rent Roll"
                    sublabel="Estimated recurring portfolio yield"
                    badge="Per Month"
                    trendSeries={enrichedLocations.map((l) => l.monthlyRentRoll)}
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuShieldAlert size={20} />}
                    value={fmt(kpiTotals.totalArrears)}
                    label="Total Estate Arrears"
                    sublabel={`${kpiTotals.arrearsEstatesCount} estate(s) carrying balances`}
                    badge="Exposure"
                    pulse={kpiTotals.totalArrears > 0}
                    trendSeries={enrichedLocations.map((l) => l.totalArrears)}
                    onClick={() => { setActiveTab('arrears'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuSparkles size={20} />}
                    value={kpiTotals.topEstate ? kpiTotals.topEstate.location_name : '—'}
                    label="Top Revenue Estate"
                    sublabel={kpiTotals.topEstate ? `${fmt(kpiTotals.topEstate.monthlyRentRoll)}/mo · ${kpiTotals.topEstate.occupancyPct}% Occ` : 'No estates yet'}
                    badge="#1 Yield"
                    onClick={() => setActiveTab('cards')}
                />
            </div>

            {/* 3. EXECUTIVE AURORA SEARCH & SORT CONTROL DECK */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_28px_rgba(15,40,90,0.07)] flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[230px]">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg bg-gradient-to-br from-[#071b45] to-indigo-600 text-white flex items-center justify-center pointer-events-none">
                        <LuSearch size={12} />
                    </span>
                    <input
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                        placeholder="Search estate name, LOC code, street address, notes…"
                        className="w-full pl-10 pr-8 py-2.5 bg-[#f8faff] border border-blue-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setPage(1);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200/80 text-slate-600 hover:text-slate-900 flex items-center justify-center"
                        >
                            <LuX size={11} />
                        </button>
                    )}
                </div>

                <div className="w-full sm:w-64">
                    <AuroraSelect
                        value={sortBy}
                        onChange={(val) => {
                            const k = val as LocationSortKey;
                            setSortBy(k);
                            setSortAsc(k === 'name' || k === 'code');
                            setPage(1);
                        }}
                        options={sortOptions}
                        searchable={false}
                        icon={<LuSlidersHorizontal size={14} />}
                        iconBgClass="bg-purple-100 text-purple-700"
                        accentColor="purple"
                    />
                </div>
            </div>

            {/* 4. ULTRA MULTI-BAND GROUPED ESTATES DATAGRID */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[26px] border border-white shadow-[0_8px_36px_rgba(12,35,90,0.08)] overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-r from-[#f8f6ff] via-white to-[#ecfdf5]/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70">
                        {[
                            { id: 'all', label: 'Estates Matrix', count: enrichedLocations.length, cls: 'bg-gradient-to-r from-[#071b45] via-purple-700 to-violet-600 text-white shadow-sm' },
                            { id: 'arrears', label: 'Arrears Watch', count: kpiTotals.arrearsEstatesCount, cls: 'bg-rose-600 text-white shadow-sm' },
                            { id: 'vacancies', label: 'Vacancies Available', count: kpiTotals.vacancyEstatesCount, cls: 'bg-emerald-600 text-white shadow-sm' },
                            { id: 'cards', label: 'Portfolio Cards Showcase', count: enrichedLocations.length, cls: 'bg-blue-700 text-white shadow-sm' },
                        ].map((tab) => {
                            const act = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(tab.id as LocationTab);
                                        setPage(1);
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                                        act ? tab.cls : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <span>{tab.label}</span>
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${act ? 'bg-white/20 text-white' : 'bg-white text-slate-700'}`}>
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-2">
                        <select
                            value={pageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setPage(1);
                            }}
                            aria-label="Rows per page"
                            className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-extrabold text-slate-700 outline-none hover:border-purple-300 cursor-pointer shadow-xs"
                        >
                            <option value={10}>10 rows</option>
                            <option value={15}>15 rows</option>
                            <option value={25}>25 rows</option>
                            <option value={50}>50 rows</option>
                        </select>

                        <button
                            type="button"
                            onClick={() => setCompact((c) => !c)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[11px] font-extrabold transition shadow-xs ${
                                compact ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300'
                            }`}
                        >
                            <LuLayers size={12} />
                            <span>{compact ? 'Comfortable' : 'Compact'}</span>
                        </button>
                    </div>
                </div>

                {activeTab === 'cards' ? (
                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {paginated.map((loc, idx) => (
                            <div
                                key={loc.location_id}
                                className="relative overflow-hidden rounded-[22px] bg-white border border-indigo-100 p-5 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all"
                            >
                                <div
                                    className="absolute top-0 left-0 right-0 h-1.5"
                                    style={{ background: 'linear-gradient(90deg, #071b45 0%, #4f46e5 50%, #10b981 100%)' }}
                                />
                                <div className="flex items-start justify-between gap-2 mb-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#071b45] to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                                            {(safePage - 1) * pageSize + idx + 1}
                                        </span>
                                        <div className="min-w-0">
                                            <span className="text-[10px] font-mono font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                                                {loc.code}
                                            </span>
                                            <h3 className="text-sm font-black text-slate-900 mt-1 truncate">{loc.location_name}</h3>
                                            <p className="text-[11px] text-slate-500 truncate">{loc.address || 'No street address'}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => openEdit(loc)}
                                            className="p-2 rounded-full bg-purple-50 text-purple-700 hover:bg-purple-600 hover:text-white transition"
                                        >
                                            <FiEdit2 size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDelete(loc.location_id, loc.location_name)}
                                            className="p-2 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white transition"
                                        >
                                            <FiTrash2 size={13} />
                                        </button>
                                    </div>
                                </div>

                                <div className="mb-3">
                                    <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                                        <span>Occupancy Capacity</span>
                                        <span className="font-black text-emerald-700">{loc.occupancyPct}%</span>
                                    </div>
                                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                            className="h-full rounded-full"
                                            style={{
                                                width: `${loc.occupancyPct}%`,
                                                background: 'linear-gradient(90deg, #2563eb 0%, #10b981 100%)',
                                            }}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="rounded-xl p-2.5 bg-blue-50/80 border border-blue-100">
                                        <span className="text-[9.5px] font-bold text-blue-700 uppercase block">Units Pool</span>
                                        <b className="font-black text-slate-900">{loc.occupiedUnits}/{loc.totalUnits} Occ</b>
                                    </div>
                                    <div className="rounded-xl p-2.5 bg-emerald-50/80 border border-emerald-100">
                                        <span className="text-[9.5px] font-bold text-emerald-700 uppercase block">Rent Roll</span>
                                        <b className="font-black font-mono text-emerald-800">{fmt(loc.monthlyRentRoll)}</b>
                                    </div>
                                    <div className="rounded-xl p-2.5 bg-purple-50/80 border border-purple-100">
                                        <span className="text-[9.5px] font-bold text-purple-700 uppercase block">Active Tenants</span>
                                        <b className="font-black text-purple-900">{loc.activeTenants} active</b>
                                    </div>
                                    <div className="rounded-xl p-2.5 bg-rose-50/80 border border-rose-100">
                                        <span className="text-[9.5px] font-bold text-rose-700 uppercase block">Arrears Due</span>
                                        <b className={`font-black font-mono ${loc.totalArrears > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                            {fmt(loc.totalArrears)}
                                        </b>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100">
                                    <Link
                                        href="/dashboard/units"
                                        className="flex-1 text-center py-1.5 rounded-full bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white text-[11px] font-black transition"
                                    >
                                        Manage Units →
                                    </Link>
                                    <Link
                                        href="/dashboard/tenants"
                                        className="flex-1 text-center py-1.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white text-[11px] font-black transition"
                                    >
                                        Tenant Roll →
                                    </Link>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : paginated.length === 0 ? (
                    <div className="text-center py-20 px-4">
                        <LuBuilding2 className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                        <p className="text-sm font-black text-slate-700">No matching estates found</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1160px] text-xs border-collapse">
                            <thead>
                                <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                                    <th colSpan={3} className="py-2 px-3 text-left bg-slate-900 border-r border-white/15">
                                        # &amp; Estate Identity
                                    </th>
                                    <th colSpan={4} className="py-2 px-3 text-center bg-gradient-to-r from-purple-700 to-violet-700 border-r border-white/15">
                                        Unit Capacity &amp; Occupancy Telemetry
                                    </th>
                                    <th colSpan={2} className="py-2 px-3 text-center bg-gradient-to-r from-blue-700 to-cyan-600 border-r border-white/15">
                                        Tenancy &amp; Monthly Revenue Potential
                                    </th>
                                    <th colSpan={2} className="py-2 px-3 text-center bg-gradient-to-r from-rose-700 to-emerald-700">
                                        Arrears Balance &amp; Quick Controls
                                    </th>
                                </tr>
                                <tr className="bg-slate-50/95 border-b-2 border-slate-200 text-[10.5px] font-extrabold text-slate-600 uppercase">
                                    <th className="py-2.5 px-3 text-center w-12">#</th>
                                    <th className="py-2.5 px-3 text-left">
                                        <button type="button" onClick={() => handleSort('code')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Code <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-left border-r border-slate-200/80">
                                        <button type="button" onClick={() => handleSort('name')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Estate Name &amp; Address <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-purple-50/40">
                                        <button type="button" onClick={() => handleSort('totalUnits')} className="inline-flex items-center gap-1 ml-auto hover:text-purple-700">
                                            Total Units <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-purple-50/40">
                                        <button type="button" onClick={() => handleSort('occupiedUnits')} className="inline-flex items-center gap-1 ml-auto hover:text-purple-700">
                                            Occupied <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-purple-50/40">
                                        <button type="button" onClick={() => handleSort('vacantUnits')} className="inline-flex items-center gap-1 ml-auto hover:text-purple-700">
                                            Vacant <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-center bg-purple-50/50 border-r border-slate-200/80">
                                        <button type="button" onClick={() => handleSort('occupancyPct')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Occupancy % <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-blue-50/40">
                                        <button type="button" onClick={() => handleSort('activeTenants')} className="inline-flex items-center gap-1 ml-auto hover:text-blue-700">
                                            Active Tenants <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-cyan-50/50 border-r border-slate-200/80">
                                        <button type="button" onClick={() => handleSort('monthlyRentRoll')} className="inline-flex items-center gap-1 ml-auto hover:text-cyan-700">
                                            Monthly Rent Roll <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-rose-50/40">
                                        <button type="button" onClick={() => handleSort('totalArrears')} className="inline-flex items-center gap-1 ml-auto hover:text-rose-700">
                                            Arrears Due <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-center bg-emerald-50/40">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginated.map((loc, idx) => {
                                    const rowNum = (safePage - 1) * pageSize + idx + 1;
                                    return (
                                        <tr key={loc.location_id} className="hover:bg-purple-50/30 transition-colors">
                                            <td className={`${pad} text-center`}>
                                                <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-black text-slate-700 items-center justify-center">
                                                    {rowNum}
                                                </span>
                                            </td>
                                            <td className={`${pad} whitespace-nowrap`}>
                                                <span className="inline-flex items-center gap-1 font-mono font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200/70">
                                                    <FiMapPin size={11} />
                                                    {loc.code}
                                                </span>
                                            </td>
                                            <td className={`${pad} border-r border-slate-100`}>
                                                <p className="font-black uppercase text-slate-900">{loc.location_name}</p>
                                                <p className="text-[10px] text-slate-500 truncate max-w-[240px]">
                                                    {loc.address || loc.description || 'No street address recorded'}
                                                </p>
                                            </td>
                                            <td className={`${pad} text-right font-mono font-black text-slate-800 bg-purple-50/15`}>
                                                {loc.totalUnits}
                                            </td>
                                            <td className={`${pad} text-right font-mono font-black text-emerald-700 bg-purple-50/15`}>
                                                {loc.occupiedUnits}
                                            </td>
                                            <td className={`${pad} text-right font-mono font-black bg-purple-50/15 ${loc.vacantUnits > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                                {loc.vacantUnits}
                                            </td>
                                            <td className={`${pad} bg-purple-50/20 border-r border-slate-100`}>
                                                <div className="flex items-center gap-2 min-w-[110px]">
                                                    <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full"
                                                            style={{
                                                                width: `${loc.occupancyPct}%`,
                                                                background: loc.occupancyPct >= 80 ? '#10b981' : loc.occupancyPct >= 50 ? '#3b82f6' : '#f59e0b',
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="text-[10.5px] font-black text-slate-800 w-9 text-right">{loc.occupancyPct}%</span>
                                                </div>
                                            </td>
                                            <td className={`${pad} text-right font-mono font-bold text-blue-800 bg-blue-50/15`}>
                                                {loc.activeTenants}
                                            </td>
                                            <td className={`${pad} text-right font-mono bg-cyan-50/25 border-r border-slate-100 whitespace-nowrap`}>
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-xl bg-cyan-100/80 text-cyan-900 font-black">
                                                    {fmt(loc.monthlyRentRoll)}
                                                </span>
                                            </td>
                                            <td className={`${pad} text-right font-mono bg-rose-50/15 whitespace-nowrap`}>
                                                <span className={`font-black ${loc.totalArrears > 0 ? 'text-rose-700 text-sm' : 'text-emerald-700'}`}>
                                                    {loc.totalArrears > 0 ? fmt(loc.totalArrears) : 'Clear'}
                                                </span>
                                            </td>
                                            <td className={`${pad} text-center bg-emerald-50/15 whitespace-nowrap`}>
                                                <div className="inline-flex items-center gap-1">
                                                    <Link
                                                        href="/dashboard/units"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-extrabold transition"
                                                    >
                                                        Units <LuArrowRight size={10} />
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(loc)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-extrabold transition"
                                                    >
                                                        <FiEdit2 size={10} /> Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(loc.location_id, loc.location_name)}
                                                        className="p-1.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white transition"
                                                        title="Deactivate estate"
                                                    >
                                                        <FiTrash2 size={11} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 border-slate-300 bg-gradient-to-r from-purple-50 via-blue-50 to-emerald-50 font-black font-mono text-xs text-slate-900">
                                    <td colSpan={3} className="py-3 px-3 text-right uppercase text-[10.5px] text-slate-600 border-r border-slate-200">
                                        Portfolio Totals ({filteredLocations.length} Estates):
                                    </td>
                                    <td className="py-3 px-3 text-right">{filteredLocations.reduce((s, l) => s + l.totalUnits, 0)}</td>
                                    <td className="py-3 px-3 text-right text-emerald-700">{filteredLocations.reduce((s, l) => s + l.occupiedUnits, 0)}</td>
                                    <td className="py-3 px-3 text-right text-amber-700">{filteredLocations.reduce((s, l) => s + l.vacantUnits, 0)}</td>
                                    <td className="py-3 px-3 text-center border-r border-slate-200">{kpiTotals.occupancyPct}%</td>
                                    <td className="py-3 px-3 text-right text-blue-800">{filteredLocations.reduce((s, l) => s + l.activeTenants, 0)}</td>
                                    <td className="py-3 px-3 text-right text-cyan-800 border-r border-slate-200">
                                        {fmt(filteredLocations.reduce((s, l) => s + l.monthlyRentRoll, 0))}
                                    </td>
                                    <td className="py-3 px-3 text-right text-rose-700">
                                        {fmt(filteredLocations.reduce((s, l) => s + l.totalArrears, 0))}
                                    </td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}

                <AuroraPagination
                    page={safePage}
                    totalPages={totalPages}
                    totalItems={filteredLocations.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                />
            </div>

            {/* 5. BRIGHT VIBRANT EXECUTIVE AURORA ADD / EDIT LOCATION MODAL */}
            {showModal && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-fadeIn"
                    onClick={() => setShowModal(false)}
                >
                    <div
                        className="bg-white rounded-[28px] shadow-[0_28px_80px_rgba(7,27,69,0.4)] border border-white/80 w-full max-w-xl overflow-hidden flex flex-col font-sans"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="px-6 py-5 flex items-center justify-between text-white relative overflow-hidden"
                            style={{
                                background: editItem
                                    ? 'linear-gradient(125deg, #4f46e5 0%, #7c3aed 55%, #06b6d4 100%)'
                                    : 'linear-gradient(125deg, #06b6d4 0%, #2563eb 45%, #10b981 100%)',
                            }}
                        >
                            <div className="flex items-center gap-3 relative z-10">
                                <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center">
                                    <LuBuilding2 size={20} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-black">{editItem ? 'Update Property Estate' : 'Register New Property Estate'}</h2>
                                    <p className="text-xs text-white/85">Configure rental location identity, street address &amp; notes</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 text-white flex items-center justify-center relative z-10"
                            >
                                <FiX size={18} />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 bg-gradient-to-b from-white to-[#f8faff]">
                            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/70 border border-sky-200 space-y-3.5">
                                <div>
                                    <label className="text-xs font-black text-sky-950 mb-1.5 block">Property / Estate Name *</label>
                                    <input
                                        value={form.location_name}
                                        onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-white border-2 border-sky-200 rounded-2xl text-sm font-bold text-slate-900 focus:outline-none focus:border-blue-500 transition"
                                        placeholder="e.g. KABISOGE MAIN"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-black text-sky-950 mb-1.5 block">Physical Address / Street</label>
                                    <input
                                        value={form.address}
                                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-white border-2 border-emerald-200 rounded-2xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-emerald-500 transition"
                                        placeholder="e.g. Kapsoit Road, Kericho"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-black text-sky-950 mb-1.5 block">Estate Description / Notes</label>
                                    <textarea
                                        value={form.description}
                                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-white border-2 border-purple-200 rounded-2xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-purple-500 transition"
                                        rows={3}
                                        placeholder="Brief summary of property blocks, caretaker contact, utilities..."
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="px-6 py-4 border-t border-indigo-100 bg-[#f8faff] flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs font-black text-slate-700 hover:bg-slate-100 transition"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving}
                                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-black text-white shadow-lg hover:scale-[1.02] transition disabled:opacity-60"
                                style={{
                                    background: editItem
                                        ? 'linear-gradient(95deg, #4f46e5 0%, #7c3aed 60%, #06b6d4 100%)'
                                        : 'linear-gradient(95deg, #059669 0%, #0d9488 55%, #2563eb 100%)',
                                }}
                            >
                                <FiSave size={14} />
                                <span>{saving ? 'Saving…' : editItem ? 'Update Estate' : 'Save Estate'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
