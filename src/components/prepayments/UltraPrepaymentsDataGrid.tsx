'use client';

import React, { useMemo } from 'react';
import { FiCheck, FiCopy, FiPhone, FiPrinter, FiShare2 } from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuCalendar,
    LuFileSpreadsheet,
    LuFileText,
    LuLayers,
    LuShield,
    LuSlidersHorizontal,
    LuSparkles,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect } from '@/components/ui/AuroraSelect';

export interface PrepaymentColumnConfig {
    key: string;
    label: string;
    visible: boolean;
}

export type PrepaymentTabKey = 'all' | 'Paid' | 'Partial' | 'Credit';
export type PrepaymentSortKey = 'amount_desc' | 'amount_asc' | 'date_desc' | 'date_asc' | 'name_asc';

export interface UltraPrepaymentsDataGridProps {
    records: any[];
    totalCount: number;
    filteredCount: number;
    tabCounts: Record<PrepaymentTabKey, number>;
    activeStatusTab: PrepaymentTabKey;
    onStatusTabChange: (tab: PrepaymentTabKey) => void;

    columns: PrepaymentColumnConfig[];
    compact: boolean;
    onToggleCompact: () => void;

    page: number;
    pageSize: number;
    onPageChange: (nextPage: number) => void;
    onPageSizeChange: (nextSize: number) => void;

    sortBy: PrepaymentSortKey;
    onSortChange: (nextSort: PrepaymentSortKey) => void;

    selectedIds: Set<string>;
    onToggleSelect: (recordId: string) => void;
    onToggleSelectAllVisible: () => void;
    onClearSelection: () => void;
    onExportSelectedExcel: () => void;
    onExportSelectedPDF: () => void;

