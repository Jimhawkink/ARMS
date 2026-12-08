'use client';

import React, { Fragment, useState } from 'react';
import Link from 'next/link';
import {
    FiCheckSquare,
    FiChevronDown,
    FiChevronUp,
    FiCopy,
    FiEdit2,
    FiFileText,
    FiPrinter,
    FiSend,
    FiSquare,
    FiTrash2,
    FiUserX,
} from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuCalendar,
    LuChartColumn,
    LuHandCoins,
    LuKey,
    LuLayers,
    LuReceipt,
    LuShieldAlert,
    LuUsers,
    LuWallet,
} from 'react-icons/lu';
import toast from 'react-hot-toast';
import { getTenantMonthlyRentForMonth, parseComradesFromNotes } from '@/lib/supabase';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';

export type TenantSubTab = 'directory' | 'arrears' | 'clusters' | 'vacation' | 'analytics';
export type TenantSortField = 'id' | 'name' | 'balance' | 'rent' | 'movein' | 'location' | 'paid' | 'status';

interface UltraTenantsDataGridProps {
    tenants: any[];
    filteredTenants: any[];
    paginatedTenants: any[];
    tenantBalances: Record<number, number>;
    tenantDetails: Record<number, any>;
    tenantUnitsMap: Record<number, any[]>;
    activeCount: number;
    arrearsCount: number;
    clearCount: number;
    clustersCount: number;
    vacationCount: number;
    activeTab: TenantSubTab;
    onTabChange: (tab: TenantSubTab) => void;
    arrearsFilter: 'all' | 'arrears' | 'clear' | 'critical';
    onArrearsFilterChange: (val: 'all' | 'arrears' | 'clear' | 'critical') => void;
    statusFilter: 'All' | 'Active' | 'Inactive';
    onStatusFilterChange: (val: 'All' | 'Active' | 'Inactive') => void;
    sortBy: TenantSortField;
    sortAsc: boolean;
    onSortChange: (field: TenantSortField) => void;
    page: number;
    pageSize: number;
    totalPages: number;
    onPageChange: (nextPage: number) => void;
    onPageSizeChange: (nextSize: number) => void;
    selectedIds: Set<number>;
    allPaginatedSelected: boolean;
    onToggleSelectAll: () => void;
    onToggleSelectOne: (id: number) => void;
    expandedTenants: Set<number>;
    onToggleExpand: (id: number) => void;
    onOpenDossier: (tenant: any) => void;
    onOpenEdit: (tenant: any) => void;
    onDeactivate: (id: number, name: string) => void;
    onDeletePermanently: (id: number, name: string) => void;
    renderAvatar: (name: string, status: string, size?: number) => React.ReactNode;
    renderMonthsBehindBadge: (moveInDate: string, arrears: number) => React.ReactNode;
    formatTenure: (moveInDate: string) => string;
    currentMonth: string;
    today: string;
}

const fmt = (n: number) => `KES ${(Number(n) || 0).toLocaleString()}`;

/**
 * Formats an ISO YYYY-MM-DD string cleanly as `8 Dec 2026`.
 */
