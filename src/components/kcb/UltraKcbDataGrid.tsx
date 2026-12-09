'use client';

import React, { useMemo } from 'react';
import { FiCheck, FiCopy, FiPhone, FiPrinter } from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuClock,
    LuCreditCard,
    LuFileSpreadsheet,
    LuFileText,
    LuLayers,
    LuRefreshCw,
    LuShield,
    LuSlidersHorizontal,
    LuSmartphone,
    LuSparkles,
    LuTriangleAlert,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect } from '@/components/ui/AuroraSelect';

export type KcbGatewayTab = 'settled' | 'telemetry';
export type KcbSortKey = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

export interface UltraKcbDataGridProps {
    activeTab: KcbGatewayTab;
    onTabChange: (tab: KcbGatewayTab) => void;
    settledCount: number;
    telemetryCount: number;
    pendingVerifyCount: number;
    pendingStkCount: number;

    // Settled tab data
    payments: any[];
    filteredPaymentsCount: number;
    page: number;
    pageSize: number;
    onPageChange: (nextPage: number) => void;
    onPageSizeChange: (nextSize: number) => void;
    compact: boolean;
    onToggleCompact: () => void;

    // Selection & Bulk Actions
    selectedIds: Set<number>;
    onToggleSelect: (paymentId: number) => void;
    onToggleSelectAllVisible: () => void;
    onClearSelection: () => void;
    onVerifySelected: () => void;
    onExportSelectedExcel: () => void;
    onExportSelectedPDF: () => void;
    bulkVerifying: boolean;

    // Row actions & enrichment maps
    verifyingId: number | null;
    onVerifySingle: (paymentId: number, tenantName: string, amount: number) => void;
    onViewReceipt: (payment: any) => void;
    onCopyText: (txt: string) => void;
    penaltyBalances: Record<number, { total: number; count: number; total_debt?: number }>;
    advanceBillsMap: Record<number, { amount_paid: number; month: string; status: string }>;
    parseNoteTag: (notes: string, tag: string) => number;
    cleanNoteDisplay: (notes: string) => string;
    formatDateTime: (iso: string) => { date: string; time: string; full: string };
    timeAgo: (iso: string) => string;
    scopeTotals: {
        amount: number;
        arrearsPaid: number;
        currentRent: number;
        pendingAmount: number;
    };
    sortBy: KcbSortKey;
    onSortChange: (nextSort: KcbSortKey) => void;