    onCopyText: (txt: string) => void;
    onViewReceipt: (record: any) => void;
    onViewFolio: (record: any) => void;
    buildWhatsAppLink: (
        phone: string,
        tenantName: string,
        amount: number,
        month: string,
        unitName: string
    ) => string;
    formatDateTime: (iso: string) => { date: string; time: string; full: string };
    timeAgo: (iso: string) => string;
    scopeTotals: {
        totalAdvance: number;
        totalRemaining: number;
        creditSum: number;
    };
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

export function UltraPrepaymentsDataGrid({
    records,
    totalCount,
    filteredCount,
    tabCounts,
    activeStatusTab,
    onStatusTabChange,
    columns,
    compact,
    onToggleCompact,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    sortBy,
    onSortChange,
    selectedIds,
    onToggleSelect,
    onToggleSelectAllVisible,
    onClearSelection,
    onExportSelectedExcel,
    onExportSelectedPDF,
    onCopyText,
    onViewReceipt,
    onViewFolio,
    buildWhatsAppLink,
    formatDateTime,
    timeAgo,
    scopeTotals,
}: UltraPrepaymentsDataGridProps) {
    const isColVisible = (key: string) => columns.find((c) => c.key === key)?.visible ?? true;
    const visibleColumnCount = useMemo(
        () => columns.filter((c) => c.visible).length + 1, // +1 for selection checkbox
        [columns]
    );
    const cellPy = compact ? 'py-2' : 'py-3';
    const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));

    const allVisibleSelected =
        records.length > 0 && records.every((r) => selectedIds.has(String(r.record_id)));

    const toggleAmountSort = () =>
        onSortChange(sortBy === 'amount_desc' ? 'amount_asc' : 'amount_desc');
    const toggleDateSort = () =>
        onSortChange(sortBy === 'date_desc' ? 'date_asc' : 'date_desc');
    const toggleNameSort = () =>
        onSortChange(sortBy === 'name_asc' ? 'amount_desc' : 'name_asc');

    return (
        <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.09)] overflow-hidden">
            {/* ── Top Tab Switcher & Density Controls ── */}
            <div className="no-print px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-[#f8faff] via-white to-[#f0fdf4]/70 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-1.5 flex-wrap bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70">
                    {(
                        [
                            {
                                key: 'all',
                                label: 'All Prepayments',
                                count: totalCount,
                                activeCls: 'bg-gradient-to-r from-[#071b45] via-blue-700 to-emerald-600 text-white shadow-sm',
                            },
                            {
                                key: 'Paid',
                                label: '100% Covered',
                                count: tabCounts.Paid,
                                activeCls: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
                            },
                            {
                                key: 'Partial',
                                label: 'Partial Advance',
                                count: tabCounts.Partial,
                                activeCls: 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-sm',
                            },
                            {
                                key: 'Credit',
                                label: 'Active Credits',
                                count: tabCounts.Credit,
                                activeCls: 'bg-gradient-to-r from-purple-700 to-indigo-600 text-white shadow-sm',
                            },
                        ] as const
                    ).map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => onStatusTabChange(t.key)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition ${
                                activeStatusTab === t.key
                                    ? t.activeCls
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                            }`}
                        >
                            <span>{t.label}</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                                    activeStatusTab === t.key
                                        ? 'bg-white/20 text-white'
                                        : 'bg-white text-slate-700 border border-slate-200'
                                }`}
                            >
                                {t.count}
                            </span>
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 flex-wrap ml-auto">
                    <button
                        type="button"
                        onClick={onToggleCompact}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black border transition ${
                            compact
                                ? 'bg-blue-50 border-blue-200 text-blue-700'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-blue-200'
                        }`}
                    >
                        <LuSlidersHorizontal size={12} />
                        <span>{compact ? 'Compact' : 'Comfortable'}</span>
                    </button>

                    <div className="w-[126px]">
                        <AuroraSelect
                            value={String(pageSize)}
                            onChange={(val) => onPageSizeChange(Number(val) || 10)}
                            accentColor="emerald"
                            searchable={false}
                            options={[
                                { value: '10', label: '10 / page', badge: 'Default', badgeTone: 'emerald' },
                                { value: '25', label: '25 / page' },
                                { value: '50', label: '50 / page' },
                                { value: '100', label: '100 / page' },
                            ]}
                        />
                    </div>
                </div>
            </div>

            {/* ── Floating Multi-Row Bulk Export Bar ── */}
            {selectedIds.size > 0 && (
                <div className="no-print px-4 sm:px-5 py-2.5 bg-gradient-to-r from-[#071b45] via-indigo-900 to-emerald-900 text-white flex items-center justify-between flex-wrap gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-black">
                        <span className="w-6 h-6 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center font-black text-[11px]">
                            {selectedIds.size}
                        </span>
                        <span>
                            {selectedIds.size} advance record{selectedIds.size === 1 ? '' : 's'} selected
                        </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={onExportSelectedExcel}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black bg-emerald-500 hover:bg-emerald-400 text-white transition"
                        >
                            <LuFileSpreadsheet size={12} />
                            <span>Selected Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={onExportSelectedPDF}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black bg-rose-600 hover:bg-rose-500 text-white transition"
                        >
                            <LuFileText size={12} />
                            <span>Selected PDF</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClearSelection}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-bold bg-white/15 hover:bg-white/25 text-white transition"
                        >
                            <LuX size={12} />
                            <span>Clear</span>
                        </button>
                    </div>
                </div>
            )}

            {/* ── Multi-Band Executive DataGrid ── */}
            <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                    <thead>
                        <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                            <th className="no-print py-2.5 px-3 bg-[#071b45] w-10 text-center">
                                <input
                                    type="checkbox"
                                    checked={allVisibleSelected}
                                    onChange={onToggleSelectAllVisible}
                                    aria-label="Select all prepayment rows on page"
                                    className="w-3.5 h-3.5 rounded accent-emerald-400 cursor-pointer"
                                />
                            </th>
                            {isColVisible('receipt') && (
                                <th className="py-2.5 px-3.5 bg-[#071b45]">Receipt / Code</th>
                            )}
                            {isColVisible('tenant') && (
                                <th
                                    onClick={toggleNameSort}
                                    className="py-2.5 px-3.5 bg-[#4c1d95] cursor-pointer hover:bg-[#5b21b6] transition select-none"
                                >
                                    <span className="inline-flex items-center gap-1">
                                        Tenant &amp; Phone <LuArrowUpDown size={10} />
                                    </span>
                                </th>
                            )}
                            {isColVisible('property') && (
                                <th className="py-2.5 px-3.5 bg-[#1d4ed8]">Property &amp; Room</th>
                            )}
                            {isColVisible('baseRent') && (
                                <th className="py-2.5 px-3.5 bg-[#0f295c] text-right">Base Rent</th>
                            )}
                            {isColVisible('advancePaid') && (
                                <th
                                    onClick={toggleAmountSort}
                                    className="py-2.5 px-3.5 bg-[#047857] text-right cursor-pointer hover:bg-[#059669] transition select-none"
                                >
                                    <span className="inline-flex items-center justify-end gap-1">
                                        Advance Paid <LuArrowUpDown size={10} />
                                    </span>
                                </th>
                            )}
                            {isColVisible('targetPeriod') && (
                                <th className="py-2.5 px-3.5 bg-[#0f766e]">Future Period &amp; Coverage</th>
                            )}
                            {isColVisible('status') && (
                                <th className="py-2.5 px-3.5 bg-[#0369a1] text-center">Status</th>
                            )}
                            {isColVisible('currentDebt') && (
                                <th className="py-2.5 px-3.5 bg-[#9f1239] text-right">Current Due</th>
                            )}
                            {isColVisible('methodDate') && (
                                <th
                                    onClick={toggleDateSort}
                                    className="py-2.5 px-3.5 bg-[#b45309] cursor-pointer hover:bg-[#d97706] transition select-none"
                                >
                                    <span className="inline-flex items-center gap-1">
                                        Method &amp; Date <LuArrowUpDown size={10} />
                                    </span>
                                </th>
                            )}
                            {isColVisible('actions') && (
                                <th className="no-print py-2.5 px-3.5 bg-[#071b45] text-right">
                                    Actions
                                </th>
                            )}
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                        {records.length === 0 ? (
                            <tr>
                                <td colSpan={visibleColumnCount} className="py-16 text-center text-slate-400">
                                    <div className="flex flex-col items-center justify-center gap-2">
                                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                            <LuWallet size={22} />
                                        </div>
                                        <p className="font-black text-sm text-slate-700">
                                            No strictly future prepayments or active credits match these filters
                                        </p>
                                        <p className="text-xs text-slate-400">
                                            Only payments ahead of the active billing month appear here
                                        </p>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            records.map((r: any) => {
                                const recId = String(r.record_id);
                                const isSelected = selectedIds.has(recId);
                                const { date, full } = formatDateTime(r.payment_date);
                                const isMonthPeriod = /^\d{4}-\d{2}$/.test(String(r.target_month || ''));
                                const monthBadgeLabel = isMonthPeriod
                                    ? new Date(`${r.target_month}-02`).toLocaleDateString('en-US', {
                                          month: 'short',
                                          year: 'numeric',
                                      })
                                    : r.target_month;
                                const isFull = r.status === 'Paid';
                                const isPartial = r.status === 'Partial';
                                const isCredit = r.status === 'Credit';
                                const pct =
                                    r.monthly_rent > 0
                                        ? Math.min(100, Math.round(((r.advance_paid || 0) / r.monthly_rent) * 100))
                                        : isFull
                                        ? 100
                                        : 0;

                                return (
                                    <tr
                                        key={recId}
                                        className={`transition-colors ${
                                            isSelected
                                                ? 'bg-emerald-50/75'
                                                : 'hover:bg-gradient-to-r hover:from-blue-50/40 hover:to-emerald-50/40'
                                        }`}
                                    >
                                        <td className={`no-print ${cellPy} px-3 text-center`}>
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => onToggleSelect(recId)}
                                                aria-label={`Select prepayment for ${r.tenant_name}`}
                                                className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                                            />
                                        </td>

                                        {isColVisible('receipt') && (
                                            <td className={`${cellPy} px-3.5 font-mono font-bold whitespace-nowrap`}>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="bg-slate-100 px-2 py-0.5 rounded-lg text-[11px] text-slate-800 border border-slate-200">
                                                        {r.receipt_code || '—'}
                                                    </span>
                                                    {r.receipt_code && r.receipt_code !== '-' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onCopyText(r.receipt_code)}
                                                            title="Copy receipt code"
                                                            className="no-print text-slate-400 hover:text-emerald-600 transition"
                                                        >
                                                            <FiCopy size={12} />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        )}

                                        {isColVisible('tenant') && (
                                            <td className={`${cellPy} px-3.5`}>
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                                                        {(r.tenant_name || 'T').slice(0, 1).toUpperCase()}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p
                                                            className="font-extrabold text-slate-900 truncate max-w-[170px]"
                                                            title={r.tenant_name}
                                                        >
                                                            {r.tenant_name}
                                                        </p>
                                                        {r.phone && r.phone !== '—' ? (
                                                            <a
                                                                href={`tel:${r.phone}`}
                                                                className="text-[10px] text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 font-mono font-semibold"
                                                            >
                                                                <FiPhone size={9} />
                                                                <span>{r.phone}</span>
                                                            </a>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">
                                                                No phone
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                        )}

                                        {isColVisible('property') && (
                                            <td className={`${cellPy} px-3.5`}>
                                                <span className="inline-flex font-black text-[11px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200/80">
                                                    {r.unit_name}
                                                </span>
                                                <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1 font-semibold truncate max-w-[155px]">
                                                    <LuBuilding2 size={10} className="text-slate-400 shrink-0" />
                                                    <span>{r.location_name}</span>
                                                </p>
                                            </td>
                                        )}

                                        {isColVisible('baseRent') && (
                                            <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                <span className="font-bold text-xs text-slate-600 font-mono">
                                                    {fmt(r.monthly_rent)}
                                                </span>
                                            </td>
                                        )}

                                        {isColVisible('advancePaid') && (
                                            <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                <div className="font-black text-sm text-emerald-700 font-mono">
                                                    +{fmt(r.advance_paid)}
                                                </div>
                                                {r.advance_balance_remaining > 0 && (
                                                    <span className="inline-block mt-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                                        Rem: {fmt(r.advance_balance_remaining)}
                                                    </span>
                                                )}
                                            </td>
                                        )}

                                        {isColVisible('targetPeriod') && (
                                            <td className={`${cellPy} px-3.5`}>
                                                {isMonthPeriod ? (
                                                    <div className="space-y-1 min-w-[140px]">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200">
                                                                <LuCalendar size={10} />
                                                                <span>{monthBadgeLabel}</span>
                                                            </span>
                                                            <span className="text-[10px] font-black text-emerald-700">
                                                                {pct}%
                                                            </span>
                                                        </div>
                                                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${
                                                                    isFull
                                                                        ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                                                                        : 'bg-gradient-to-r from-amber-400 to-orange-500'
                                                                }`}
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200">
                                                            <LuSparkles size={10} />
                                                            <span>
                                                                {isCredit ? 'Overpayment Credit' : r.target_month}
                                                            </span>
                                                        </span>
                                                        <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                                            Active unconsumed balance
                                                        </p>
                                                    </div>
                                                )}
                                            </td>
                                        )}

                                        {isColVisible('status') && (
                                            <td className={`${cellPy} px-3.5 text-center whitespace-nowrap`}>
                                                {isFull ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                        <FiCheck size={11} />
                                                        <span>Fully Paid</span>
                                                    </span>
                                                ) : isPartial ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                                                        <span>Partial</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">
                                                        <span>Active Credit</span>
                                                    </span>
                                                )}
                                            </td>
                                        )}

                                        {isColVisible('currentDebt') && (
                                            <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                {r.current_tenant_balance > 0 ? (
                                                    <span className="font-mono font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200 text-xs">
                                                        {fmt(r.current_tenant_balance)}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                                        <FiCheck size={10} />
                                                        <span>Clear</span>
                                                    </span>
                                                )}
                                            </td>
                                        )}

                                        {isColVisible('methodDate') && (
                                            <td className={`${cellPy} px-3.5 whitespace-nowrap`} title={full}>
                                                <span className="font-extrabold text-slate-800 text-[11px]">
                                                    {r.payment_method || 'Advance'}
                                                </span>
                                                <p className="text-[10px] text-slate-400 mt-0.5">
                                                    {date} ·{' '}
                                                    <span className="text-emerald-600 font-bold">
                                                        {timeAgo(r.payment_date)}
                                                    </span>
                                                </p>
                                            </td>
                                        )}

                                        {isColVisible('actions') && (
                                            <td className={`no-print ${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {r.phone && r.phone !== '—' && (
                                                        <a
                                                            href={buildWhatsAppLink(
                                                                r.phone,
                                                                r.tenant_name,
                                                                r.advance_paid,
                                                                r.target_month,
                                                                r.unit_name
                                                            )}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white font-black text-[11px] border border-emerald-200 transition active:scale-95"
                                                            title="Send WhatsApp confirmation"
                                                        >
                                                            <FiShare2 size={11} />
                                                            <span className="hidden xl:inline">WhatsApp</span>
                                                        </a>
                                                    )}

                                                    <button
                                                        type="button"
                                                        onClick={() => onViewReceipt(r)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-black text-[11px] border border-slate-200/80 transition active:scale-95"
                                                        title="View Official Prepayment Receipt"
                                                    >
                                                        <FiPrinter size={11} />
                                                        <span>Receipt</span>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => onViewFolio(r)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white font-black text-[11px] border border-indigo-200 transition active:scale-95"
                                                        title="View Prepayment Folio Breakdown"
                                                    >
                                                        <LuLayers size={11} />
                                                        <span>Folio</span>
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })
                        )}
                    </tbody>

                    {records.length > 0 && (
                        <tfoot>
                            <tr className="bg-[#f1f6fd] border-t-2 border-blue-100 text-[11px] font-black text-slate-700">
                                <td colSpan={Math.max(1, visibleColumnCount - 4)} className="py-2.5 px-4 text-right uppercase tracking-wider">
                                    Filtered Prepayments Totals ({filteredCount} entries):
                                </td>
                                <td className="py-2.5 px-3.5 text-right font-mono text-emerald-700 whitespace-nowrap">
                                    +{fmt(scopeTotals.totalAdvance)}
                                </td>
                                <td className="py-2.5 px-3.5 text-left text-amber-700 whitespace-nowrap">
                                    {scopeTotals.totalRemaining > 0
                                        ? `Adv Rem: ${fmt(scopeTotals.totalRemaining)}`
                                        : 'Months Fully Settled'}
                                </td>
                                <td colSpan={2} className="py-2.5 px-3.5 text-center text-purple-700 whitespace-nowrap">
                                    Credits: {fmt(scopeTotals.creditSum)}
                                </td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            <AuroraPagination
                page={page}
                totalPages={totalPages}
                totalItems={filteredCount}
                pageSize={pageSize}
                onPageChange={onPageChange}
                summaryLeft={
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                        <LuShield size={12} /> Total Advance Scope: {fmt(scopeTotals.totalAdvance)}
                    </span>
                }
            />
        </div>
    );
}