function formatShortDate(dateStr?: string): string {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * High-density multi-band grouped tenant ledger table matching Executive Aurora styling.
 */
export function UltraTenantsDataGrid({
    filteredTenants,
    paginatedTenants,
    tenantBalances,
    tenantDetails,
    tenantUnitsMap,
    activeCount,
    arrearsCount,
    clearCount,
    clustersCount,
    vacationCount,
    activeTab,
    onTabChange,
    arrearsFilter,
    onArrearsFilterChange,
    statusFilter,
    onStatusFilterChange,
    sortBy,
    sortAsc,
    onSortChange,
    page,
    pageSize,
    totalPages,
    onPageChange,
    onPageSizeChange,
    selectedIds,
    allPaginatedSelected,
    onToggleSelectAll,
    onToggleSelectOne,
    expandedTenants,
    onToggleExpand,
    onOpenDossier,
    onOpenEdit,
    onDeactivate,
    onDeletePermanently,
    renderAvatar,
    renderMonthsBehindBadge,
    formatTenure,
    currentMonth,
    today,
}: UltraTenantsDataGridProps) {
    const [compact, setCompact] = useState(false);

    const pad = compact ? 'py-2 px-2.5' : 'py-3 px-3';

    const totals = filteredTenants.reduce(
        (acc, t) => {
            const rent = getTenantMonthlyRentForMonth(t.monthly_rent || 0, t.notes, currentMonth);
            const isVacNow = t.is_on_vacation && ['05', '06', '07', '08'].includes(currentMonth.slice(5, 7));
            const effectiveRent = isVacNow ? Math.round(rent * 0.5) : rent;
            const bal = Number(tenantBalances[t.tenant_id] ?? t.balance ?? 0);
            const dep = Number(t.deposit_paid || 0);
            const paidAll = Number(tenantDetails[t.tenant_id]?.totalPaidAllTime || 0);
            return {
                rent: acc.rent + effectiveRent,
                deposit: acc.deposit + dep,
                paid: acc.paid + paidAll,
                balance: acc.balance + bal,
            };
        },
        { rent: 0, deposit: 0, paid: 0, balance: 0 }
    );

    const isAllTab = activeTab === 'directory' && arrearsFilter === 'all' && statusFilter !== 'Inactive';
    const isArrearsTab = activeTab === 'arrears' || (activeTab === 'directory' && arrearsFilter === 'arrears');
    const isClearedTab = activeTab === 'directory' && arrearsFilter === 'clear';

    const sortIcon = (field: TenantSortField) => (
        <LuArrowUpDown
            size={11}
            className={sortBy === field ? (sortAsc ? 'text-purple-700 rotate-180 transition-transform' : 'text-purple-700') : 'opacity-60'}
        />
    );

    return (
        <div className="bg-white/95 backdrop-blur-xl rounded-[26px] border border-white shadow-[0_8px_36px_rgba(12,35,90,0.08)] overflow-hidden">
            {/* Control Toolbar — Matches Energy Ultra DataGrid */}
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-r from-[#f8f6ff] via-white to-[#ecfdf5]/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70">
                    <button
                        type="button"
                        onClick={() => {
                            onTabChange('directory');
                            onArrearsFilterChange('all');
                            onStatusFilterChange('All');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            isAllTab
                                ? 'bg-gradient-to-r from-[#071b45] via-purple-700 to-violet-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuUsers size={13} />
                        <span>Tenants Directory</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                isAllTab ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                            }`}
                        >
                            {filteredTenants.length}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            onTabChange('arrears');
                            onArrearsFilterChange('arrears');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            isArrearsTab
                                ? 'bg-gradient-to-r from-rose-700 to-rose-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuShieldAlert size={13} />
                        <span>Debtors &amp; Arrears</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                isArrearsTab ? 'bg-white/20 text-white' : 'bg-white text-rose-700'
                            }`}
                        >
                            {arrearsCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            onTabChange('directory');
                            onArrearsFilterChange('clear');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            isClearedTab
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuWallet size={13} />
                        <span>Cleared / Up-to-Date</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                isClearedTab ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                            }`}
                        >
                            {clearCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onTabChange('clusters')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            activeTab === 'clusters'
                                ? 'bg-blue-700 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuBuilding2 size={13} />
                        <span>Estates Matrix</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                activeTab === 'clusters' ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                            }`}
                        >
                            {clustersCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onTabChange('vacation')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            activeTab === 'vacation'
                                ? 'bg-purple-700 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuCalendar size={13} />
                        <span>Vacation 50%</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                activeTab === 'vacation' ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                            }`}
                        >
                            {vacationCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onTabChange('analytics')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            activeTab === 'analytics'
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <LuChartColumn size={13} />
                        <span>Intelligence</span>
                    </button>
                </div>

                {/* Right Toolbar: Page Size Pill + Density Toggle */}
                <div className="flex items-center gap-2">
                    <select
                        value={pageSize}
                        onChange={(e) => {
                            onPageSizeChange(Number(e.target.value));
                        }}
                        aria-label="Rows per page"
                        className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-extrabold text-slate-700 outline-none hover:border-purple-300 cursor-pointer shadow-xs"
                    >
                        <option value={10}>10 rows</option>
                        <option value={15}>15 rows</option>
                        <option value={25}>25 rows</option>
                        <option value={50}>50 rows</option>
                        <option value={100}>100 rows</option>
                    </select>

                    <button
                        type="button"
                        onClick={() => setCompact((c) => !c)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[11px] font-extrabold transition shadow-xs ${
                            compact
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300'
                        }`}
                    >
                        <LuLayers size={12} />
                        <span>{compact ? 'Comfortable' : 'Compact'}</span>
                    </button>
                </div>
            </div>

            {/* DataGrid Body */}
            {paginatedTenants.length === 0 ? (
                <div className="text-center py-20 px-4">
                    <LuUsers className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                    <p className="text-sm font-black text-slate-700">No matching tenants found</p>
                    <p className="text-xs text-slate-400 mt-1">Try broadening your search query or resetting filter pills</p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1280px] text-xs border-collapse">
                        <thead>
                            {/* Row 1: 4 Signature Multi-Color Grouped Column Bands */}
                            <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                                <th colSpan={3} className="py-2 px-3 text-left bg-slate-900 border-r border-white/15">
                                    Folio, App Pin &amp; Move-In
                                </th>
                                <th
                                    colSpan={3}
                                    className="py-2 px-3 text-center bg-gradient-to-r from-purple-700 to-violet-700 border-r border-white/15"
                                >
                                    Tenant Identity, Contact &amp; Risk Health
                                </th>
                                <th
                                    colSpan={3}
                                    className="py-2 px-3 text-center bg-gradient-to-r from-blue-700 to-cyan-600 border-r border-white/15"
                                >
                                    Estate, Room Matrix, Rent &amp; Deposits
                                </th>
                                <th colSpan={2} className="py-2 px-3 text-center bg-gradient-to-r from-rose-700 to-emerald-700">
                                    FIFO Balance Due &amp; Settlement Actions
                                </th>
                            </tr>

                            {/* Row 2: Sortable Sub-Headers with Sort Arrows */}
                            <tr className="bg-slate-50/95 border-b-2 border-slate-200 text-[10.5px] font-extrabold text-slate-600 uppercase">
                                <th className="py-2.5 px-2.5 text-center w-14">
                                    <div className="inline-flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={onToggleSelectAll}
                                            className="text-slate-400 hover:text-purple-700 transition"
                                            title="Select / Deselect page"
                                        >
                                            {allPaginatedSelected ? (
                                                <FiCheckSquare size={15} className="text-purple-700" />
                                            ) : (
                                                <FiSquare size={15} />
                                            )}
                                        </button>
                                        <span>#</span>
                                    </div>
                                </th>
                                <th className="py-2.5 px-2.5 text-left">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('id')}
                                        className="inline-flex items-center gap-1 hover:text-purple-700"
                                    >
                                        Folio / PIN {sortIcon('id')}
                                    </button>
                                </th>
                                <th className="py-2.5 px-2.5 text-left border-r border-slate-200/80">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('movein')}
                                        className="inline-flex items-center gap-1 hover:text-purple-700"
                                    >
                                        Move-In / Tenure {sortIcon('movein')}
                                    </button>
                                </th>

                                <th className="py-2.5 px-3 text-left bg-purple-50/40">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('name')}
                                        className="inline-flex items-center gap-1 hover:text-purple-700"
                                    >
                                        Tenant &amp; Nat ID {sortIcon('name')}
                                    </button>
                                </th>
                                <th className="py-2.5 px-3 text-left bg-purple-50/40">Contact &amp; Email</th>
                                <th className="py-2.5 px-3 text-left bg-purple-50/50 border-r border-slate-200/80">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('status')}
                                        className="inline-flex items-center gap-1 hover:text-purple-700"
                                    >
                                        Lease &amp; Overdue Age {sortIcon('status')}
                                    </button>
                                </th>

                                <th className="py-2.5 px-3 text-left bg-blue-50/40">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('location')}
                                        className="inline-flex items-center gap-1 hover:text-blue-700"
                                    >
                                        Estate &amp; Unit(s) {sortIcon('location')}
                                    </button>
                                </th>
                                <th className="py-2.5 px-3 text-right bg-blue-50/40">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('rent')}
                                        className="inline-flex items-center gap-1 justify-end hover:text-blue-700 ml-auto"
                                    >
                                        Monthly Rent {sortIcon('rent')}
                                    </button>
                                </th>
                                <th className="py-2.5 px-3 text-right bg-cyan-50/50 border-r border-slate-200/80">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('paid')}
                                        className="inline-flex items-center gap-1 justify-end hover:text-cyan-700 ml-auto"
                                    >
                                        Deposit &amp; All-Time Paid {sortIcon('paid')}
                                    </button>
                                </th>

                                <th className="py-2.5 px-3 text-right bg-rose-50/40">
                                    <button
                                        type="button"
                                        onClick={() => onSortChange('balance')}
                                        className="inline-flex items-center gap-1 justify-end hover:text-rose-700 ml-auto"
                                    >
                                        FIFO Balance Due {sortIcon('balance')}
                                    </button>
                                </th>
                                <th className="py-2.5 px-3 text-center bg-emerald-50/40">Actions</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                            {paginatedTenants.map((t, idx) => {
                                const realBalance = tenantBalances[t.tenant_id] ?? t.balance ?? 0;
                                const penaltyAmt = tenantDetails[t.tenant_id]?.totalPenalty || 0;
                                const paidAllTime = tenantDetails[t.tenant_id]?.totalPaidAllTime || 0;
                                const hasArrears = realBalance > 0;
                                const isNewToday = (t.move_in_date || '').startsWith(today);
                                const isSelected = selectedIds.has(t.tenant_id);
                                const isExpanded = expandedTenants.has(t.tenant_id);
                                const tuList = tenantUnitsMap[t.tenant_id] || [];
                                const isVacNow = t.is_on_vacation && ['05', '06', '07', '08'].includes(currentMonth.slice(5, 7));
                                const currentNominalRent = getTenantMonthlyRentForMonth(t.monthly_rent || 0, t.notes, currentMonth);
                                const displayRent = isVacNow ? Math.round(currentNominalRent * 0.5) : currentNominalRent;
                                const rowComrades = parseComradesFromNotes(t.notes);
                                const rowComradeTotal = rowComrades.reduce((s, c) => s + (c.amount || 0), 0);
                                const rowNum = (page - 1) * pageSize + idx + 1;

                                return (
                                    <Fragment key={t.tenant_id}>
                                        <tr
                                            className={`transition-colors group hover:bg-purple-50/30 ${
                                                isSelected ? 'bg-indigo-50/60' : ''
                                            }`}
                                        >
                                            {/* Col 1: Select & Number Badge */}
                                            <td className={`${pad} text-center whitespace-nowrap`}>
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => onToggleSelectOne(t.tenant_id)}
                                                        className="text-slate-400 hover:text-purple-700 transition"
                                                    >
                                                        {isSelected ? (
                                                            <FiCheckSquare size={15} className="text-purple-700" />
                                                        ) : (
                                                            <FiSquare size={15} />
                                                        )}
                                                    </button>
                                                    <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-black text-slate-700 items-center justify-center">
                                                        {rowNum}
                                                    </span>
                                                </div>
                                            </td>

                                            {/* Col 2: Folio Code & Mobile App PIN */}
                                            <td className={`${pad} whitespace-nowrap`}>
                                                <div className="space-y-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenDossier(t)}
                                                        className="inline-flex items-center gap-1.5 font-mono font-black text-purple-700 bg-purple-50 hover:bg-purple-100 px-2 py-0.5 rounded-lg border border-purple-200/70 transition"
                                                    >
                                                        <LuReceipt size={11} />
                                                        TEN-{String(t.tenant_id).padStart(4, '0')}
                                                    </button>
                                                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
                                                        <LuKey size={10} className="text-indigo-500" />
                                                        <span>PIN: {t.mobile_pin || 'Auto'}</span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Col 3: Move-In & Tenure */}
                                            <td className={`${pad} whitespace-nowrap border-r border-slate-100 text-slate-700`}>
                                                <p className="font-bold text-slate-800">{formatShortDate(t.move_in_date)}</p>
                                                <div className="flex items-center gap-1 mt-0.5">
                                                    <span className="text-[10px] font-semibold text-slate-400">
                                                        {formatTenure(t.move_in_date)}
                                                    </span>
                                                    {isNewToday && (
                                                        <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                                                            NEW
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Col 4: Tenant Name, Avatar & National ID */}
                                            <td className={`${pad} bg-purple-50/15`}>
                                                <div className="flex items-center gap-2.5 min-w-[200px]">
                                                    <div className="relative flex-shrink-0">
                                                        {renderAvatar(t.tenant_name, t.status, compact ? 32 : 36)}
                                                        {isNewToday && (
                                                            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white animate-pulse" />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenDossier(t)}
                                                            className="font-black uppercase text-slate-900 hover:text-purple-700 hover:underline text-left truncate block max-w-[180px]"
                                                        >
                                                            {t.tenant_name}
                                                        </button>
                                                        <div className="flex flex-wrap items-center gap-1 text-[10px] mt-0.5">
                                                            <span className="font-mono text-slate-500">ID: {t.id_number || '—'}</span>
                                                            {t.is_on_vacation && (
                                                                <span className="px-1.5 py-0.2 rounded-full bg-violet-100 text-violet-800 font-extrabold">
                                                                    Vac 50%
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Col 5: Contact & Email */}
                                            <td className={`${pad} bg-purple-50/15 whitespace-nowrap`}>
                                                <div className="flex items-center gap-1.5 font-mono font-bold text-slate-800">
                                                    <span>{t.phone || '—'}</span>
                                                    {t.phone && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                navigator.clipboard.writeText(t.phone);
                                                                toast.success('Phone copied');
                                                            }}
                                                            title="Copy phone"
                                                            className="text-slate-400 hover:text-purple-700 transition"
                                                        >
                                                            <FiCopy size={11} />
                                                        </button>
                                                    )}
                                                </div>
                                                <p className="text-[10px] text-slate-500 truncate max-w-[155px] mt-0.5" title={t.email || ''}>
                                                    {t.email || (t.emergency_phone ? `Emerg: ${t.emergency_phone}` : 'No email')}
                                                </p>
                                            </td>

                                            {/* Col 6: Lease Status & Overdue Risk Age */}
                                            <td className={`${pad} bg-purple-50/20 border-r border-slate-100 whitespace-nowrap`}>
                                                <div className="flex flex-col items-start gap-1">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                                            t.status === 'Active'
                                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                                : 'bg-slate-100 text-slate-600 border-slate-200'
                                                        }`}
                                                    >
                                                        <span
                                                            className={`w-1.5 h-1.5 rounded-full ${
                                                                t.status === 'Active' ? 'bg-emerald-500' : 'bg-slate-400'
                                                            }`}
                                                        />
                                                        {t.status === 'Active' ? 'Active' : 'Archived'}
                                                    </span>
                                                    {renderMonthsBehindBadge(t.move_in_date, realBalance)}
                                                </div>
                                            </td>

                                            {/* Col 7: Estate & Unit(s) Badges */}
                                            <td className={`${pad} bg-blue-50/10 whitespace-nowrap`}>
                                                <p className="font-black text-slate-900 truncate max-w-[160px]">
                                                    {t.arms_locations?.location_name || 'Unassigned'}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 font-extrabold text-[10.5px] border border-slate-200/80">
                                                        {t.arms_units?.unit_name || 'No Unit'}
                                                    </span>
                                                    {tuList.length > 1 && (
                                                        <span
                                                            title={`Additional rooms: ${tuList
                                                                .filter((tu: any) => !tu.is_primary)
                                                                .map((tu: any) => tu.arms_units?.unit_name)
                                                                .join(', ')}`}
                                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-purple-200 bg-purple-50 text-purple-700 text-[10px] font-black cursor-help"
                                                        >
                                                            +{tuList.length - 1} rooms
                                                        </span>
                                                    )}
                                                    {rowComrades.length > 0 && (
                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[9.5px] font-bold">
                                                            +{rowComrades.length} com
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Col 8: Monthly Rent */}
                                            <td className={`${pad} text-right font-mono bg-blue-50/15 whitespace-nowrap`}>
                                                <p className="font-black text-slate-800">{fmt(displayRent)}</p>
                                                <div className="flex items-center justify-end gap-1 mt-0.5">
                                                    {isVacNow && (
                                                        <span className="px-1.5 py-0.2 rounded bg-violet-100 text-violet-700 text-[9px] font-black">
                                                            50% VAC
                                                        </span>
                                                    )}
                                                    {rowComradeTotal > 0 ? (
                                                        <span className="text-[9.5px] text-amber-700 font-bold">
                                                            incl. +{fmt(rowComradeTotal)}
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400">per month</span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Col 9: Security Deposit & Paid All-Time (Cyan Pill) */}
                                            <td className={`${pad} text-right font-mono bg-cyan-50/25 border-r border-slate-100 whitespace-nowrap`}>
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-cyan-100/80 text-cyan-900 font-black text-[11px]">
                                                    <LuHandCoins size={11} className="text-cyan-700" />
                                                    {fmt(paidAllTime)}
                                                </span>
                                                <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                                                    Dep: {fmt(t.deposit_paid || 0)}
                                                </p>
                                            </td>

                                            {/* Col 10: FIFO Balance Due */}
                                            <td className={`${pad} text-right font-mono bg-rose-50/15 whitespace-nowrap`}>
                                                {hasArrears ? (
                                                    <div>
                                                        <span className="text-sm font-black text-rose-700">{fmt(realBalance)}</span>
                                                        {penaltyAmt > 0 && (
                                                            <p className="text-[9.5px] font-black text-rose-600 mt-0.5">
                                                                +{fmt(penaltyAmt)} pen
                                                            </p>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-black text-[11px]">
                                                            KES 0 · Clear
                                                        </span>
                                                    </div>
                                                )}
                                            </td>

                                            {/* Col 11: Settlement & Management Actions (Exact Energy Pill Bar) */}
                                            <td className={`${pad} text-center bg-emerald-50/15 whitespace-nowrap`}>
                                                <div className="inline-flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenDossier(t)}
                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-extrabold transition"
                                                        title="Open Tenant Dossier & Statement"
                                                    >
                                                        <FiFileText size={11} /> Stmt
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => onToggleExpand(t.tenant_id)}
                                                        className={`p-1.5 rounded-full text-white transition shadow-xs ${
                                                            isExpanded ? 'bg-purple-700' : 'bg-slate-900 hover:bg-purple-700'
                                                        }`}
                                                        title="Expand month-by-month FIFO ledger"
                                                    >
                                                        {isExpanded ? <FiChevronUp size={12} /> : <FiChevronDown size={12} />}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenEdit(t)}
                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-extrabold transition"
                                                        title="Edit Tenant Profile & Units"
                                                    >
                                                        <FiEdit2 size={10} /> Edit
                                                    </button>

                                                    <Link
                                                        href={`/dashboard/payments?tenant=${encodeURIComponent(t.tenant_name || '')}`}
                                                        className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold transition shadow-xs"
                                                        title="Record Rent Payment"
                                                    >
                                                        Pay
                                                    </Link>

                                                    {t.phone && (
                                                        <a
                                                            href={`https://wa.me/${t.phone
                                                                .replace(/^0/, '254')
                                                                .replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                                                                hasArrears
                                                                    ? `Dear ${t.tenant_name}, your rent balance for Unit ${
                                                                          t.arms_units?.unit_name || ''
                                                                      } is ${fmt(realBalance)}. Kindly clear this balance promptly via M-Pesa. Thank you!`
                                                                    : `Hello ${t.tenant_name}, greetings from ${
                                                                          t.arms_locations?.location_name || 'ARMS'
                                                                      }.`
                                                            )}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            title="WhatsApp Tenant"
                                                            className="p-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
                                                        >
                                                            <FiSend size={11} />
                                                        </a>
                                                    )}

                                                    {t.status === 'Active' ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => onDeactivate(t.tenant_id, t.tenant_name)}
                                                            title="Move Out (Archive Tenant)"
                                                            className="p-1.5 rounded-full bg-rose-50 text-rose-500 border border-rose-200 hover:bg-rose-600 hover:text-white transition"
                                                        >
                                                            <FiUserX size={11} />
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => onDeletePermanently(t.tenant_id, t.tenant_name)}
                                                            title="Permanently Delete Tenant"
                                                            className="p-1.5 rounded-full bg-rose-100 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white transition"
                                                        >
                                                            <FiTrash2 size={11} />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>

                                        {/* Expandable Month-by-Month FIFO Ledger Drawer */}
                                        {isExpanded && (() => {
                                            const details = tenantDetails[t.tenant_id];
                                            const months = details?.allMonths || [];
                                            const totalPaid = details?.totalPaidAllTime || 0;
                                            const totalUnpaid = details?.totalUnpaid || 0;
                                            const pastArrears = months
                                                .filter((m: any) => m.month < currentMonth && m.balance > 0)
                                                .reduce((s: number, m: any) => s + m.balance, 0);
                                            const currentDue = months
                                                .filter((m: any) => m.month === currentMonth)
                                                .reduce((s: number, m: any) => s + m.balance, 0);

                                            return (
                                                <tr key={`exp-${t.tenant_id}`}>
                                                    <td colSpan={11} className="p-0 bg-slate-50">
                                                        <div className="p-5 border-t border-b border-purple-200 bg-gradient-to-b from-purple-50/45 to-[#f8fbff] space-y-4">
                                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                                <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                                                                    FIFO Month-by-Month Statement — {t.tenant_name}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onOpenDossier(t)}
                                                                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-900 text-white text-[10.5px] font-black hover:bg-purple-700 transition"
                                                                >
                                                                    <FiPrinter size={11} /> Full Printable Dossier
                                                                </button>
                                                            </div>

                                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                                                <div className="rounded-2xl p-3 border bg-white border-emerald-200 shadow-xs">
                                                                    <p className="text-[10px] font-black text-emerald-700 uppercase">Total Paid All-Time</p>
                                                                    <p className="text-sm font-black font-mono text-emerald-900 mt-0.5">{fmt(totalPaid)}</p>
                                                                </div>
                                                                <div className="rounded-2xl p-3 border bg-white border-amber-200 shadow-xs">
                                                                    <p className="text-[10px] font-black text-amber-700 uppercase">Prior Arrears</p>
                                                                    <p className="text-sm font-black font-mono text-amber-900 mt-0.5">{fmt(pastArrears)}</p>
                                                                </div>
                                                                <div className="rounded-2xl p-3 border bg-white border-blue-200 shadow-xs">
                                                                    <p className="text-[10px] font-black text-blue-700 uppercase">Current Month Due</p>
                                                                    <p className="text-sm font-black font-mono text-blue-900 mt-0.5">{fmt(currentDue)}</p>
                                                                </div>
                                                                <div
                                                                    className={`rounded-2xl p-3 border shadow-xs ${
                                                                        totalUnpaid > 0 ? 'bg-white border-rose-200' : 'bg-white border-emerald-200'
                                                                    }`}
                                                                >
                                                                    <p
                                                                        className={`text-[10px] font-black uppercase ${
                                                                            totalUnpaid > 0 ? 'text-rose-700' : 'text-emerald-700'
                                                                        }`}
                                                                    >
                                                                        Final Owed Balance
                                                                    </p>
                                                                    <p
                                                                        className={`text-sm font-black font-mono mt-0.5 ${
                                                                            totalUnpaid > 0 ? 'text-rose-900' : 'text-emerald-900'
                                                                        }`}
                                                                    >
                                                                        {fmt(totalUnpaid)}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                                                                <table className="w-full text-xs">
                                                                    <thead>
                                                                        <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                                                            <th className="px-3.5 py-2.5 text-left">Billing Period</th>
                                                                            <th className="px-3.5 py-2.5 text-right">Rent Due</th>
                                                                            <th className="px-3.5 py-2.5 text-right">FIFO Paid</th>
                                                                            <th className="px-3.5 py-2.5 text-right">Month Balance</th>
                                                                            <th className="px-3.5 py-2.5 text-center">Status</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y divide-slate-100">
                                                                        {months.length === 0 ? (
                                                                            <tr>
                                                                                <td colSpan={5} className="text-center py-4 text-slate-400">
                                                                                    No historical bills found
                                                                                </td>
                                                                            </tr>
                                                                        ) : (
                                                                            months.map((m: any, mi: number) => {
                                                                                const isPaid = m.status === 'Paid';
                                                                                const isCurrent = m.month === currentMonth;
                                                                                return (
                                                                                    <tr
                                                                                        key={mi}
                                                                                        className={`hover:bg-slate-50/60 ${
                                                                                            isPaid ? 'bg-emerald-50/25' : isCurrent ? 'bg-blue-50/25' : ''
                                                                                        }`}
                                                                                    >
                                                                                        <td className="px-3.5 py-2 font-bold text-slate-800">
                                                                                            {new Date(m.month + '-01').toLocaleDateString('en-US', {
                                                                                                month: 'short',
                                                                                                year: 'numeric',
                                                                                            })}
                                                                                            {m.isVacation && (
                                                                                                <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold">
                                                                                                    50% Vac
                                                                                                </span>
                                                                                            )}
                                                                                            {isCurrent && (
                                                                                                <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-bold">
                                                                                                    CURRENT
                                                                                                </span>
                                                                                            )}
                                                                                        </td>
                                                                                        <td className="px-3.5 py-2 text-right font-mono font-semibold text-slate-700">
                                                                                            {fmt(m.rent)}
                                                                                        </td>
                                                                                        <td className="px-3.5 py-2 text-right font-mono font-black text-emerald-600">
                                                                                            {fmt(m.paid)}
                                                                                        </td>
                                                                                        <td
                                                                                            className={`px-3.5 py-2 text-right font-mono font-black ${
                                                                                                m.balance > 0 ? 'text-rose-600' : 'text-emerald-600'
                                                                                            }`}
                                                                                        >
                                                                                            {m.balance > 0 ? fmt(m.balance) : 'Clear'}
                                                                                        </td>
                                                                                        <td className="px-3.5 py-2 text-center">
                                                                                            <span
                                                                                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black border ${
                                                                                                    isPaid
                                                                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                                                        : m.status === 'Partial'
                                                                                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                                                          : m.status === 'Unbilled'
                                                                                                            ? 'bg-slate-50 text-slate-500 border-slate-200'
                                                                                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                                                                                }`}
                                                                                            >
                                                                                                {m.status}
                                                                                            </span>
                                                                                        </td>
                                                                                    </tr>
                                                                                );
                                                                            })
                                                                        )}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })()}
                                    </Fragment>
                                );
                            })}
                        </tbody>

                        {/* Totals Summary Strip — Matches Energy DataGrid */}
                        <tfoot>
                            <tr className="border-t-2 border-slate-300 bg-gradient-to-r from-purple-50 via-blue-50 to-emerald-50 font-black font-mono text-xs text-slate-900">
                                <td
                                    colSpan={7}
                                    className="py-3 px-3 text-right uppercase text-[10.5px] text-slate-600 border-r border-slate-200"
                                >
                                    Filtered Roll Totals ({filteredTenants.length} tenants · {activeCount} active):
                                </td>
                                <td className="py-3 px-3 text-right text-blue-800 whitespace-nowrap">
                                    {fmt(totals.rent)}/mo
                                </td>
                                <td className="py-3 px-3 text-right text-cyan-800 border-r border-slate-200 whitespace-nowrap">
                                    <div>{fmt(totals.paid)}</div>
                                    <div className="text-[9.5px] text-slate-500 font-bold">Dep: {fmt(totals.deposit)}</div>
                                </td>
                                <td className="py-3 px-3 text-right text-rose-700 whitespace-nowrap">
                                    {fmt(totals.balance)}
                                </td>
                                <td className="py-3 px-3 text-center text-[10px] text-emerald-700 font-sans">
                                    {clearCount} Paid Up
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}

            {/* Shared Executive Aurora Numbered Pagination */}
            <AuroraPagination
                page={page}
                totalPages={totalPages}
                totalItems={filteredTenants.length}
                pageSize={pageSize}
                onPageChange={onPageChange}
                summaryLeft={
                    <div className="flex items-center gap-3">
                        <span>
                            Rent Roll: <b className="text-blue-700 font-mono">{fmt(totals.rent)}</b>
                        </span>
                        <span>·</span>
                        <span>
                            Arrears Due: <b className="text-rose-600 font-mono">{fmt(totals.balance)}</b>
                        </span>
                    </div>
                }
            />
        </div>
    );
}