    // STK Telemetry tab data
    stkRequests: any[];
    filteredStkCount: number;
    stkPage: number;
    onStkPageChange: (nextPage: number) => void;
    checkingStkId: string | null;
    onCheckStkStatus: (stk: any) => void;
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

function getCurrentLocalMonth(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function UltraKcbDataGrid({
    activeTab,
    onTabChange,
    settledCount,
    telemetryCount,
    pendingVerifyCount,
    pendingStkCount,
    payments,
    filteredPaymentsCount,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    compact,
    onToggleCompact,
    selectedIds,
    onToggleSelect,
    onToggleSelectAllVisible,
    onClearSelection,
    onVerifySelected,
    onExportSelectedExcel,
    onExportSelectedPDF,
    bulkVerifying,
    verifyingId,
    onVerifySingle,
    onViewReceipt,
    onCopyText,
    penaltyBalances,
    advanceBillsMap,
    parseNoteTag,
    cleanNoteDisplay,
    formatDateTime,
    timeAgo,
    scopeTotals,
    sortBy,
    onSortChange,
    stkRequests,
    filteredStkCount,
    stkPage,
    onStkPageChange,
    checkingStkId,
    onCheckStkStatus,
}: UltraKcbDataGridProps) {
    const currentMo = useMemo(() => getCurrentLocalMonth(), []);
    const cellPy = compact ? 'py-2' : 'py-3';

    const totalPages = Math.max(1, Math.ceil(filteredPaymentsCount / pageSize));
    const totalStkPages = Math.max(1, Math.ceil(filteredStkCount / pageSize));

    const allVisibleSelected =
        payments.length > 0 && payments.every((p) => selectedIds.has(p.payment_id));

    const selectedUnverifiedCount = useMemo(
        () => payments.filter((p) => selectedIds.has(p.payment_id) && !p.is_verified).length,
        [payments, selectedIds]
    );

    const toggleDateSort = () =>
        onSortChange(sortBy === 'date_desc' ? 'date_asc' : 'date_desc');
    const toggleAmountSort = () =>
        onSortChange(sortBy === 'amount_desc' ? 'amount_asc' : 'amount_desc');

    return (
        <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.09)] overflow-hidden">
            {/* ── Top Switcher & Table Control Strip ── */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-[#f8faff] via-white to-[#f0fdf4]/70 flex items-center justify-between flex-wrap gap-3">
                {/* Dual Gateway Tabs */}
                <div className="flex items-center gap-1.5 flex-wrap bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70">
                    <button
                        type="button"
                        onClick={() => onTabChange('settled')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                            activeTab === 'settled'
                                ? 'bg-gradient-to-r from-[#071b45] via-emerald-700 to-teal-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                        }`}
                    >
                        <LuWallet size={13} />
                        <span>Settled KCB Inflow</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                                activeTab === 'settled'
                                    ? 'bg-white/20 text-white'
                                    : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                        >
                            {settledCount}
                        </span>
                        {pendingVerifyCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-slate-950">
                                {pendingVerifyCount} pending
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => onTabChange('telemetry')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                            activeTab === 'telemetry'
                                ? 'bg-gradient-to-r from-[#071b45] via-blue-700 to-indigo-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                        }`}
                    >
                        <LuSmartphone size={13} />
                        <span>Live STK Push Telemetry</span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                                activeTab === 'telemetry'
                                    ? 'bg-white/20 text-white'
                                    : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                        >
                            {telemetryCount}
                        </span>
                        {pendingStkCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-blue-500 text-white">
                                {pendingStkCount} live
                            </span>
                        )}
                    </button>
                </div>

                {/* Right Controls: Density + Rows/page */}
                <div className="flex items-center gap-2 flex-wrap ml-auto">
                    {activeTab === 'settled' && (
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
                    )}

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

            {/* ── Floating Bulk Selection Bar (Settled Tab Only) ── */}
            {activeTab === 'settled' && selectedIds.size > 0 && (
                <div className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-[#071b45] via-indigo-900 to-emerald-900 text-white flex items-center justify-between flex-wrap gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-black">
                        <span className="w-6 h-6 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center font-black text-[11px]">
                            {selectedIds.size}
                        </span>
                        <span>
                            {selectedIds.size} KCB payment{selectedIds.size === 1 ? '' : 's'} selected
                        </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {selectedUnverifiedCount > 0 && (
                            <button
                                type="button"
                                onClick={onVerifySelected}
                                disabled={bulkVerifying}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black bg-emerald-400 hover:bg-emerald-300 text-slate-950 transition disabled:opacity-50"
                            >
                                <FiCheck size={12} />
                                <span>
                                    {bulkVerifying ? 'Verifying…' : `Verify Selected (${selectedIds.size})`}
                                </span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onExportSelectedExcel}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black bg-emerald-600/90 hover:bg-emerald-500 text-white transition"
                        >
                            <LuFileSpreadsheet size={12} />
                            <span>Selected Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={onExportSelectedPDF}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black bg-rose-600/90 hover:bg-rose-500 text-white transition"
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

            {/* ══════════════════════════════════════════════════════════════════
                TAB 1: SETTLED KCB INFLOW & VERIFICATION AUDIT TABLE
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'settled' ? (
                <>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                                    <th className="py-2.5 px-3 bg-[#071b45] w-10 text-center">
                                        <input
                                            type="checkbox"
                                            checked={allVisibleSelected}
                                            onChange={onToggleSelectAllVisible}
                                            aria-label="Select all rows on page"
                                            className="w-3.5 h-3.5 rounded accent-emerald-400 cursor-pointer"
                                        />
                                    </th>
                                    <th className="py-2.5 px-3.5 bg-[#071b45]">Receipt / Checkout ID</th>
                                    <th
                                        onClick={toggleDateSort}
                                        className="py-2.5 px-3.5 bg-[#0f295c] cursor-pointer hover:bg-[#173673] transition select-none"
                                    >
                                        <span className="inline-flex items-center gap-1">
                                            Date &amp; Time <LuArrowUpDown size={10} />
                                        </span>
                                    </th>
                                    <th className="py-2.5 px-3.5 bg-[#4c1d95]">Tenant &amp; Phone</th>
                                    <th className="py-2.5 px-3.5 bg-[#1d4ed8]">Property &amp; Room</th>
                                    <th
                                        onClick={toggleAmountSort}
                                        className="py-2.5 px-3.5 bg-[#047857] text-right cursor-pointer hover:bg-[#059669] transition select-none"
                                    >
                                        <span className="inline-flex items-center justify-end gap-1">
                                            Inflow &amp; Balance <LuArrowUpDown size={10} />
                                        </span>
                                    </th>
                                    <th className="py-2.5 px-3.5 bg-[#0369a1]">FIFO Split &amp; Period</th>
                                    <th className="py-2.5 px-3.5 bg-[#b45309] text-center">Verification Audit</th>
                                    <th className="py-2.5 px-3.5 bg-[#071b45] text-right">Actions</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {payments.length === 0 ? (
                                    <tr>
                                        <td colSpan={9} className="py-16 text-center text-slate-400">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                                    <LuCreditCard size={22} />
                                                </div>
                                                <p className="font-black text-sm text-slate-700">
                                                    No KCB Buni transactions match these filters
                                                </p>
                                                <p className="text-xs text-slate-400">
                                                    Adjust your date range, estate, or search query above
                                                </p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    payments.map((p: any) => {
                                        const { date, time, full } = formatDateTime(p.payment_date);
                                        const tenant = p.arms_tenants;
                                        const tid = tenant?.tenant_id ?? p.tenant_id;
                                        const tenantName = tenant?.tenant_name || 'Tenant Payment';
                                        const unitName =
                                            tenant?.arms_units?.unit_name ||
                                            (tenant?.unit_id ? `Room ${tenant.unit_id}` : '—');
                                        const locationName =
                                            p.arms_locations?.location_name ||
                                            tenant?.arms_locations?.location_name ||
                                            '—';
                                        const phone = p.mpesa_phone || tenant?.phone || '—';
                                        const receipt = p.mpesa_receipt || p.reference_no || `KCB-${p.payment_id}`;
                                        const hasFallbackReceipt = receipt.startsWith('KCB-') || receipt.startsWith('ws_CO_');
                                        const checkoutRef = p.reference_no && p.reference_no !== receipt ? p.reference_no : '';

                                        const penTotal = tid ? penaltyBalances[tid]?.total || 0 : 0;
                                        const rawBal = Number(tenant?.balance || 0);
                                        const remDebt = Math.max(0, rawBal);
                                        const netDebt = remDebt + penTotal;

                                        const monthMatch = p.notes?.match(/\[Month:\s*(\d{4}-\d{2})\]/);
                                        const billingMonth = p.arms_billing?.billing_month;
                                        const payMonth =
                                            billingMonth ||
                                            (monthMatch ? monthMatch[1] : null) ||
                                            p.payment_date?.slice(0, 7);
                                        const periodLabel = payMonth
                                            ? new Date(`${payMonth}-02`).toLocaleDateString('en-US', {
                                                  month: 'short',
                                                  year: 'numeric',
                                              })
                                            : '—';

                                        const penaltyCleared = parseNoteTag(p.notes, 'PenaltyCleared');
                                        const creditTag = parseNoteTag(p.notes, 'Credit');
                                        const hasActiveCredit = rawBal < 0 && creditTag > 0;
                                        const advInfo = tid ? advanceBillsMap[tid] : null;
                                        const isFuturePeriod = Boolean(payMonth && payMonth > currentMo);
                                        const cleanedNotes = cleanNoteDisplay(p.notes || '');

                                        const isSelected = selectedIds.has(p.payment_id);
                                        const isVerifyingThis = verifyingId === p.payment_id;

                                        return (
                                            <tr
                                                key={p.payment_id}
                                                className={`transition-colors ${
                                                    isSelected
                                                        ? 'bg-emerald-50/75'
                                                        : 'hover:bg-gradient-to-r hover:from-blue-50/40 hover:to-emerald-50/40'
                                                }`}
                                            >
                                                {/* Checkbox */}
                                                <td className={`${cellPy} px-3 text-center`}>
                                                    <input
                                                        type="checkbox"
                                                        checked={isSelected}
                                                        onChange={() => onToggleSelect(p.payment_id)}
                                                        aria-label={`Select payment ${receipt}`}
                                                        className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                                                    />
                                                </td>

                                                {/* Receipt & Checkout Ref */}
                                                <td className={`${cellPy} px-3.5`}>
                                                    <div className="flex items-center gap-1.5">
                                                        <span
                                                            className={`font-mono font-black px-2 py-0.5 rounded-lg text-[11px] border ${
                                                                hasFallbackReceipt
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                    : 'bg-slate-100 text-slate-800 border-slate-200'
                                                            }`}
                                                        >
                                                            {receipt}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => onCopyText(receipt)}
                                                            title="Copy receipt code"
                                                            className="text-slate-400 hover:text-emerald-600 transition"
                                                        >
                                                            <FiCopy size={12} />
                                                        </button>
                                                    </div>
                                                    {checkoutRef && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onCopyText(checkoutRef)}
                                                            title={`Click to copy CheckoutID: ${checkoutRef}`}
                                                            className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 hover:text-blue-600 truncate max-w-[165px]"
                                                        >
                                                            <span>Ref: {checkoutRef.slice(0, 14)}…</span>
                                                        </button>
                                                    )}
                                                </td>

                                                {/* Date & Time */}
                                                <td className={`${cellPy} px-3.5 whitespace-nowrap`} title={full}>
                                                    <p className="font-extrabold text-slate-900">{date}</p>
                                                    <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                                                        <span>{time}</span>
                                                        <span className="text-emerald-600 font-bold">
                                                            · {timeAgo(p.payment_date)}
                                                        </span>
                                                    </p>
                                                </td>

                                                {/* Tenant & Phone */}
                                                <td className={`${cellPy} px-3.5`}>
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                                                            {tenantName.slice(0, 1).toUpperCase()}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p
                                                                className="font-extrabold text-slate-900 truncate max-w-[175px]"
                                                                title={tenantName}
                                                            >
                                                                {tenantName}
                                                            </p>
                                                            {phone !== '—' ? (
                                                                <a
                                                                    href={`tel:${phone}`}
                                                                    className="text-[10px] text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 font-mono font-semibold"
                                                                >
                                                                    <FiPhone size={9} />
                                                                    <span>{phone}</span>
                                                                </a>
                                                            ) : (
                                                                <span className="text-[10px] text-slate-400">
                                                                    No phone
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>

                                                {/* Property & Room */}
                                                <td className={`${cellPy} px-3.5`}>
                                                    <span className="inline-flex items-center gap-1 font-black text-[11px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200/80">
                                                        {unitName}
                                                    </span>
                                                    <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1 font-semibold truncate max-w-[155px]">
                                                        <LuBuilding2 size={10} className="text-slate-400 shrink-0" />
                                                        <span>{locationName}</span>
                                                    </p>
                                                </td>

                                                {/* Inflow & Tenant Balance */}
                                                <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                    <div className="font-black text-sm text-emerald-700 font-mono">
                                                        {fmt(p.amount)}
                                                    </div>
                                                    {netDebt > 0 ? (
                                                        <span className="inline-block mt-0.5 text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200/70">
                                                            Bal: {fmt(netDebt)}
                                                            {penTotal > 0 ? ' incl. penalty' : ''}
                                                        </span>
                                                    ) : rawBal < 0 ? (
                                                        <span className="inline-block mt-0.5 text-[10px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                                                            Credit: {fmt(Math.abs(rawBal))}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-block mt-0.5 text-[10px] font-bold text-emerald-700">
                                                            Cleared
                                                        </span>
                                                    )}
                                                </td>

                                                {/* FIFO Split & Period */}
                                                <td className={`${cellPy} px-3.5`}>
                                                    <div className="flex flex-wrap items-center gap-1 mb-0.5">
                                                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/70 text-[10px] font-black">
                                                            {periodLabel}
                                                        </span>
                                                        {isFuturePeriod && (
                                                            <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-black">
                                                                Advance
                                                            </span>
                                                        )}
                                                        {!isFuturePeriod && hasActiveCredit && (
                                                            <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[9px] font-black">
                                                                +{fmt(Math.min(creditTag, Math.abs(rawBal)))} Credit
                                                            </span>
                                                        )}
                                                        {!isFuturePeriod && !hasActiveCredit && advInfo && advInfo.amount_paid > 0 && (
                                                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black">
                                                                {advInfo.month} Adv
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                                                        {p.arrears_paid > 0 && (
                                                            <span className="font-bold text-rose-600">
                                                                Arr: {fmt(p.arrears_paid)}
                                                            </span>
                                                        )}
                                                        {p.current_rent_paid > 0 && (
                                                            <span className="font-bold text-emerald-700">
                                                                Rent: {fmt(p.current_rent_paid)}
                                                            </span>
                                                        )}
                                                        {penaltyCleared > 0 && (
                                                            <span className="font-bold text-amber-700">
                                                                Pen: {fmt(penaltyCleared)}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {cleanedNotes && (
                                                        <p
                                                            className="text-[10px] text-slate-400 truncate max-w-[180px] mt-0.5"
                                                            title={cleanedNotes}
                                                        >
                                                            {cleanedNotes}
                                                        </p>
                                                    )}
                                                </td>

                                                {/* Verification Audit */}
                                                <td className={`${cellPy} px-3.5 text-center whitespace-nowrap`}>
                                                    {p.is_verified ? (
                                                        <div className="inline-flex flex-col items-center">
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200"
                                                                title={
                                                                    p.verified_by
                                                                        ? `Verified by ${p.verified_by} (${p.verified_at || ''})`
                                                                        : 'Verified by Manager'
                                                                }
                                                            >
                                                                <FiCheck size={11} />
                                                                <span>Verified</span>
                                                            </span>
                                                            {p.verified_by && (
                                                                <span className="text-[9px] font-bold text-slate-400 mt-0.5 truncate max-w-[100px]">
                                                                    by {p.verified_by}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping inline-block" />
                                                            <span>Pending</span>
                                                        </span>
                                                    )}
                                                </td>

                                                {/* Actions */}
                                                <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {!p.is_verified && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    onVerifySingle(p.payment_id, tenantName, p.amount)
                                                                }
                                                                disabled={isVerifyingThis}
                                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-[11px] shadow-xs transition active:scale-95 disabled:opacity-50"
                                                            >
                                                                <FiCheck size={11} />
                                                                <span>{isVerifyingThis ? '…' : 'Verify'}</span>
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            onClick={() => onViewReceipt(p)}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200/80 font-black text-[11px] transition active:scale-95"
                                                            title="View Official KCB Rent Receipt"
                                                        >
                                                            <FiPrinter size={11} />
                                                            <span>Receipt</span>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>

                            {payments.length > 0 && (
                                <tfoot>
                                    <tr className="bg-[#f1f6fd] border-t-2 border-blue-100 text-[11px] font-black text-slate-700">
                                        <td colSpan={5} className="py-2.5 px-4 text-right uppercase tracking-wider">
                                            Filtered KCB Scope Totals ({filteredPaymentsCount} txns):
                                        </td>
                                        <td className="py-2.5 px-3.5 text-right font-mono text-emerald-700">
                                            {fmt(scopeTotals.amount)}
                                        </td>
                                        <td className="py-2.5 px-3.5 text-left">
                                            <span className="text-emerald-700 mr-2">
                                                Rent: {fmt(scopeTotals.currentRent)}
                                            </span>
                                            {scopeTotals.arrearsPaid > 0 && (
                                                <span className="text-rose-600">
                                                    Arr: {fmt(scopeTotals.arrearsPaid)}
                                                </span>
                                            )}
                                        </td>
                                        <td colSpan={2} className="py-2.5 px-3.5 text-center text-amber-700">
                                            {scopeTotals.pendingAmount > 0
                                                ? `Pending: ${fmt(scopeTotals.pendingAmount)}`
                                                : 'All Verified'}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>

                    <AuroraPagination
                        page={page}
                        totalPages={totalPages}
                        totalItems={filteredPaymentsCount}
                        pageSize={pageSize}
                        onPageChange={onPageChange}
                        summaryLeft={
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                <LuShield size={12} /> Total KCB Scope: {fmt(scopeTotals.amount)}
                            </span>
                        }
                    />
                </>
            ) : (
                /* ══════════════════════════════════════════════════════════════════
                    TAB 2: LIVE KCB STK PUSH TELEMETRY & CALLBACK SYNC
                ══════════════════════════════════════════════════════════════════ */
                <>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                                    <th className="py-2.5 px-3.5 bg-[#071b45]">Checkout Request ID</th>
                                    <th className="py-2.5 px-3.5 bg-[#0f295c]">Triggered Time</th>
                                    <th className="py-2.5 px-3.5 bg-[#4c1d95]">Tenant &amp; STK Phone</th>
                                    <th className="py-2.5 px-3.5 bg-[#1d4ed8]">Property &amp; Room</th>
                                    <th className="py-2.5 px-3.5 bg-[#047857] text-right">Amount Requested</th>
                                    <th className="py-2.5 px-3.5 bg-[#0369a1]">Gateway Response / Receipt</th>
                                    <th className="py-2.5 px-3.5 bg-[#b45309] text-center">STK State</th>
                                    <th className="py-2.5 px-3.5 bg-[#071b45] text-right">Live Sync</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {stkRequests.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-16 text-center text-slate-400">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                                    <LuSmartphone size={22} />
                                                </div>
                                                <p className="font-black text-sm text-slate-700">
                                                    No KCB STK push prompts match these filters
                                                </p>
                                                <p className="text-xs text-slate-400">
                                                    Send a new KCB STK Push or switch back to Settled Inflow
                                                </p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    stkRequests.map((stk: any) => {
                                        const { date, time } = formatDateTime(stk.created_at);
                                        const tenant = stk.arms_tenants;
                                        const tenantName = tenant?.tenant_name || `Tenant #${stk.tenant_id || '—'}`;
                                        const unitName = tenant?.arms_units?.unit_name || '—';
                                        const locName = tenant?.arms_locations?.location_name || '—';
                                        const phone = stk.phone || tenant?.phone || '—';
                                        const rawStatus = String(stk.status || 'Pending').toLowerCase();
                                        const isCompleted = rawStatus === 'completed' || rawStatus === 'success';
                                        const isFailed = rawStatus === 'failed' || rawStatus === 'cancelled';
                                        const checkoutId = stk.checkout_request_id || String(stk.id || '');
                                        const isChecking = checkingStkId === checkoutId;

                                        return (
                                            <tr
                                                key={checkoutId || stk.created_at}
                                                className="hover:bg-blue-50/40 transition-colors"
                                            >
                                                <td className={`${cellPy} px-3.5`}>
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-[11px]">
                                                            {checkoutId ? `${checkoutId.slice(0, 20)}…` : '—'}
                                                        </span>
                                                        {checkoutId && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onCopyText(checkoutId)}
                                                                title="Copy full CheckoutRequestID"
                                                                className="text-slate-400 hover:text-blue-600 transition"
                                                            >
                                                                <FiCopy size={12} />
                                                            </button>
                                                        )}
                                                    </div>
                                                    {stk.invoice_number && (
                                                        <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                                                            Inv: {stk.invoice_number}
                                                        </p>
                                                    )}
                                                </td>

                                                <td className={`${cellPy} px-3.5 whitespace-nowrap`}>
                                                    <p className="font-extrabold text-slate-900">{date}</p>
                                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                                        {time} · <span className="text-blue-600 font-bold">{timeAgo(stk.created_at)}</span>
                                                    </p>
                                                </td>

                                                <td className={`${cellPy} px-3.5`}>
                                                    <p className="font-extrabold text-slate-900 truncate max-w-[170px]">
                                                        {tenantName}
                                                    </p>
                                                    <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                                        {phone}
                                                    </p>
                                                </td>

                                                <td className={`${cellPy} px-3.5`}>
                                                    <span className="font-black text-[11px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200/80">
                                                        {unitName}
                                                    </span>
                                                    <p className="text-[10px] text-slate-500 mt-1">{locName}</p>
                                                </td>

                                                <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                    <span className="font-black text-sm font-mono text-slate-900">
                                                        {fmt(stk.amount_paid || stk.amount || 0)}
                                                    </span>
                                                </td>

                                                <td className={`${cellPy} px-3.5`}>
                                                    {stk.mpesa_receipt ? (
                                                        <span className="inline-flex items-center gap-1 font-mono font-black text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                                            Receipt: {stk.mpesa_receipt}
                                                        </span>
                                                    ) : (
                                                        <span className="text-[11px] text-slate-500 font-medium">
                                                            {stk.result_desc || (stk.result_code ? `Code ${stk.result_code}` : 'Awaiting M-Pesa PIN callback')}
                                                        </span>
                                                    )}
                                                </td>

                                                <td className={`${cellPy} px-3.5 text-center whitespace-nowrap`}>
                                                    {isCompleted ? (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                            <FiCheck size={11} />
                                                            <span>Completed</span>
                                                        </span>
                                                    ) : isFailed ? (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                                                            <LuTriangleAlert size={11} />
                                                            <span>Failed</span>
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-200">
                                                            <LuClock size={11} className="animate-pulse" />
                                                            <span>Pending</span>
                                                        </span>
                                                    )}
                                                </td>

                                                <td className={`${cellPy} px-3.5 text-right whitespace-nowrap`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => onCheckStkStatus(stk)}
                                                        disabled={isChecking || !checkoutId}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 font-black text-[11px] transition disabled:opacity-50"
                                                    >
                                                        <LuRefreshCw size={11} className={isChecking ? 'animate-spin' : ''} />
                                                        <span>{isChecking ? 'Checking…' : 'Sync Status'}</span>
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    <AuroraPagination
                        page={stkPage}
                        totalPages={totalStkPages}
                        totalItems={filteredStkCount}
                        pageSize={pageSize}
                        onPageChange={onStkPageChange}
                        summaryLeft={
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700">
                                <LuSparkles size={12} /> Showing live KCB Buni STK gateway prompts
                            </span>
                        }
                    />
                </>
            )}
        </div>
    );
}
