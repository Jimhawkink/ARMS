'use client';

import React, { useMemo } from 'react';
import { FiCheckCircle, FiEdit2 } from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuFileSpreadsheet,
    LuFileText,
    LuShield,
    LuX,
    LuZap,
} from 'react-icons/lu';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect } from '@/components/ui/AuroraSelect';

export type PenaltyTabKey = 'all' | 'penalized' | 'paid' | 'waived';
export type PenaltySortKey = 'due_desc' | 'penalty_desc' | 'name_asc';

export interface UltraPenaltiesDataGridProps {
    monthTitle: string;
    tenants: any[];
    totalCount: number;
    filteredCount: number;
    tabCounts: Record<PenaltyTabKey, number>;
    statusTab: PenaltyTabKey;
    onStatusTabChange: (tab: PenaltyTabKey) => void;

    page: number;
    pageSize: number;
    onPageChange: (nextPage: number) => void;
    onPageSizeChange: (nextSize: number) => void;

    sortBy: PenaltySortKey;
    onSortChange: (nextSort: PenaltySortKey) => void;

    selectedIds: Set<number>;
    onToggleSelect: (tenantId: number) => void;
    onToggleSelectAllVisible: () => void;
    onClearSelection: () => void;
    onExportSelectedExcel: () => void;
    onExportSelectedPDF: () => void;

    daysElapsed: number;
    totals: {
        monthly_rent: number;
        rent_balance: number;
        total_penalty: number;
        total_due: number;
        overall_arrears: number;
    };

