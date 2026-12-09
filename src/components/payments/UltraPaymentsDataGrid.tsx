'use client';

import React, { useMemo } from 'react';
import {
    FiClock,
    FiCopy,
    FiEdit2,
    FiPrinter,
    FiSend,
    FiTrash2,
} from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuCheck,
    LuCreditCard,
    LuDollarSign,
    LuFileSpreadsheet,
    LuFileText,
    LuLayers,
    LuShieldAlert,
    LuSlidersHorizontal,
    LuSmartphone,
    LuSparkles,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect } from '@/components/ui/AuroraSelect';

export type PaymentTabKey = 'all' | 'kcb' | 'cash' | 'mpesa' | 'bank';

export type PaymentSortKey =
    | 'date'
    | 'tenant'
    | 'location'
    | 'period'
    | 'amount'
    | 'arrearsPaid'
    | 'currentRent'
    | 'finalDebt'
    | 'method';

export interface UltraPaymentsDataGridProps {
    payments: any[];
    totalCount: number;
    filteredCount: number;
    tabCounts: Record<PaymentTabKey, number>;
    activeTab: PaymentTabKey;
    onTabChange: (tab: PaymentTabKey) => void;
    sortKey: PaymentSortKey;
    sortDir: 'asc' | 'desc';
    onSortChange: (key: PaymentSortKey) => void;
    page: number;
    perPage: number;
    onPageChange: (nextPage: number) => void;
    onPerPageChange: (nextPerPage: number) => void;
    compact: boolean;
    onToggleCompact: () => void;
    selectedIds: Set<number>;
    onToggleSelect: (paymentId: number) => void;
    onToggleSelectAllVisible: () => void;
    onClearSelection: () => void;
    onExportSelectedExcel: () => void;
    onExportSelectedPDF: () => void;
    penaltyBalances: Record<number, { total: number; count: number; total_debt?: number }>;
    advanceBillsMap: Record<number, { amount_paid: number; month: string; status: string }>;
    isKcbPayment: (p: any) => boolean;
    isMpesaDirect: (p: any) => boolean;
    parseNoteTag: (notes: string, tag: string) => number;
    cleanNoteDisplay: (notes: string) => string;
    buildWhatsAppLink: (phone: string, name: string, amount: number, months: string[]) => string;
    onViewReceipt: (p: any) => void;
    onEditPayment: (p: any) => void;
    onDeletePayment: (p: any) => void;
    onCopyCode: (code: string) => void;
    totals: {
        amount: number;
        arrearsPaid: number;
        currentRent: number;
        debt: number;
    };
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

export function UltraPaymentsDataGrid({
    payments,
    totalCount,
    filteredCount,
    tabCounts,
    activeTab,
    onTabChange,
    sortKey,
    sortDir,
    onSortChange,
    page,
    perPage,
    onPageChange,
    onPerPageChange,
    compact,
    onToggleCompact,
    selectedIds,
    onToggleSelect,
    onToggleSelectAllVisible,
    onClearSelection,
    onExportSelectedExcel,
    onExportSelectedPDF,
    penaltyBalances,
    advanceBillsMap,
    isKcbPayment,
    isMpesaDirect,
    parseNoteTag,
    buildWhatsAppLink,
    onViewReceipt,
    onEditPayment,
    onDeletePayment,
    onCopyCode,
    totals,
}: UltraPaymentsDataGridProps) {
    const totalPages = Math.max(1, Math.ceil(filteredCount / perPage));
    const visibleAllSelected = useMemo(
        () => payments.length > 0 && payments.every((p) => selectedIds.has(p.payment_id)),
        [payments, selectedIds]
    );

    const tabs: Array<{ key: PaymentTabKey; label: string; icon: React.ReactNode; activeBg: string }> = [
        {
            key: 'all',
            label: 'All Settlements',
            icon: <LuLayers size={13} />,
            activeBg: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)',
        },
        {
            key: 'kcb',
            label: 'KCB Buni STK',
            icon: <LuCreditCard size={13} />,
            activeBg: 'linear-gradient(95deg, #059669 0%, #0d9488 100%)',
        },
        {
            key: 'cash',
            label: 'Cash',
            icon: <LuDollarSign size={13} />,
            activeBg: 'linear-gradient(95deg, #d97706 0%, #f59e0b 100%)',
        },
        {
            key: 'mpesa',
            label: 'Direct M-Pesa',
            icon: <LuSmartphone size={13} />,
            activeBg: 'linear-gradient(95deg, #0891b2 0%, #06b6d4 100%)',
        },
        {
            key: 'bank',
            label: 'Bank & Cheque',
            icon: <LuBuilding2 size={13} />,
            activeBg: 'linear-gradient(95deg, #4338ca 0%, #7c3aed 100%)',
        },
    ];

    const sortBtn = (key: PaymentSortKey, label: string, align: 'left' | 'center' | 'right' = 'left') => {
        const isActive = sortKey === key;
        return (
            <button
                type="button"
                onClick={() => onSortChange(key)}
                className={`inline-flex items-center gap-1 font-extrabold uppercase tracking-wider text-[9.5px] transition group ${
                    isActive ? 'text-indigo-700' : 'text-slate-700 hover:text-indigo-700'
                } ${align === 'right' ? 'justify-end w-full' : align === 'center' ? 'justify-center w-full' : ''}`}
            >
                <span>{label}</span>
                <LuArrowUpDown
                    size={10}
                    className={
                        isActive
                            ? `text-indigo-600 transition-transform ${sortDir === 'asc' ? 'rotate-180' : ''}`
                            : 'text-slate-400 group-hover:text-indigo-500'
                    }
                />
            </button>
        );
    };

    const nowL = new Date();
    const currentMo = `${nowL.getFullYear()}-${String(nowL.getMonth() + 1).padStart(2, '0')}`;
    const cellPad = compact ? 'px-2.5 py-2' : 'px-3 py-3';

    return (
        <div className="relative bg-white/95 backdrop-blur-xl rounded-[26px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
            {/* Top Segmented Toolbar */}
            <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#f8faff] via-white to-[#f0fdf9] border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-1.5 flex-wrap bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70">
                    {tabs.map((tab) => {
                        const isActive = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => onTabChange(tab.key)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black transition-all ${
                                    isActive
                                        ? 'text-white shadow-md scale-[1.01]'
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                                }`}
                                style={isActive ? { background: tab.activeBg } : undefined}
                            >
                                {tab.icon}
                                <span>{tab.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-extrabold ${
                                        isActive ? 'bg-white/25 text-white' : 'bg-slate-200/80 text-slate-700'
                                    }`}
                                >
                                    {tabCounts[tab.key]}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Right Controls: Page size AuroraSelect + Density toggle */}
                <div className="flex items-center gap-2 ml-auto flex-wrap">
                    <div className="w-[132px]">
                        <AuroraSelect
                            value={perPage}
                            onChange={(v) => {
                                onPerPageChange(Number(v) || 10);
                                onPageChange(1);
                            }}
                            searchable={false}
                            accentColor="indigo"
                            options={[
                                { value: 10, label: '10 rows' },
                                { value: 15, label: '15 rows' },
                                { value: 25, label: '25 rows' },
                                { value: 50, label: '50 rows' },
                                { value: 100, label: '100 rows' },
                            ]}
                        />
                    </div>

                    <button
                        type="button"
                        onClick={onToggleCompact}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-[11px] font-black border transition shadow-xs ${
                            compact
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                        }`}
                        title="Switch between Compact and Comfortable row height"
                    >
                        <LuSlidersHorizontal size={12} />
                        <span>{compact ? 'Compact' : 'Comfortable'}</span>
                    </button>
                </div>
            </div>

            {/* Bulk Selection Action Dock */}
            {selectedIds.size > 0 && (
                <div className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-[#071b45] via-indigo-900 to-emerald-900 text-white flex items-center justify-between flex-wrap gap-2 animate-fadeIn">
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-white text-[11px] font-black shadow">
                            {selectedIds.size}
                        </span>
                        <span>
                            {selectedIds.size} settlement{selectedIds.size !== 1 ? 's' : ''} selected for batch export
                        </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={onExportSelectedExcel}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-black shadow transition"
                        >
                            <LuFileSpreadsheet size={12} />
                            <span>Export Excel ({selectedIds.size})</span>
                        </button>
                        <button
                            type="button"
                            onClick={onExportSelectedPDF}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-black shadow transition"
                        >
                            <LuFileText size={12} />
                            <span>Export PDF ({selectedIds.size})</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClearSelection}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition"
                        >
                            <LuX size={12} />
                            <span>Clear</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Multi-Band Grouped DataGrid */}
            <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[1440px]" style={{ fontSize: 11.5 }}>
                    <thead>
                        {/* Band Row */}
                        <tr className="text-[9.5px] font-black uppercase tracking-widest text-white">
                            <th
                                colSpan={3}
                                className="px-3 py-2 text-left border-r border-white/15"
                                style={{ background: 'linear-gradient(90deg, #071b45 0%, #0f172a 100%)' }}
                            >
                                📅 TIMESTAMP &amp; TENANT FOLIO
                            </th>
                            <th
                                colSpan={2}
                                className="px-3 py-2 text-center border-r border-white/15"
                                style={{ background: 'linear-gradient(90deg, #5b21b6 0%, #7c3aed 100%)' }}
                            >
                                🏢 ESTATE, UNIT &amp; BILLING PERIOD
                            </th>
                            <th
                                colSpan={4}
                                className="px-3 py-2 text-center border-r border-white/15"
                                style={{ background: 'linear-gradient(90deg, #047857 0%, #0d9488 100%)' }}
                            >
                                💰 TOTAL PAID, FIFO RENT SPLIT &amp; PREPAYMENT
                            </th>
                            <th
                                colSpan={7}
                                className="px-3 py-2 text-center"
                                style={{ background: 'linear-gradient(90deg, #be123c 0%, #1d4ed8 55%, #047857 100%)' }}
                            >
                                ⚡ PENALTY, BALANCE, CHANNEL &amp; AUDIT ACTIONS
                            </th>
                        </tr>

                        {/* Sortable Column Sub-Header Row */}
                        <tr className="bg-[#f4f7ff] border-b-2 border-slate-200 text-slate-700">
                            <th className="px-3 py-2.5 w-10 text-center bg-slate-50 border-r border-slate-100">
                                <button
                                    type="button"
                                    onClick={onToggleSelectAllVisible}
                                    className={`w-4 h-4 rounded flex items-center justify-center mx-auto border transition ${
                                        visibleAllSelected
                                            ? 'bg-indigo-600 border-indigo-600 text-white'
                                            : 'bg-white border-slate-300 hover:border-indigo-500'
                                    }`}
                                    title="Select all visible rows"
                                >
                                    {visibleAllSelected && <LuCheck size={10} />}
                                </button>
                            </th>
                            <th className="px-2.5 py-2.5 text-left whitespace-nowrap bg-slate-50/70">
                                {sortBtn('date', 'Date & Time')}
                            </th>
                            <th className="px-2.5 py-2.5 text-left whitespace-nowrap bg-indigo-50/50 border-r border-slate-200/70">
                                {sortBtn('tenant', 'Tenant Folio')}
                            </th>
                            <th className="px-2.5 py-2.5 text-left whitespace-nowrap bg-purple-50/50">
                                {sortBtn('location', 'Estate & Unit')}
                            </th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap bg-purple-50/70 border-r border-slate-200/70">
                                {sortBtn('period', 'Period', 'center')}
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-emerald-50/80">
                                {sortBtn('amount', 'Total Paid', 'right')}
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-orange-50/60">
                                {sortBtn('arrearsPaid', 'Arrears Paid', 'right')}
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-blue-50/60">
                                {sortBtn('currentRent', 'Current Rent', 'right')}
                            </th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap bg-teal-50/60 border-r border-slate-200/70">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-teal-800">
                                    Advance / Prepay
                                </span>
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-rose-50/50">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-rose-800">
                                    Rem. Debt
                                </span>
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-rose-50/70">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-rose-800">
                                    Late Penalty
                                </span>
                            </th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap bg-amber-50/70">
                                {sortBtn('finalDebt', 'Final Debt', 'right')}
                            </th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap bg-emerald-50/60">
                                {sortBtn('method', 'Channel', 'center')}
                            </th>
                            <th className="px-2.5 py-2.5 text-left whitespace-nowrap bg-slate-50">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-slate-600">
                                    Receipt / Ref
                                </span>
                            </th>
                            <th className="px-2.5 py-2.5 text-left whitespace-nowrap bg-slate-50">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-slate-600">
                                    Recorded By
                                </span>
                            </th>
                            <th className="px-3 py-2.5 text-center whitespace-nowrap bg-slate-100">
                                <span className="font-extrabold uppercase tracking-wider text-[9.5px] text-slate-700">
                                    Actions
                                </span>
                            </th>
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                        {payments.length === 0 ? (
                            <tr>
                                <td colSpan={16} className="text-center py-16 text-slate-400">
                                    <div className="flex flex-col items-center gap-2.5">
                                        <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center">
                                            <LuWallet size={26} />
                                        </div>
                                        <p className="text-sm font-black text-slate-700">
                                            {totalCount === 0
                                                ? 'No payments recorded yet'
                                                : 'No payment records match your active search filters'}
                                        </p>
                                        <p className="text-xs text-slate-400">
                                            Adjust your location, date range, channel tab, or search query
                                        </p>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            payments.map((p, idx) => {
                                const monthMatch = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
                                const timeMatch = p.notes?.match(/\[Time: (.+?)\]/);
                                const payTime = timeMatch
                                    ? timeMatch[1]
                                    : new Date(p.payment_date).toLocaleTimeString([], {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                      });
                                const arrearsPaid = p.arrears_paid || 0;
                                const currentRentPaid = p.current_rent_paid || 0;
                                const tenantBalance = p.arms_tenants?.balance || 0;
                                const arrearsRemaining = Math.max(0, tenantBalance);
                                const isKcb = isKcbPayment(p);
                                const isMpesa = isMpesaDirect(p);
                                const tid = p.arms_tenants?.tenant_id ?? p.tenant_id;
                                const pb = tid
                                    ? penaltyBalances[tid] || { total: 0, count: 0 }
                                    : { total: 0, count: 0 };
                                const penaltyTotal = pb.total || 0;
                                const finalDebt = arrearsRemaining + penaltyTotal;
                                const billingMonth = p.arms_billing?.billing_month;
                                const payMonth =
                                    billingMonth ||
                                    (monthMatch ? monthMatch[1] : null) ||
                                    p.payment_date?.slice(0, 7);
                                const isArrear = Boolean(payMonth && payMonth < currentMo);
                                const monthLabel = payMonth
                                    ? new Date(payMonth + '-02').toLocaleDateString('en-US', {
                                          month: 'short',
                                          year: 'numeric',
                                      })
                                    : '—';
                                const creditAmt = parseNoteTag(p.notes, 'Credit');
                                const isFuture = Boolean(payMonth && payMonth > currentMo);
                                const hasActiveNetCredit = creditAmt > 0 && Number(p.arms_tenants?.balance || 0) < 0;
                                const advInfo = tid ? advanceBillsMap[tid] : null;
                                const isSelected = selectedIds.has(p.payment_id);
                                const code = p.mpesa_receipt || p.reference_no || '';
                                const tName = p.arms_tenants?.tenant_name || '—';
                                const phone = p.arms_tenants?.phone || '';

                                return (
                                    <tr
                                        key={p.payment_id}
                                        className={`group transition-colors ${
                                            isSelected
                                                ? 'bg-indigo-50/70'
                                                : idx % 2 === 1
                                                ? 'bg-[#fafcff] hover:bg-indigo-50/40'
                                                : 'bg-white hover:bg-indigo-50/40'
                                        }`}
                                    >
                                        {/* 1. Checkbox */}
                                        <td className={`${cellPad} text-center border-r border-slate-100/80`}>
                                            <button
                                                type="button"
                                                onClick={() => onToggleSelect(p.payment_id)}
                                                className={`w-4 h-4 rounded flex items-center justify-center mx-auto border transition ${
                                                    isSelected
                                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                                        : 'bg-white border-slate-300 hover:border-indigo-500'
                                                }`}
                                                aria-label={`Select payment ${p.payment_id}`}
                                            >
                                                {isSelected && <LuCheck size={10} />}
                                            </button>
                                        </td>

                                        {/* 2. Date & Time */}
                                        <td className={`${cellPad} whitespace-nowrap`}>
                                            <div className="font-extrabold text-slate-900">
                                                {new Date(p.payment_date).toLocaleDateString('en-KE')}
                                            </div>
                                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5 font-mono">
                                                <FiClock size={10} /> {payTime}
                                            </div>
                                        </td>

                                        {/* 3. Tenant Folio */}
                                        <td
                                            className={`${cellPad} whitespace-nowrap border-r border-slate-100/90`}
                                        >
                                            <div className="flex items-center gap-2">
                                                <div
                                                    className="w-7 h-7 rounded-xl flex items-center justify-center text-[11px] font-black text-white shrink-0 shadow-xs"
                                                    style={{
                                                        background:
                                                            'linear-gradient(135deg, #4f46e5 0%, #059669 100%)',
                                                    }}
                                                >
                                                    {tName.charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="font-black text-slate-900 truncate max-w-[175px]">
                                                        {tName}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400 font-mono">
                                                        {phone || 'No phone'}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>

                                        {/* 4. Estate & Unit */}
                                        <td className={`${cellPad} whitespace-nowrap`}>
                                            <div className="font-bold text-slate-800">
                                                {p.arms_locations?.location_name || '—'}
                                            </div>
                                            <span className="inline-flex items-center px-1.5 py-0.2 rounded-md bg-purple-50 text-purple-700 border border-purple-200/80 text-[9.5px] font-extrabold font-mono mt-0.5">
                                                Room {p.arms_tenants?.arms_units?.unit_name || '—'}
                                            </span>
                                        </td>

                                        {/* 5. Billing Period */}
                                        <td
                                            className={`${cellPad} text-center whitespace-nowrap border-r border-slate-100/90`}
                                        >
                                            {!payMonth ? (
                                                <span className="text-slate-300">—</span>
                                            ) : isArrear ? (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                                    ⏰ {monthLabel}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                                    🏠 {monthLabel}
                                                </span>
                                            )}
                                        </td>

                                        {/* 6. Total Paid */}
                                        <td
                                            className={`${cellPad} text-right font-mono font-black text-emerald-700 whitespace-nowrap bg-emerald-50/45`}
                                        >
                                            {fmt(p.amount)}
                                        </td>

                                        {/* 7. Arrears Paid */}
                                        <td
                                            className={`${cellPad} text-right font-mono font-extrabold text-orange-700 whitespace-nowrap bg-orange-50/25`}
                                        >
                                            {arrearsPaid > 0 ? (
                                                fmt(arrearsPaid)
                                            ) : (
                                                <span className="text-slate-300 font-normal">—</span>
                                            )}
                                        </td>

                                        {/* 8. Current Rent Paid */}
                                        <td
                                            className={`${cellPad} text-right font-mono font-extrabold text-blue-700 whitespace-nowrap bg-blue-50/30`}
                                        >
                                            {currentRentPaid > 0 ? (
                                                fmt(currentRentPaid)
                                            ) : (
                                                <span className="text-slate-300 font-normal">—</span>
                                            )}
                                        </td>

                                        {/* 9. Prepayment / Advance */}
                                        <td
                                            className={`${cellPad} text-center whitespace-nowrap border-r border-slate-100/90`}
                                        >
                                            {isFuture ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-teal-50 text-teal-800 border border-teal-200">
                                                    📅 Advance Period
                                                </span>
                                            ) : hasActiveNetCredit ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-purple-50 text-purple-700 border border-purple-200">
                                                    <LuSparkles size={9} /> +{fmt(Math.min(creditAmt, Math.abs(Number(p.arms_tenants?.balance || 0))))} Credit
                                                </span>
                                            ) : advInfo && advInfo.amount_paid > 0 ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    ✓ Adv ({fmt(advInfo.amount_paid)})
                                                </span>
                                            ) : (
                                                <span className="text-slate-300 font-normal">—</span>
                                            )}
                                        </td>

                                        {/* 10. Rem Rent Debt */}
                                        <td className={`${cellPad} text-right font-mono font-bold whitespace-nowrap`}>
                                            {arrearsRemaining > 0 ? (
                                                <span className="text-rose-600 font-black">
                                                    {fmt(arrearsRemaining)}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-0.5 text-emerald-700 text-[10px] font-black">
                                                    ✓ Clear
                                                </span>
                                            )}
                                        </td>

                                        {/* 11. Late Penalty */}
                                        <td className={`${cellPad} text-right font-mono font-bold whitespace-nowrap`}>
                                            {penaltyTotal > 0 ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-rose-50 text-rose-700 border border-rose-200">
                                                    <LuShieldAlert size={10} />+{fmt(penaltyTotal)}
                                                    <span className="text-[8.5px] text-rose-500">
                                                        ({pb.count}d)
                                                    </span>
                                                </span>
                                            ) : (
                                                <span className="text-emerald-600 text-[10px] font-bold">
                                                    ✓ None
                                                </span>
                                            )}
                                        </td>

                                        {/* 12. Final Debt */}
                                        <td
                                            className={`${cellPad} text-right font-mono font-black whitespace-nowrap`}
                                        >
                                            {finalDebt > 0 ? (
                                                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-black text-[10.5px]">
                                                    {fmt(finalDebt)}
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black">
                                                    ✓ Settled
                                                </span>
                                            )}
                                        </td>

                                        {/* 13. Channel Badge */}
                                        <td className={`${cellPad} text-center whitespace-nowrap`}>
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                                                    isKcb
                                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-2xs'
                                                        : isMpesa
                                                        ? 'bg-cyan-50 text-cyan-800 border border-cyan-200'
                                                        : p.payment_method === 'Cash'
                                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                        : 'bg-purple-50 text-purple-800 border border-purple-200'
                                                }`}
                                            >
                                                {isKcb
                                                    ? '💳 KCB STK'
                                                    : isMpesa
                                                    ? '📱 M-Pesa'
                                                    : p.payment_method === 'Cash'
                                                    ? '💵 Cash'
                                                    : `🏦 ${p.payment_method || 'Bank'}`}
                                            </span>
                                        </td>

                                        {/* 14. Receipt / Ref */}
                                        <td
                                            className={`${cellPad} text-[10.5px] font-mono text-slate-700 whitespace-nowrap`}
                                        >
                                            <div className="flex items-center gap-1">
                                                {isKcb && p.mpesa_receipt && (
                                                    <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-sans">
                                                        KCB
                                                    </span>
                                                )}
                                                <span className="font-bold">{code || '—'}</span>
                                                {code && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onCopyCode(code)}
                                                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-indigo-600 transition p-0.5"
                                                        title="Copy receipt code"
                                                    >
                                                        <FiCopy size={11} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>

                                        {/* 15. Recorded By */}
                                        <td
                                            className={`${cellPad} text-[10.5px] text-slate-600 font-semibold whitespace-nowrap`}
                                        >
                                            {p.recorded_by === 'KCB Buni STK Auto' ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9.5px] font-black">
                                                    🤖 ARMS APK Auto
                                                </span>
                                            ) : (
                                                p.recorded_by || '—'
                                            )}
                                        </td>

                                        {/* 16. Actions Cluster */}
                                        <td className={`${cellPad} text-center whitespace-nowrap`}>
                                            <div className="flex items-center justify-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => onViewReceipt(p)}
                                                    className="w-7 h-7 rounded-xl flex items-center justify-center bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white border border-indigo-200/80 transition shadow-2xs"
                                                    title="Print Official Receipt"
                                                >
                                                    <FiPrinter size={12} />
                                                </button>
                                                {phone && (
                                                    <a
                                                        href={buildWhatsAppLink(
                                                            phone,
                                                            tName,
                                                            p.amount || 0,
                                                            payMonth ? [payMonth] : []
                                                        )}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="w-7 h-7 rounded-xl flex items-center justify-center bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200/80 transition shadow-2xs"
                                                        title="Send WhatsApp Receipt Notification"
                                                    >
                                                        <FiSend size={11} />
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => onEditPayment(p)}
                                                    className="w-7 h-7 rounded-xl flex items-center justify-center bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200/80 transition shadow-2xs"
                                                    title="Edit Payment (FIFO Recalc)"
                                                >
                                                    <FiEdit2 size={12} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onDeletePayment(p)}
                                                    className="w-7 h-7 rounded-xl flex items-center justify-center bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200/80 transition shadow-2xs"
                                                    title="Delete Payment"
                                                >
                                                    <FiTrash2 size={12} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>

                    {filteredCount > 0 && (
                        <tfoot>
                            <tr
                                className="text-white font-black text-[11px]"
                                style={{
                                    background: 'linear-gradient(90deg, #071b45 0%, #312e81 55%, #065f46 100%)',
                                }}
                            >
                                <td colSpan={5} className="px-4 py-3 text-right tracking-wide uppercase">
                                    Filtered Scope Totals ({filteredCount} Payments):
                                </td>
                                <td className="px-2.5 py-3 text-right font-mono text-emerald-300 whitespace-nowrap">
                                    {fmt(totals.amount)}
                                </td>
                                <td className="px-2.5 py-3 text-right font-mono text-amber-300 whitespace-nowrap">
                                    {fmt(totals.arrearsPaid)}
                                </td>
                                <td className="px-2.5 py-3 text-right font-mono text-sky-300 whitespace-nowrap">
                                    {fmt(totals.currentRent)}
                                </td>
                                <td colSpan={3} className="px-2.5 py-3 text-right font-mono text-rose-200 whitespace-nowrap">
                                    Active Tenant Arrears Scope:
                                </td>
                                <td className="px-2.5 py-3 text-right font-mono text-amber-200 whitespace-nowrap">
                                    {fmt(totals.debt)}
                                </td>
                                <td colSpan={4} className="px-3 py-3 text-center text-[10px] text-indigo-100">
                                    Page {page} of {totalPages} · {perPage}/page
                                </td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            {/* Executive Aurora Pagination */}
            <AuroraPagination
                page={page}
                totalPages={totalPages}
                totalItems={filteredCount}
                pageSize={perPage}
                onPageChange={onPageChange}
                summaryLeft={
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Collected Scope: <b className="text-emerald-700 font-mono">{fmt(totals.amount)}</b>
                    </span>
                }
            />
        </div>
    );
}