    onViewDetails: (tenant: any) => void;
    onEditPenalty: (tenant: any) => void;
    onWaivePenalty: (tenant: any) => void;
    onPayRent: (tenantId: number) => void;
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

export function UltraPenaltiesDataGrid({
    monthTitle,
    tenants,
    totalCount,
    filteredCount,
    tabCounts,
    statusTab,
    onStatusTabChange,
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
    daysElapsed,
    totals,
    onViewDetails,
    onEditPenalty,
    onWaivePenalty,
    onPayRent,
}: UltraPenaltiesDataGridProps) {
    const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
    const allVisibleSelected =
        tenants.length > 0 && tenants.every((t) => selectedIds.has(Number(t.tenant_id)));

    const selectedSummary = useMemo(() => {
        const chosen = tenants.filter((t) => selectedIds.has(Number(t.tenant_id)));
        return {
            count: chosen.length,
            due: chosen.reduce((s, t) => s + (Number(t.total_rent_plus_penalty) || 0), 0),
        };
    }, [tenants, selectedIds]);

    return (
        <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.09)] overflow-hidden">
            {/* ── Compact Control & Tab Bar ── */}
            <div className="no-print px-4 py-3 border-b border-slate-100 bg-gradient-to-r from-[#f8faff] via-white to-[#fff1f2]/50 flex items-center justify-between flex-wrap gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/70">
                        {(
                            [
                                {
                                    key: 'all',
                                    label: 'All Tenants',
                                    count: totalCount,
                                    activeCls: 'bg-gradient-to-r from-[#071b45] to-indigo-700 text-white shadow-xs',
                                },
                                {
                                    key: 'penalized',
                                    label: 'Penalized Only',
                                    count: tabCounts.penalized,
                                    activeCls: 'bg-gradient-to-r from-rose-600 to-orange-600 text-white shadow-xs',
                                },
                                {
                                    key: 'paid',
                                    label: 'Paid',
                                    count: tabCounts.paid,
                                    activeCls: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs',
                                },
                                {
                                    key: 'waived',
                                    label: 'Waived',
                                    count: tabCounts.waived,
                                    activeCls: 'bg-gradient-to-r from-slate-700 to-slate-900 text-white shadow-xs',
                                },
                            ] as const
                        ).map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                onClick={() => onStatusTabChange(t.key)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-black transition ${
                                    statusTab === t.key
                                        ? t.activeCls
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                                }`}
                            >
                                <span>{t.label}</span>
                                <span
                                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                                        statusTab === t.key
                                            ? 'bg-white/20 text-white'
                                            : 'bg-white text-slate-700 border border-slate-200'
                                    }`}
                                >
                                    {t.count}
                                </span>
                            </button>
                        ))}
                    </div>

                    <span className="text-[11px] font-bold text-slate-500 hidden sm:inline">
                        · {monthTitle}
                    </span>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                    <div className="w-[122px]">
                        <AuroraSelect
                            value={String(pageSize)}
                            onChange={(val) => onPageSizeChange(Number(val) || 35)}
                            accentColor="indigo"
                            searchable={false}
                            options={[
                                { value: '15', label: '15 / page' },
                                { value: '25', label: '25 / page' },
                                { value: '35', label: '35 / page', badge: 'Compact', badgeTone: 'blue' },
                                { value: '50', label: '50 / page' },
                                { value: '100', label: '100 / page' },
                            ]}
                        />
                    </div>
                </div>
            </div>

            {/* ── Multi-Select Floating Bar ── */}
            {selectedIds.size > 0 && (
                <div className="no-print px-4 py-2 bg-gradient-to-r from-[#071b45] via-rose-900 to-amber-900 text-white flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2 text-xs font-black">
                        <span className="w-5 h-5 rounded-full bg-rose-400 text-slate-950 flex items-center justify-center font-black text-[10px]">
                            {selectedIds.size}
                        </span>
                        <span>
                            {selectedIds.size} tenant{selectedIds.size === 1 ? '' : 's'} selected
                            {selectedSummary.due > 0 ? ` · ${fmt(selectedSummary.due)} visible scope` : ''}
                        </span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onExportSelectedExcel}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black bg-emerald-500 hover:bg-emerald-400 text-white transition"
                        >
                            <LuFileSpreadsheet size={12} />
                            <span>Selected Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={onExportSelectedPDF}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black bg-rose-500 hover:bg-rose-400 text-white transition"
                        >
                            <LuFileText size={12} />
                            <span>Selected PDF</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClearSelection}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/15 hover:bg-white/25 text-white transition"
                        >
                            <LuX size={11} />
                            <span>Clear</span>
                        </button>
                    </div>
                </div>
            )}

            {/* ── Compact Multi-Band Penalties Table (Preserves Tight Row Dimensions) ── */}
            <div className="overflow-x-auto">
                <table className="w-full border-collapse" style={{ fontSize: 11 }}>
                    <thead>
                        <tr className="text-[9.5px] font-black uppercase tracking-wider text-white">
                            <th className="no-print py-2 px-2 bg-[#071b45] w-7 text-center">
                                <input
                                    type="checkbox"
                                    checked={allVisibleSelected}
                                    onChange={onToggleSelectAllVisible}
                                    aria-label="Select all penalty rows on page"
                                    className="w-3.5 h-3.5 rounded accent-rose-400 cursor-pointer"
                                />
                            </th>
                            <th className="py-2 px-2 bg-[#071b45] text-center">#</th>
                            <th
                                onClick={() => onSortChange(sortBy === 'name_asc' ? 'due_desc' : 'name_asc')}
                                className="py-2 px-2.5 bg-[#4c1d95] text-left whitespace-nowrap cursor-pointer hover:bg-[#5b21b6] transition select-none"
                            >
                                <span className="inline-flex items-center gap-1">
                                    Tenant <LuArrowUpDown size={9} />
                                </span>
                            </th>
                            <th className="py-2 px-2.5 bg-[#0f766e] text-left whitespace-nowrap">Unit / Estate</th>
                            <th className="py-2 px-2.5 bg-[#047857] text-left whitespace-nowrap">Base Rent</th>
                            <th className="py-2 px-2.5 bg-[#1d4ed8] text-left whitespace-nowrap">Unpaid Rent</th>
                            <th className="py-2 px-2.5 bg-[#c2410c] text-center whitespace-nowrap">Penalty Overdue</th>
                            <th className="py-2 px-2.5 bg-[#334155] text-left whitespace-nowrap">Rate</th>
                            <th
                                onClick={() => onSortChange(sortBy === 'penalty_desc' ? 'due_desc' : 'penalty_desc')}
                                className="py-2 px-2.5 bg-[#be123c] text-left whitespace-nowrap cursor-pointer hover:bg-[#e11d48] transition select-none"
                            >
                                <span className="inline-flex items-center gap-1">
                                    Total Penalty <LuArrowUpDown size={9} />
                                </span>
                            </th>
                            <th
                                onClick={() => onSortChange('due_desc')}
                                className="py-2 px-2.5 bg-[#059669] text-left whitespace-nowrap cursor-pointer hover:bg-[#10b981] transition select-none"
                            >
                                <span className="inline-flex items-center gap-1">
                                    Rent + Penalty <LuArrowUpDown size={9} />
                                </span>
                            </th>
                            <th className="py-2 px-2.5 bg-[#b45309] text-left whitespace-nowrap">Total Debt</th>
                            <th className="py-2 px-2.5 bg-[#6d28d9] text-center whitespace-nowrap">Status</th>
                            <th className="no-print py-2 px-2.5 bg-[#071b45] text-center whitespace-nowrap">Actions</th>
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                        {tenants.length === 0 ? (
                            <tr>
                                <td colSpan={13} className="text-center py-12 text-slate-400 text-xs">
                                    <FiCheckCircle className="inline text-emerald-500 mr-1.5" size={16} />
                                    No penalties recorded for these filters. All tenants cleared rent on time!
                                </td>
                            </tr>
                        ) : (
                            tenants.map((t, idx) => {
                                const rowNum = (page - 1) * pageSize + idx + 1;
                                const hasPenalty = t.penalty_days > 0;
                                const isSelected = selectedIds.has(Number(t.tenant_id));

                                return (
                                    <tr
                                        key={t.tenant_id}
                                        className={`transition-colors ${
                                            isSelected
                                                ? 'bg-rose-50/75'
                                                : 'hover:bg-[#fafbff]'
                                        }`}
                                    >
                                        <td className="no-print px-2 py-2 text-center">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => onToggleSelect(Number(t.tenant_id))}
                                                aria-label={`Select ${t.tenant_name}`}
                                                className="w-3.5 h-3.5 rounded accent-rose-600 cursor-pointer"
                                            />
                                        </td>

                                        <td className="px-2 py-2 text-center text-slate-400 font-mono text-[10px] whitespace-nowrap">
                                            {rowNum}
                                        </td>

                                        <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-nowrap">
                                            <div className="font-bold text-slate-900 leading-tight">{t.tenant_name}</div>
                                            <div className="text-[10px] text-slate-400 font-mono leading-tight">{t.phone || '-'}</div>
                                        </td>

                                        <td className="px-2.5 py-2 text-slate-600 whitespace-nowrap">
                                            <div className="flex items-center gap-1 leading-tight">
                                                <span className="font-bold text-slate-800">{t.unit_name}</span>
                                                {t.is_shared && (
                                                    <span
                                                        className="px-1.5 py-0 rounded-full text-[8px] font-bold bg-violet-100 text-violet-700 border border-violet-200"
                                                        title="Shared / custom rent differs from base unit rent"
                                                    >
                                                        Shared/Custom
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[10px] text-slate-400 leading-tight">· {t.location_name}</span>
                                        </td>

                                        <td className="px-2.5 py-2 font-semibold text-slate-700 whitespace-nowrap font-mono">
                                            {fmt(t.monthly_rent)}
                                        </td>

                                        <td className="px-2.5 py-2 font-bold text-blue-700 whitespace-nowrap font-mono">
                                            {fmt(t.rent_balance)}
                                        </td>

                                        <td className="px-2.5 py-2 text-center whitespace-nowrap">
                                            {hasPenalty ? (
                                                <button
                                                    type="button"
                                                    onClick={() => onViewDetails(t)}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition cursor-pointer"
                                                    title="Click to view fee breakdown"
                                                >
                                                    <LuZap size={9} /> 10% Late Fee
                                                </button>
                                            ) : (
                                                <span className="text-slate-400 text-[10px]">—</span>
                                            )}
                                        </td>

                                        <td className="px-2.5 py-2 text-slate-500 font-semibold text-[10px] whitespace-nowrap">
                                            {hasPenalty ? '10% Flat' : '—'}
                                        </td>

                                        <td className="px-2.5 py-2 font-bold text-rose-600 whitespace-nowrap font-mono">
                                            {t.total_penalty > 0 ? (
                                                <div className="flex items-center gap-1">
                                                    <span>+{fmt(t.total_penalty)}</span>
                                                    {t.is_penalty_mismatched && (
                                                        <span
                                                            className="px-1 py-0 rounded text-[8px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
                                                            title={`10% of tenant monthly rent is ${fmt(t.expected_tenant_penalty)}`}
                                                        >
                                                            ≠10%
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-slate-300 font-normal">KES 0</span>
                                            )}
                                        </td>

                                        <td className="px-2.5 py-2 font-extrabold text-emerald-700 whitespace-nowrap font-mono">
                                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                {fmt(t.total_rent_plus_penalty)}
                                            </span>
                                        </td>

                                        <td
                                            className="px-2.5 py-2 font-bold whitespace-nowrap font-mono"
                                            style={{ color: t.overall_arrears > 0 ? '#be123c' : '#059669' }}
                                        >
                                            {fmt(t.overall_arrears)}
                                        </td>

                                        <td className="px-2.5 py-2 text-center whitespace-nowrap">
                                            {hasPenalty ? (
                                                t.paid_late_after_grace ? (
                                                    <span
                                                        className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300"
                                                        title="Rent paid on/after 6th — 10% late fee due"
                                                    >
                                                        Paid Late (6th+) · Fee Due
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                        Active Penalty
                                                    </span>
                                                )
                                            ) : t.paid_amount > 0 ? (
                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    Penalty Paid ({fmt(t.paid_amount)})
                                                </span>
                                            ) : t.waived_amount > 0 ? (
                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                                    Waived
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    Clear
                                                </span>
                                            )}
                                        </td>

                                        <td className="no-print px-2.5 py-2 text-center whitespace-nowrap">
                                            <div className="flex items-center justify-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => onViewDetails(t)}
                                                    className="px-1.5 py-0.5 text-[9px] font-bold rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition"
                                                    title="Audit penalty details"
                                                >
                                                    Details
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onEditPenalty(t)}
                                                    className="px-1.5 py-0.5 text-[9px] font-bold rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition inline-flex items-center gap-0.5"
                                                    title="Adjust / recalculate penalty"
                                                >
                                                    <FiEdit2 size={9} /> Edit
                                                </button>
                                                {hasPenalty && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onWaivePenalty(t)}
                                                        className="px-1.5 py-0.5 text-[9px] font-bold rounded border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700 transition"
                                                        title="Waive penalty"
                                                    >
                                                        Waive
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => onPayRent(t.tenant_id)}
                                                    className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-600 hover:bg-emerald-700 text-white transition"
                                                    title="Log Payment"
                                                >
                                                    Pay
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>

                    <tfoot>
                        <tr className="bg-[#f1f6fd] border-t-2 border-blue-100 font-bold" style={{ fontSize: 11 }}>
                            <td colSpan={4} className="px-2.5 py-2 text-slate-700 whitespace-nowrap">
                                TOTALS ({filteredCount} tenants)
                            </td>
                            <td className="px-2.5 py-2 font-bold text-slate-800 whitespace-nowrap font-mono">
                                {fmt(totals.monthly_rent)}
                            </td>
                            <td className="px-2.5 py-2 font-bold text-blue-700 whitespace-nowrap font-mono">
                                {fmt(totals.rent_balance)}
                            </td>
                            <td className="px-2.5 py-2 text-center text-rose-600 whitespace-nowrap">
                                {daysElapsed}d elapsed
                            </td>
                            <td />
                            <td className="px-2.5 py-2 font-bold text-rose-600 whitespace-nowrap font-mono">
                                +{fmt(totals.total_penalty)}
                            </td>
                            <td className="px-2.5 py-2 font-extrabold text-emerald-700 whitespace-nowrap font-mono">
                                {fmt(totals.total_due)}
                            </td>
                            <td className="px-2.5 py-2 font-bold text-rose-700 whitespace-nowrap font-mono">
                                {fmt(totals.overall_arrears)}
                            </td>
                            <td colSpan={2} />
                        </tr>
                    </tfoot>
                </table>
            </div>

            <AuroraPagination
                page={page}
                totalPages={totalPages}
                totalItems={filteredCount}
                pageSize={pageSize}
                onPageChange={onPageChange}
                summaryLeft={
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                        <LuShield size={12} /> Total Due (Rent + Penalty): {fmt(totals.total_due)}
                    </span>
                }
            />
        </div>
    );
}
