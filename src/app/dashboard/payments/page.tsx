'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
    getPayments,
    deletePayment,
    updatePaymentFull,
    getTenants,
    getLocations,
    getMpesaTransactions,
    getKcbStkRequests,
    getActivePenaltiesMap,
    getSettings,
    supabase,
} from '@/lib/supabase';
import toast from 'react-hot-toast';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import {
    FiPlus,
    FiEdit2,
    FiTrash2,
    FiX,
    FiCalendar,
    FiChevronLeft,
    FiChevronRight,
    FiSmartphone,
} from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuCalendar,
    LuCheck,
    LuCreditCard,
    LuDollarSign,
    LuFileSpreadsheet,
    LuFileText,
    LuLayers,
    LuRefreshCw,
    LuSearch,
    LuShield,
    LuSmartphone,
    LuSparkles,
    LuTrendingUp,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';
import RentReceipt from '@/components/RentReceipt';
import PaymentModal from '@/components/PaymentModal';
import AddChargeModal from '@/components/AddChargeModal';
import { topProgress } from '@/components/TopProgressBar';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraPaymentsDataGrid,
    type PaymentTabKey,
    type PaymentSortKey,
} from '@/components/payments/UltraPaymentsDataGrid';
import {
    exportPaymentsToExcel,
    exportPaymentsToPDF,
    type PaymentExportRow,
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
import { Doughnut, Bar } from 'react-chartjs-2';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

// ── Helpers ───────────────────────────────────────────────────────────────────
const parseNoteTag = (notes: string, tag: string): number => {
    if (!notes) return 0;
    const m = notes.match(new RegExp(`\\[${tag}:(\\d+(?:\\.\\d+)?)\\]`));
    return m ? parseFloat(m[1]) : 0;
};

const cleanNoteDisplay = (notes: string) =>
    (notes || '')
        .replace(/\[Month:[^\]]+\]/g, '')
        .replace(/\[Time:[^\]]+\]/g, '')
        .replace(/\[ArrearsPaid:[^\]]+\]/g, '')
        .replace(/\[CurrentRentPaid:[^\]]+\]/g, '')
        .replace(/\[BillsCleared:[^\]]+\]/g, '')
        .replace(/\[ArrearMonths:[^\]]+\]/g, '')
        .replace(/\[PenaltyCleared:[^\]]+\]/g, '')
        .replace(/\[Credit:[^\]]+\]/g, '')
        .trim();

const buildWhatsAppLink = (phone: string, name: string, amount: number, months: string[]) => {
    const fmtKsh = (n: number) => `Ksh ${n.toLocaleString()}`;
    const monthLabels = months.map((m) => {
        try {
            return new Date(m + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        } catch {
            return m;
        }
    });
    const msg = [
        `🏠 *ARMS Rent Payment Confirmation*`,
        `━━━━━━━━━━━━━━━━`,
        `Dear *${name}*,`,
        ``,
        `Your rent payment of *${fmtKsh(amount)}* has been successfully recorded.`,
        `📅 Allocation Period: ${monthLabels.join(', ') || 'Current Month'}`,
        ``,
        `Thank you for paying on time! 🙏`,
        `━━━━━━━━━━━━━━━━`,
        `📞 Alpha Rental Management System`,
    ].join('\n');
    const wap = phone.replace(/^0/, '254').replace(/[^0-9]/g, '');
    return `https://wa.me/${wap}?text=${encodeURIComponent(msg)}`;
};

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

const isKcbPayment = (p: any) =>
    p.payment_method === 'KCB Buni' ||
    p.payment_method === 'KCB' ||
    p.payment_method === 'stk_push' ||
    p.payment_method?.startsWith('KCB') ||
    p.recorded_by === 'KCB Buni STK Auto';

const isMpesaDirect = (p: any) =>
    (p.payment_method === 'M-Pesa' || p.payment_method?.startsWith('Jenga')) && !isKcbPayment(p);

const isBankPayment = (p: any) =>
    p.payment_method === 'Bank Transfer' ||
    p.payment_method?.includes('Equitel') ||
    p.payment_method === 'Cheque';

// ══════════════════════════════════════════════════════════════
// EXECUTIVE AURORA DATE PICKER MODAL
// ══════════════════════════════════════════════════════════════
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS_LONG = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function MaterialDatePicker({
    value,
    onConfirm,
    onCancel,
    label,
}: {
    value: string;
    onConfirm: (d: string) => void;
    onCancel: () => void;
    label: string;
}) {
    const today = new Date();
    const init = value ? new Date(value + 'T12:00:00') : today;
    const [viewYear, setViewYear] = useState(init.getFullYear());
    const [viewMonth, setViewMonth] = useState(init.getMonth());
    const [selected, setSelected] = useState<Date | null>(value ? new Date(value + 'T12:00:00') : null);
    const [mode, setMode] = useState<'calendar' | 'year'>('calendar');
    const yearListRef = useRef<HTMLDivElement>(null);

    const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
    const firstDay = (y: number, m: number) => new Date(y, m, 1).getDay();
    const years = Array.from({ length: 120 }, (_, i) => 1960 + i);

    useEffect(() => {
        if (mode === 'year' && yearListRef.current) {
            const el = yearListRef.current.querySelector(`[data-year="${viewYear}"]`);
            el?.scrollIntoView({ block: 'center' });
        }
    }, [mode, viewYear]);

    const cells: (number | null)[] = [];
    const fd = firstDay(viewYear, viewMonth);
    for (let i = 0; i < fd; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth(viewYear, viewMonth); d++) cells.push(d);

    const isSelected = (d: number) =>
        selected &&
        selected.getFullYear() === viewYear &&
        selected.getMonth() === viewMonth &&
        selected.getDate() === d;

    const isToday = (d: number) =>
        today.getFullYear() === viewYear &&
        today.getMonth() === viewMonth &&
        today.getDate() === d;

    const selectDay = (d: number) => setSelected(new Date(viewYear, viewMonth, d));

    const confirmDate = () => {
        if (!selected) return;
        const y = selected.getFullYear();
        const m = String(selected.getMonth() + 1).padStart(2, '0');
        const d = String(selected.getDate()).padStart(2, '0');
        onConfirm(`${y}-${m}-${d}`);
    };

    const selDay = selected?.getDate();
    const selMonth = selected ? MONTHS_SHORT[selected.getMonth()] : '';
    const selYear = selected?.getFullYear();
    const selDow = selected ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][selected.getDay()] : '';

    return (
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#071b45]/60 backdrop-blur-md animate-fadeIn p-3"
            onClick={onCancel}
        >
            <div
                className="bg-white rounded-[28px] border-2 border-white shadow-[0_24px_70px_rgba(7,27,69,0.45)] overflow-hidden w-[340px] select-none animate-scaleUp"
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    className="px-6 pt-5 pb-4 text-white"
                    style={{ background: 'linear-gradient(125deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                >
                    <p className="text-emerald-200 text-[10px] font-black uppercase tracking-widest mb-1">{label}</p>
                    <button
                        type="button"
                        onClick={() => setMode((m) => (m === 'calendar' ? 'year' : 'calendar'))}
                        className="text-white text-3xl font-black leading-none hover:opacity-85 transition"
                    >
                        {selected ? (
                            <span>
                                {selDow}, {selMonth} {selDay}
                            </span>
                        ) : (
                            <span className="text-indigo-200 text-xl">Select a date</span>
                        )}
                    </button>
                    <p className="text-indigo-100 text-xs font-bold mt-1">{selYear || viewYear}</p>
                </div>

                {mode === 'year' ? (
                    <div ref={yearListRef} className="h-64 overflow-y-auto px-4 py-2">
                        {years.map((y) => (
                            <button
                                key={y}
                                data-year={y}
                                type="button"
                                onClick={() => {
                                    setViewYear(y);
                                    setMode('calendar');
                                }}
                                className={`w-full text-center py-2 rounded-xl text-sm font-bold transition ${
                                    y === viewYear
                                        ? 'text-white bg-gradient-to-r from-indigo-600 to-emerald-600 shadow-xs'
                                        : 'text-slate-600 hover:bg-indigo-50'
                                }`}
                            >
                                {y}
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="px-4 pt-3.5 pb-2.5">
                        <div className="flex items-center justify-between mb-3">
                            <button
                                type="button"
                                onClick={() => {
                                    if (viewMonth === 0) {
                                        setViewMonth(11);
                                        setViewYear((y) => y - 1);
                                    } else {
                                        setViewMonth((m) => m - 1);
                                    }
                                }}
                                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-indigo-50 hover:text-indigo-600 flex items-center justify-center text-slate-600 transition"
                            >
                                <FiChevronLeft size={16} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('year')}
                                className="text-sm font-black text-slate-800 hover:text-indigo-600 transition flex items-center gap-1"
                            >
                                {MONTHS_LONG[viewMonth]} {viewYear}
                                <span className="text-slate-400 text-xs">▾</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (viewMonth === 11) {
                                        setViewMonth(0);
                                        setViewYear((y) => y + 1);
                                    } else {
                                        setViewMonth((m) => m + 1);
                                    }
                                }}
                                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-indigo-50 hover:text-indigo-600 flex items-center justify-center text-slate-600 transition"
                            >
                                <FiChevronRight size={16} />
                            </button>
                        </div>

                        <div className="grid grid-cols-7 mb-1">
                            {DAYS.map((d, i) => (
                                <div key={i} className="text-center text-[11px] font-extrabold text-slate-400 py-1">
                                    {d}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-y-0.5">
                            {cells.map((d, i) => (
                                <div key={i} className="flex items-center justify-center h-9">
                                    {d !== null && (
                                        <button
                                            type="button"
                                            onClick={() => selectDay(d)}
                                            className={`w-9 h-9 rounded-full text-xs font-black transition ${
                                                isSelected(d)
                                                    ? 'text-white shadow-md'
                                                    : isToday(d)
                                                    ? 'border-2 border-emerald-500 text-emerald-700 hover:bg-emerald-50'
                                                    : 'text-slate-700 hover:bg-indigo-50'
                                            }`}
                                            style={
                                                isSelected(d)
                                                    ? { background: 'linear-gradient(135deg, #4f46e5, #059669)' }
                                                    : undefined
                                            }
                                        >
                                            {d}
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="px-4 py-2 text-xs font-black text-slate-500 hover:text-slate-800 hover:bg-white rounded-full transition"
                    >
                        CANCEL
                    </button>
                    <button
                        type="button"
                        onClick={confirmDate}
                        disabled={!selected}
                        className={`px-5 py-2 text-xs font-black rounded-full transition ${
                            selected
                                ? 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white shadow-sm hover:opacity-95'
                                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                    >
                        APPLY DATE
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function PaymentsPage() {
    const [payments, setPayments] = useState<any[]>([]);
    const [tenants, setTenants] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [kcbRequests, setKcbRequests] = useState<any[]>([]);
    const [penaltyBalances, setPenaltyBalances] = useState<Record<number, { total: number; count: number; total_debt?: number }>>({});
    const [advanceBillsMap, setAdvanceBillsMap] = useState<Record<number, { amount_paid: number; month: string; status: string }>>({});
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    // Modals
    const [showPayModal, setShowPayModal] = useState(false);
    const [payModalInitialMethod, setPayModalInitialMethod] = useState<string>('Cash');
    const [showAddChargeModal, setShowAddChargeModal] = useState(false);
    const [addChargeTenantId, setAddChargeTenantId] = useState<number | null>(null);
    const [locationId, setLocationId] = useState<number | null>(null);
    const [showReceipt, setShowReceipt] = useState<any>(null);
    const [editingPayment, setEditingPayment] = useState<any>(null);
    const [editForm, setEditForm] = useState({
        amount: '',
        payment_method: 'Cash',
        payment_month: '',
        mpesa_receipt: '',
        mpesa_phone: '',
        reference_no: '',
        notes_display: '',
    });
    const [deletingPayment, setDeletingPayment] = useState<any>(null);
    const [actionLoading, setActionLoading] = useState(false);

    // Filters, Sorting, Selection & Pagination (default 10 rows per page)
    const [filterMethodTab, setFilterMethodTab] = useState<PaymentTabKey>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [filterLocation, setFilterLocation] = useState<string>('');
    const [filterDateFrom, setFilterDateFrom] = useState('');
    const [filterDateTo, setFilterDateTo] = useState('');
    const [showDatePicker, setShowDatePicker] = useState<'from' | 'to' | null>(null);
    const [sortKey, setSortKey] = useState<PaymentSortKey>('date');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
    const [compact, setCompact] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(10);
    useGlobalSearchSync((q) => { setSearchQuery(q); setPage(1); });

    const loadData = useCallback(async (locId?: number | null, forceRefresh = false, silent = false) => {
        if (!silent) setLoading(true);
        topProgress.start();
        try {
            const [p, t, l, , k, penMap, settingsRows] = await Promise.all([
                getPayments({ locationId: locId ?? undefined }, forceRefresh),
                getTenants(locId ?? undefined, forceRefresh),
                getLocations(forceRefresh),
                getMpesaTransactions(false),
                getKcbStkRequests(30),
                getActivePenaltiesMap(true),
                getSettings().catch(() => []),
            ]);
            setPayments(p || []);
            setTenants((t || []).filter((te: any) => te.status === 'Active'));
            setLocations(l || []);
            setKcbRequests(k || []);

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

            const balMap: Record<number, { total: number; count: number; total_debt?: number }> = {};
            if (penMap) {
                Object.entries(penMap).forEach(([tid, val]: [string, any]) => {
                    balMap[Number(tid)] = {
                        total: val.total_penalty || 0,
                        count: val.penalty_days || 0,
                        total_debt: val.total_debt,
                    };
                });
            }
            setPenaltyBalances(balMap);

            // Fetch strictly future advance bills (> current local billing month)
            try {
                const nowL = new Date();
                const currentMo = `${nowL.getFullYear()}-${String(nowL.getMonth() + 1).padStart(2, '0')}`;
                const { data: advBills } = await supabase
                    .from('arms_billing')
                    .select('tenant_id, billing_month, amount_paid, status')
                    .gt('billing_month', currentMo)
                    .gt('amount_paid', 0);

                const advMap: Record<number, { amount_paid: number; month: string; status: string }> = {};
                (advBills || []).forEach((b: any) => {
                    advMap[b.tenant_id] = { amount_paid: b.amount_paid, month: b.billing_month, status: b.status };
                });
                setAdvanceBillsMap(advMap);
            } catch {
                // non-fatal
            }
        } catch {
            toast.error('Failed to load payment records');
        } finally {
            topProgress.done();
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const saved = localStorage.getItem('arms_location');
        const lid = saved ? parseInt(saved) : null;
        setLocationId(lid);
        loadData(lid);
        const handler = (e: any) => {
            setLocationId(e.detail);
            loadData(e.detail);
        };
        window.addEventListener('arms-location-change', handler);
        return () => window.removeEventListener('arms-location-change', handler);
    }, [loadData]);

    const openPaymentModal = (method: 'Cash' | 'stk_push') => {
        setPayModalInitialMethod(method);
        setShowPayModal(true);
    };

    const handleDeleteConfirm = async () => {
        if (!deletingPayment) return;
        setActionLoading(true);
        topProgress.start();
        try {
            await deletePayment(deletingPayment.payment_id);
            toast.success('Payment deleted and tenant balance restored');
            setDeletingPayment(null);
            loadData(locationId, true, true);
        } catch (err: any) {
            toast.error(err.message || 'Delete failed');
        } finally {
            topProgress.done();
            setActionLoading(false);
        }
    };

    const handleEditSave = async () => {
        if (!editingPayment) return;
        if (!editForm.amount || parseFloat(editForm.amount) <= 0) {
            toast.error('Amount must be greater than zero');
            return;
        }
        if (!editForm.payment_month) {
            toast.error('Payment month is required');
            return;
        }
        setActionLoading(true);
        topProgress.start();
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            await updatePaymentFull(editingPayment.payment_id, {
                amount: parseFloat(editForm.amount),
                payment_method: editForm.payment_method,
                payment_month: editForm.payment_month,
                mpesa_receipt: editForm.mpesa_receipt || undefined,
                mpesa_phone: editForm.mpesa_phone || undefined,
                reference_no: editForm.reference_no || undefined,
                notes: editForm.notes_display,
                recorded_by: user.name || undefined,
            });
            toast.success('Payment updated & billing balances recalculated via FIFO!');
            setEditingPayment(null);
            loadData(locationId, true, true);
        } catch (err: any) {
            toast.error(err.message || 'Update failed');
        } finally {
            topProgress.done();
            setActionLoading(false);
        }
    };

    const viewReceipt = (p: any) => {
        const monthMatch = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
        const arrearsPaid = parseNoteTag(p.notes, 'ArrearsPaid');
        const currentRentPaid = parseNoteTag(p.notes, 'CurrentRentPaid');
        setShowReceipt({
            payment_id: p.payment_id,
            tenant_name: p.arms_tenants?.tenant_name || '-',
            phone: p.arms_tenants?.phone || '',
            id_number: p.arms_tenants?.id_number || '',
            unit_name: p.arms_tenants?.arms_units?.unit_name || '-',
            location_name: p.arms_locations?.location_name || '-',
            monthly_rent: p.arms_tenants?.monthly_rent || 0,
            amount: p.amount,
            payment_method: p.payment_method,
            mpesa_receipt: p.mpesa_receipt || '',
            payment_date: p.payment_date,
            payment_month: monthMatch ? monthMatch[1] : '',
            balance_before: p.amount + (p.arms_tenants?.balance || 0),
            balance_after: p.arms_tenants?.balance || 0,
            recorded_by: p.recorded_by || '',
            arrears_paid: arrearsPaid,
            current_rent_paid: currentRentPaid || p.amount - arrearsPaid,
        });
    };

    // ── Metrics & Channel Partitions ──────────────────────────────────────────
    const totalAll = useMemo(() => payments.reduce((s, p) => s + (p.amount || 0), 0), [payments]);
    const todayStr = new Date().toISOString().split('T')[0];
    const todayPayments = useMemo(() => payments.filter((p) => p.payment_date?.startsWith(todayStr)), [payments, todayStr]);
    const todayTotal = todayPayments.reduce((s, p) => s + (p.amount || 0), 0);
    const todayCount = todayPayments.length;

    const totalArrearsPaid = useMemo(() => payments.reduce((s, p) => s + (p.arrears_paid || 0), 0), [payments]);
    const totalCurrentRentPaid = useMemo(() => payments.reduce((s, p) => s + (p.current_rent_paid || 0), 0), [payments]);

    const kcbPayments = useMemo(() => payments.filter(isKcbPayment), [payments]);
    const mpesaOnlyPayments = useMemo(() => payments.filter(isMpesaDirect), [payments]);
    const cashPayments = useMemo(() => payments.filter((p) => p.payment_method === 'Cash'), [payments]);
    const bankPayments = useMemo(() => payments.filter(isBankPayment), [payments]);

    const kcbTotal = useMemo(() => kcbPayments.reduce((s, p) => s + (p.amount || 0), 0), [kcbPayments]);
    const mpesaTotal = useMemo(() => mpesaOnlyPayments.reduce((s, p) => s + (p.amount || 0), 0), [mpesaOnlyPayments]);
    const cashTotal = useMemo(() => cashPayments.reduce((s, p) => s + (p.amount || 0), 0), [cashPayments]);
    const bankTotal = useMemo(() => bankPayments.reduce((s, p) => s + (p.amount || 0), 0), [bankPayments]);
    const kcbAdoptionRate = totalAll > 0 ? Math.round((kcbTotal / totalAll) * 100) : 0;
    const avgTicket = payments.length > 0 ? Math.round(totalAll / payments.length) : 0;
    const dailyPace = Math.round(todayTotal > 0 ? todayTotal : totalAll / Math.max(payments.length, 1));

    const kcbCompletedCount = kcbRequests.filter((r: any) => r.status === 'Completed').length;
    const kcbSuccessRate = kcbRequests.length > 0 ? Math.round((kcbCompletedCount / kcbRequests.length) * 100) : 100;

    // Sparkline series from recent settlements (chronological slice up to 14 pts)
    const sparkSeries = useMemo(() => {
        const recent = [...payments].slice(0, 14).reverse();
        return {
            amount: recent.map((p) => Number(p.amount) || 0),
            arrears: recent.map((p) => Number(p.arrears_paid) || 0),
            current: recent.map((p) => Number(p.current_rent_paid) || 0),
            kcb: recent.map((p) => (isKcbPayment(p) ? Number(p.amount) || 0 : 0)),
        };
    }, [payments]);

    // Location & Sort AuroraSelect options
    const locationOptions: AuroraSelectOption[] = useMemo(
        () => [
            { value: '', label: `All Estates (${locations.length})`, badge: 'ALL', badgeTone: 'blue' },
            ...locations.map((l) => ({
                value: String(l.location_id),
                label: l.location_name,
                badge: l.location_code || undefined,
                badgeTone: 'emerald' as const,
            })),
        ],
        [locations]
    );

    const sortOptions: AuroraSelectOption[] = [
        { value: 'date', label: 'Sort: Latest Date', badge: 'NEW', badgeTone: 'blue' },
        { value: 'amount', label: 'Sort: Total Paid', badge: 'KES', badgeTone: 'emerald' },
        { value: 'arrearsPaid', label: 'Sort: Arrears Cleared', badge: 'FIFO', badgeTone: 'amber' },
        { value: 'currentRent', label: 'Sort: Current Rent', badge: 'RENT', badgeTone: 'purple' },
        { value: 'finalDebt', label: 'Sort: Tenant Debt', badge: 'DUE', badgeTone: 'rose' },
        { value: 'tenant', label: 'Sort: Tenant A–Z', badge: 'A–Z', badgeTone: 'slate' },
    ];

    const editMonthOptions: AuroraSelectOption[] = useMemo(() => {
        const set = new Map<string, string>();
        const now = new Date();
        const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        for (let i = -24; i <= 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            set.set(val, d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
        }
        if (editForm.payment_month && !set.has(editForm.payment_month)) {
            set.set(editForm.payment_month, editForm.payment_month);
        }
        return Array.from(set.entries())
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([value, label]) => ({
                value,
                label,
                badge: value === cur ? 'CURRENT' : value > cur ? 'ADVANCE' : 'PAST',
                badgeTone: value === cur ? 'blue' : value > cur ? 'emerald' : 'amber',
            }));
    }, [editForm.payment_month]);

    // ── Filtered & Sorted Payments List ───────────────────────────────────────
    const filteredPayments = useMemo(() => {
        const filtered = payments.filter((p) => {
            const tenantName = (p.arms_tenants?.tenant_name || '').toLowerCase();
            const phone = (p.arms_tenants?.phone || '').toLowerCase();
            const room = (p.arms_tenants?.arms_units?.unit_name || '').toLowerCase();
            const loc = (p.arms_locations?.location_name || '').toLowerCase();
            const receipt = (p.mpesa_receipt || p.reference_no || '').toLowerCase();
            const by = (p.recorded_by || '').toLowerCase();
            const q = searchQuery.toLowerCase().trim();

            if (filterMethodTab === 'kcb' && !isKcbPayment(p)) return false;
            if (filterMethodTab === 'mpesa' && !isMpesaDirect(p)) return false;
            if (filterMethodTab === 'cash' && p.payment_method !== 'Cash') return false;
            if (filterMethodTab === 'bank' && !isBankPayment(p)) return false;

            if (filterLocation && String(p.location_id) !== filterLocation) return false;

            if (q) {
                const match =
                    tenantName.includes(q) ||
                    phone.includes(q) ||
                    room.includes(q) ||
                    loc.includes(q) ||
                    receipt.includes(q) ||
                    by.includes(q);
                if (!match) return false;
            }

            if (filterDateFrom || filterDateTo) {
                const payDate = p.payment_date ? p.payment_date.slice(0, 10) : '';
                if (filterDateFrom && payDate < filterDateFrom) return false;
                if (filterDateTo && payDate > filterDateTo) return false;
            }

            return true;
        });

        const getPeriod = (p: any) => {
            const m = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
            return p.arms_billing?.billing_month || (m ? m[1] : p.payment_date?.slice(0, 7) || '');
        };
        const getFinalDebt = (p: any) => {
            const tid = p.arms_tenants?.tenant_id ?? p.tenant_id;
            const pen = tid ? penaltyBalances[tid]?.total || 0 : 0;
            return Math.max(0, p.arms_tenants?.balance || 0) + pen;
        };

        return [...filtered].sort((a, b) => {
            let cmp = 0;
            switch (sortKey) {
                case 'date':
                    cmp = new Date(a.payment_date).getTime() - new Date(b.payment_date).getTime();
                    break;
                case 'tenant':
                    cmp = (a.arms_tenants?.tenant_name || '').localeCompare(b.arms_tenants?.tenant_name || '');
                    break;
                case 'location':
                    cmp = (a.arms_locations?.location_name || '').localeCompare(b.arms_locations?.location_name || '');
                    break;
                case 'period':
                    cmp = getPeriod(a).localeCompare(getPeriod(b));
                    break;
                case 'amount':
                    cmp = (Number(a.amount) || 0) - (Number(b.amount) || 0);
                    break;
                case 'arrearsPaid':
                    cmp = (Number(a.arrears_paid) || 0) - (Number(b.arrears_paid) || 0);
                    break;
                case 'currentRent':
                    cmp = (Number(a.current_rent_paid) || 0) - (Number(b.current_rent_paid) || 0);
                    break;
                case 'finalDebt':
                    cmp = getFinalDebt(a) - getFinalDebt(b);
                    break;
                case 'method':
                    cmp = (a.payment_method || '').localeCompare(b.payment_method || '');
                    break;
            }
            return sortDir === 'asc' ? cmp : -cmp;
        });
    }, [
        payments,
        filterMethodTab,
        searchQuery,
        filterLocation,
        filterDateFrom,
        filterDateTo,
        sortKey,
        sortDir,
        penaltyBalances,
    ]);

    useEffect(() => {
        setPage(1);
    }, [searchQuery, filterLocation, filterMethodTab, filterDateFrom, filterDateTo, sortKey, sortDir]);

    const paginatedPayments = useMemo(
        () => filteredPayments.slice((page - 1) * perPage, page * perPage),
        [filteredPayments, page, perPage]
    );

    // Scope Totals across filtered records
    const scopeTotals = useMemo(() => {
        const seenTenants = new Set<number>();
        let debt = 0;
        let amount = 0;
        let arrearsPaid = 0;
        let currentRent = 0;
        for (const p of filteredPayments) {
            amount += Number(p.amount) || 0;
            arrearsPaid += Number(p.arrears_paid) || 0;
            currentRent += Number(p.current_rent_paid) || 0;
            const tid = p.arms_tenants?.tenant_id ?? p.tenant_id;
            if (tid && !seenTenants.has(tid)) {
                seenTenants.add(tid);
                const pen = penaltyBalances[tid]?.total || 0;
                debt += Math.max(0, p.arms_tenants?.balance || 0) + pen;
            }
        }
        return { amount, arrearsPaid, currentRent, debt };
    }, [filteredPayments, penaltyBalances]);

    // Convert arbitrary payments array to exportable rows
    const mapToExportRows = useCallback(
        (list: any[]): PaymentExportRow[] => {
            const nowL = new Date();
            const currentMo = `${nowL.getFullYear()}-${String(nowL.getMonth() + 1).padStart(2, '0')}`;
            return list.map((p, idx) => {
                const monthMatch = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
                const timeMatch = p.notes?.match(/\[Time: (.+?)\]/);
                const payTime = timeMatch
                    ? timeMatch[1]
                    : new Date(p.payment_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const billingMonth = p.arms_billing?.billing_month;
                const payMonth = billingMonth || (monthMatch ? monthMatch[1] : null) || p.payment_date?.slice(0, 7);
                const periodLabel = payMonth
                    ? new Date(payMonth + '-02').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                    : '—';
                const tid = p.arms_tenants?.tenant_id ?? p.tenant_id;
                const pen = tid ? penaltyBalances[tid]?.total || 0 : 0;
                const rawBal = Number(p.arms_tenants?.balance) || 0;
                const remDebt = Math.max(0, rawBal);
                const creditAmt = parseNoteTag(p.notes, 'Credit');
                const hasActiveCredit = rawBal < 0 && creditAmt > 0;
                const advInfo = tid ? advanceBillsMap[tid] : null;
                const prepaymentLabel =
                    payMonth && payMonth > currentMo
                        ? 'Advance Period'
                        : hasActiveCredit
                        ? `+KES ${Math.min(creditAmt, Math.abs(rawBal)).toLocaleString()} Credit`
                        : advInfo && advInfo.amount_paid > 0
                        ? `Adv KES ${advInfo.amount_paid.toLocaleString()}`
                        : '—';

                return {
                    no: idx + 1,
                    dateLabel: new Date(p.payment_date).toLocaleDateString('en-KE'),
                    timeLabel: payTime,
                    tenantName: p.arms_tenants?.tenant_name || '—',
                    phone: p.arms_tenants?.phone || '—',
                    locationName: p.arms_locations?.location_name || '—',
                    unitName: p.arms_tenants?.arms_units?.unit_name || '—',
                    periodLabel,
                    amount: Number(p.amount) || 0,
                    arrearsPaid: Number(p.arrears_paid) || 0,
                    currentRentPaid: Number(p.current_rent_paid) || 0,
                    prepaymentLabel,
                    remainingDebt: remDebt,
                    penaltyAmount: pen,
                    finalDebt: remDebt + pen,
                    methodLabel: isKcbPayment(p) ? 'KCB Buni STK' : p.payment_method || 'Cash',
                    receiptCode: p.mpesa_receipt || p.reference_no || '—',
                    recordedBy: p.recorded_by === 'KCB Buni STK Auto' ? 'ARMS APK Auto' : p.recorded_by || '—',
                };
            });
        },
        [penaltyBalances, advanceBillsMap]
    );

    const handleExportExcel = async (subset?: any[]) => {
        const list = subset || filteredPayments;
        if (list.length === 0) {
            toast.error('No payment records in current view to export');
            return;
        }
        setExporting(true);
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            const rows = mapToExportRows(list);
            await exportPaymentsToExcel(
                rows,
                subset
                    ? `Selected Payments Audit Schedule (${rows.length})`
                    : 'Rent Collections & FIFO Reconciliation Ledger',
                user.name || 'ARMS Admin',
                orgProfile
            );
            toast.success(`Exported ${rows.length} payment rows to Executive Excel!`);
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed');
        } finally {
            setExporting(false);
        }
    };

    const handleExportPDF = (subset?: any[]) => {
        const list = subset || filteredPayments;
        if (list.length === 0) {
            toast.error('No payment records in current view to export');
            return;
        }
        const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
        const rows = mapToExportRows(list);
        exportPaymentsToPDF(
            rows,
            subset
                ? `Selected Payments Audit Schedule (${rows.length})`
                : 'Rent Collections & FIFO Reconciliation Ledger',
            user.name || 'ARMS Admin',
            orgProfile
        );
    };

    const handleSortChange = (nextKey: PaymentSortKey) => {
        if (sortKey === nextKey) {
            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(nextKey);
            setSortDir(nextKey === 'tenant' || nextKey === 'location' ? 'asc' : 'desc');
        }
    };

    const toggleSelectRow = (paymentId: number) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(paymentId)) next.delete(paymentId);
            else next.add(paymentId);
            return next;
        });
    };

    const toggleSelectAllVisible = () => {
        setSelectedIds((prev) => {
            const allSelected =
                paginatedPayments.length > 0 && paginatedPayments.every((p) => prev.has(p.payment_id));
            const next = new Set(prev);
            if (allSelected) {
                paginatedPayments.forEach((p) => next.delete(p.payment_id));
            } else {
                paginatedPayments.forEach((p) => next.add(p.payment_id));
            }
            return next;
        });
    };

    // ── Charts Data (Gradient Jewel Tone Config) ──────────────────────────────
    const channelDonutData = {
        labels: ['KCB Buni STK', 'Cash Settlement', 'Bank Transfer', 'Direct M-Pesa'],
        datasets: [
            {
                data: [kcbTotal, cashTotal, bankTotal, mpesaTotal],
                backgroundColor: ['#059669', '#f59e0b', '#4f46e5', '#06b6d4'],
                borderColor: '#ffffff',
                borderWidth: 2,
                hoverOffset: 8,
            },
        ],
    };

    const channelDonutOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
            legend: {
                position: 'bottom',
                labels: {
                    usePointStyle: true,
                    padding: 12,
                    font: { size: 11, family: 'Inter, sans-serif', weight: '700' },
                    color: '#334155',
                },
            },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` ${c.label}: KES ${c.parsed.toLocaleString()}` },
            },
        },
    };

    const allocationBarData = {
        labels: ['Current Rent Paid', 'Arrears Recovered'],
        datasets: [
            {
                data: [totalCurrentRentPaid, totalArrearsPaid],
                backgroundColor: (ctx: any) => {
                    const chart = ctx.chart;
                    const { ctx: c, chartArea } = chart;
                    if (!chartArea) return ctx.dataIndex === 0 ? '#2563eb' : '#ea580c';
                    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                    if (ctx.dataIndex === 0) {
                        g.addColorStop(0, '#059669');
                        g.addColorStop(1, '#2563eb');
                    } else {
                        g.addColorStop(0, '#f59e0b');
                        g.addColorStop(1, '#e11d48');
                    }
                    return g;
                },
                borderRadius: 12,
                barPercentage: 0.52,
            },
        ],
    };

    const allocationBarOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` ${c.parsed.y ? fmt(c.parsed.y) : fmt(c.parsed)}` },
            },
        },
        scales: {
            y: {
                beginAtZero: true,
                grid: { color: 'rgba(226, 232, 240, 0.7)' },
                ticks: {
                    callback: (v: any) => `${(v / 1000).toFixed(0)}K`,
                    font: { size: 10, family: 'Inter, sans-serif', weight: '600' },
                    color: '#64748b',
                },
                border: { display: false },
            },
            x: {
                grid: { display: false },
                ticks: { font: { size: 11, family: 'Inter, sans-serif', weight: '700' }, color: '#334155' },
                border: { display: false },
            },
        },
    };

    const hasActiveFilters = Boolean(
        searchQuery || filterLocation || filterDateFrom || filterDateTo || filterMethodTab !== 'all'
    );

    const arrearsRatio =
        totalAll > 0 ? Math.round((totalArrearsPaid / Math.max(totalArrearsPaid + totalCurrentRentPaid, 1)) * 100) : 0;

    if (loading) {
        return (
            <div className="min-h-[480px] flex flex-col items-center justify-center gap-4">
                <div className="relative">
                    <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl animate-pulse"
                        style={{ background: 'linear-gradient(135deg, #071b45, #1d4ed8, #059669)' }}
                    >
                        <LuWallet size={28} />
                    </div>
                    <div className="absolute -inset-2.5 rounded-full border-2 border-emerald-300 animate-ping opacity-35" />
                </div>
                <div className="text-center">
                    <p className="text-base font-black text-slate-800 tracking-tight">
                        Synchronizing Executive Payment Ledger
                    </p>
                    <p className="text-xs text-slate-400 mt-1 font-medium">
                        Aggregating KCB Buni STK callbacks, receipts, and FIFO allocations…
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-5 pb-16 font-sans text-slate-800">
            {/* ══════════════════════════════════════════════════════════════════════
                1. EXECUTIVE PEARL-AURORA COMMAND HEADER
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                    >
                        <LuWallet size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
                                Rent Collections &amp; KCB Buni STK Ledger
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                KCB BUNI LIVE GATEWAY
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            <b className="text-slate-800">{payments.length}</b> settlements · Collected{' '}
                            <b className="text-emerald-700">{fmt(totalAll)}</b> · Today{' '}
                            <b className="text-blue-700">{fmt(todayTotal)}</b> ({todayCount})
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(locationId)}
                        title="Synchronize payments ledger"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs"
                    >
                        <LuRefreshCw size={15} />
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExportExcel()}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.02] transition disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                    >
                        <LuFileSpreadsheet size={14} />
                        <span>{exporting ? 'Exporting…' : `Excel (${filteredPayments.length})`}</span>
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
                        onClick={() => {
                            setAddChargeTenantId(null);
                            setShowAddChargeModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(217,119,6,0.28)] hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(95deg, #d97706 0%, #f59e0b 100%)' }}
                    >
                        <FiPlus size={14} />
                        <span>Add Charge / Adjust</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => openPaymentModal('stk_push')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(13,148,136,0.28)] hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(95deg, #0f766e 0%, #0284c7 100%)' }}
                    >
                        <FiSmartphone size={13} />
                        <span>KCB STK Push</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => openPaymentModal('Cash')}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.38)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        <FiPlus size={15} />
                        <span>Record Rent Payment</span>
                    </button>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                2. 8 SYMMETRICAL ULTRA 3D-ORB PEARL HERO CARDS
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuWallet size={20} />}
                    value={fmt(totalAll)}
                    label="Total Collected"
                    sublabel={`${payments.length} ledger settlements recorded`}
                    badge="Gross Ledger"
                    trendSeries={sparkSeries.amount}
                    onClick={() => setFilterMethodTab('all')}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuZap size={20} />}
                    value={fmt(todayTotal)}
                    label="Today's Inflow"
                    sublabel={`${todayCount} transaction${todayCount !== 1 ? 's' : ''} cleared today`}
                    badge={todayCount > 0 ? 'Live Today' : 'Quiet'}
                    pulse={todayCount > 0}
                    trendSeries={sparkSeries.amount}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuLayers size={20} />}
                    value={fmt(totalCurrentRentPaid)}
                    label="Current Rent Allocated"
                    sublabel="FIFO matched to active monthly bills"
                    badge="Active Bills"
                    trendSeries={sparkSeries.current}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuDollarSign size={20} />}
                    value={fmt(totalArrearsPaid)}
                    label="Arrears Recovered"
                    sublabel={`${arrearsRatio}% of allocated settlements cleared debt`}
                    badge="FIFO Recovery"
                    trendSeries={sparkSeries.arrears}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuCreditCard size={20} />}
                    value={fmt(kcbTotal)}
                    label="KCB Buni STK Inflow"
                    sublabel={`${kcbPayments.length} verified STK push settlements`}
                    badge="Instant API"
                    pulse={kcbPayments.length > 0}
                    trendSeries={sparkSeries.kcb}
                    onClick={() => setFilterMethodTab('kcb')}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuTrendingUp size={20} />}
                    value={`${kcbAdoptionRate}%`}
                    label="KCB STK Adoption"
                    sublabel={`${fmt(cashTotal)} cash · ${fmt(bankTotal + mpesaTotal)} other`}
                    badge="Digital Mix"
                    trendSeries={sparkSeries.kcb}
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuSmartphone size={20} />}
                    value={`${kcbSuccessRate}%`}
                    label="STK Prompt Success"
                    sublabel={`${kcbCompletedCount} / ${kcbRequests.length} mobile prompts completed`}
                    badge="APK Telemetry"
                    trendSeries={sparkSeries.amount}
                />
                <UltraHeroCard
                    variant="blue"
                    icon={<LuShield size={20} />}
                    value={fmt(avgTicket)}
                    label="Avg Settlement Ticket"
                    sublabel={`Run-rate pace ${fmt(dailyPace)}/day`}
                    badge="Ticket Index"
                    trendSeries={sparkSeries.amount}
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                3. SEARCH, LOCATION AURORA-SELECT & DATE RANGE DECK
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[22px] border border-white shadow-[0_6px_24px_rgba(15,40,90,0.06)] p-3.5 sm:p-4">
                <div className="flex items-center gap-3 flex-wrap lg:flex-nowrap">
                    {/* Live Omni-Search */}
                    <div className="relative flex-1 min-w-[230px]">
                        <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-500" size={16} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search tenant name, phone, M-Pesa receipt, unit, estate, staff…"
                            className="w-full pl-10 pr-9 py-2.5 bg-[#f4f7ff] border border-slate-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100/70 transition"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 p-0.5"
                            >
                                <LuX size={14} />
                            </button>
                        )}
                    </div>

                    {/* Searchable Estate AuroraSelect */}
                    <div className="w-full sm:w-[225px] shrink-0">
                        <AuroraSelect
                            value={filterLocation}
                            onChange={(val) => {
                                setFilterLocation(val);
                                setPage(1);
                            }}
                            options={locationOptions}
                            placeholder={`All Estates (${locations.length})`}
                            searchPlaceholder="Search property estate…"
                            accentColor="emerald"
                            icon={<LuBuilding2 size={13} />}
                            iconBgClass="bg-emerald-100 text-emerald-700"
                        />
                    </div>

                    {/* Quick Sort AuroraSelect */}
                    <div className="w-full sm:w-[205px] shrink-0">
                        <AuroraSelect
                            value={sortKey}
                            onChange={(val) => {
                                setSortKey(val as PaymentSortKey);
                                setSortDir(val === 'tenant' || val === 'location' ? 'asc' : 'desc');
                            }}
                            options={sortOptions}
                            searchable={false}
                            accentColor="indigo"
                            icon={<LuArrowUpDown size={13} />}
                            iconBgClass="bg-indigo-100 text-indigo-700"
                        />
                    </div>

                    {/* Date Range Trigger Pills */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowDatePicker('from')}
                            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-black border transition shadow-2xs ${
                                filterDateFrom
                                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-transparent shadow-sm'
                                    : 'bg-[#f4f7ff] text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                            }`}
                        >
                            <FiCalendar size={12} />
                            <span>
                                {filterDateFrom
                                    ? new Date(filterDateFrom + 'T12:00:00').toLocaleDateString('en-KE', {
                                          day: 'numeric',
                                          month: 'short',
                                          year: 'numeric',
                                      })
                                    : 'From Date'}
                            </span>
                            {filterDateFrom && (
                                <span
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setFilterDateFrom('');
                                    }}
                                    className="ml-1 text-indigo-100 hover:text-white font-black"
                                >
                                    ×
                                </span>
                            )}
                        </button>

                        <span className="text-slate-300 font-black text-xs">→</span>

                        <button
                            type="button"
                            onClick={() => setShowDatePicker('to')}
                            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-black border transition shadow-2xs ${
                                filterDateTo
                                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-transparent shadow-sm'
                                    : 'bg-[#f4f7ff] text-slate-700 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                            }`}
                        >
                            <FiCalendar size={12} />
                            <span>
                                {filterDateTo
                                    ? new Date(filterDateTo + 'T12:00:00').toLocaleDateString('en-KE', {
                                          day: 'numeric',
                                          month: 'short',
                                          year: 'numeric',
                                      })
                                    : 'To Date'}
                            </span>
                            {filterDateTo && (
                                <span
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setFilterDateTo('');
                                    }}
                                    className="ml-1 text-emerald-100 hover:text-white font-black"
                                >
                                    ×
                                </span>
                            )}
                        </button>
                    </div>

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery('');
                                setFilterLocation('');
                                setFilterDateFrom('');
                                setFilterDateTo('');
                                setFilterMethodTab('all');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-2xl text-xs font-black text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition shrink-0"
                        >
                            <LuX size={13} />
                            <span>Reset</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Date Pickers Modals */}
            {showDatePicker === 'from' && (
                <MaterialDatePicker
                    label="Filter From Date"
                    value={filterDateFrom}
                    onConfirm={(d) => {
                        setFilterDateFrom(d);
                        setShowDatePicker(null);
                    }}
                    onCancel={() => setShowDatePicker(null)}
                />
            )}
            {showDatePicker === 'to' && (
                <MaterialDatePicker
                    label="Filter To Date"
                    value={filterDateTo}
                    onConfirm={(d) => {
                        setFilterDateTo(d);
                        setShowDatePicker(null);
                    }}
                    onCancel={() => setShowDatePicker(null)}
                />
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                4. EXECUTIVE SETTLEMENT ANALYTICS & LIVE GATEWAY STRIP
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 1. Payment Channel Distribution Donut */}
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] overflow-hidden flex flex-col">
                    <div
                        className="px-4 py-3 text-white flex items-center justify-between"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #1d4ed8 60%, #059669 100%)' }}
                    >
                        <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5">
                            <LuSparkles size={12} className="text-emerald-300" />
                            Channel Distribution
                        </span>
                        <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/25">
                            {kcbAdoptionRate}% KCB STK
                        </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                        <div style={{ height: 175 }}>
                            <Doughnut data={channelDonutData} options={channelDonutOpts} />
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-slate-100 text-[10.5px]">
                            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 font-bold">
                                <span>KCB STK</span>
                                <span className="font-mono font-black">{fmt(kcbTotal)}</span>
                            </div>
                            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-800 font-bold">
                                <span>Cash</span>
                                <span className="font-mono font-black">{fmt(cashTotal)}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. FIFO Rent Allocation Gradient Bar */}
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] overflow-hidden flex flex-col">
                    <div
                        className="px-4 py-3 text-white flex items-center justify-between"
                        style={{ background: 'linear-gradient(95deg, #5b21b6 0%, #4f46e5 55%, #0284c7 100%)' }}
                    >
                        <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5">
                            <LuTrendingUp size={12} className="text-cyan-300" />
                            FIFO Allocation Breakdown
                        </span>
                        <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/25">
                            Rent vs Debt
                        </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                        <div style={{ height: 175 }}>
                            <Bar data={allocationBarData} options={allocationBarOpts} />
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-slate-100 text-[10.5px]">
                            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-blue-50 text-blue-800 font-bold">
                                <span>Current Rent</span>
                                <span className="font-mono font-black">{fmt(totalCurrentRentPaid)}</span>
                            </div>
                            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-orange-50 text-orange-800 font-bold">
                                <span>Arrears Paid</span>
                                <span className="font-mono font-black">{fmt(totalArrearsPaid)}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 3. KCB Buni STK Live Stream & Quick Trigger */}
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] overflow-hidden flex flex-col justify-between">
                    <div>
                        <div
                            className="px-4 py-3 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(95deg, #065f46 0%, #059669 55%, #0d9488 100%)' }}
                        >
                            <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
                                KCB Buni STK Live Stream
                            </span>
                            <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/25">
                                {kcbSuccessRate}% Success
                            </span>
                        </div>

                        <div className="p-4 pb-2">
                            <p className="text-[11px] text-slate-500 font-medium mb-2.5">
                                Live M-Pesa / KCB Buni STK prompts triggered by admins &amp; ARMS APK.
                            </p>

                            <div className="space-y-1.5 max-h-[155px] overflow-y-auto pr-0.5">
                                {kcbRequests.length === 0 ? (
                                    <div className="py-8 text-center text-xs text-slate-400 font-medium bg-slate-50/70 rounded-2xl border border-slate-100">
                                        No recent KCB STK requests logged
                                    </div>
                                ) : (
                                    kcbRequests.slice(0, 4).map((req: any) => {
                                        const isDone = req.status === 'Completed';
                                        const isFail = req.status === 'Failed' || req.status === 'Cancelled';
                                        return (
                                            <div
                                                key={req.id}
                                                className="flex items-center justify-between px-3 py-2 rounded-2xl bg-[#f8faff] border border-slate-200/70 text-xs hover:border-emerald-300 transition"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-black text-slate-800 truncate">
                                                            {req.arms_tenants?.tenant_name || `Tenant #${req.tenant_id}`}
                                                        </span>
                                                        <span
                                                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                                                                isDone
                                                                    ? 'bg-emerald-100 text-emerald-700'
                                                                    : isFail
                                                                    ? 'bg-rose-100 text-rose-700'
                                                                    : 'bg-amber-100 text-amber-800 animate-pulse'
                                                            }`}
                                                        >
                                                            {isDone ? '✓ Paid' : isFail ? 'Failed' : 'Pending'}
                                                        </span>
                                                    </div>
                                                    <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                                                        {req.mpesa_receipt ? `Receipt: ${req.mpesa_receipt}` : req.phone}
                                                    </div>
                                                </div>
                                                <div className="text-right flex-shrink-0 font-mono font-black text-emerald-700 ml-2">
                                                    {fmt(req.amount_paid || req.amount)}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="px-4 pb-4 pt-2">
                        <button
                            type="button"
                            onClick={() => openPaymentModal('stk_push')}
                            className="w-full py-2.5 rounded-2xl text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.01] transition flex items-center justify-center gap-1.5"
                            style={{ background: 'linear-gradient(95deg, #071b45 0%, #059669 100%)' }}
                        >
                            <LuSmartphone size={14} />
                            <span>Initiate KCB Buni STK Push</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                5. SUPER ULTRA MULTI-BAND GROUPED PAYMENTS DATAGRID (10 / PAGE DEFAULT)
            ══════════════════════════════════════════════════════════════════════ */}
            <UltraPaymentsDataGrid
                payments={paginatedPayments}
                totalCount={payments.length}
                filteredCount={filteredPayments.length}
                tabCounts={{
                    all: payments.length,
                    kcb: kcbPayments.length,
                    cash: cashPayments.length,
                    mpesa: mpesaOnlyPayments.length,
                    bank: bankPayments.length,
                }}
                activeTab={filterMethodTab}
                onTabChange={setFilterMethodTab}
                sortKey={sortKey}
                sortDir={sortDir}
                onSortChange={handleSortChange}
                page={page}
                perPage={perPage}
                onPageChange={setPage}
                onPerPageChange={setPerPage}
                compact={compact}
                onToggleCompact={() => setCompact((c) => !c)}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelectRow}
                onToggleSelectAllVisible={toggleSelectAllVisible}
                onClearSelection={() => setSelectedIds(new Set())}
                onExportSelectedExcel={() =>
                    handleExportExcel(filteredPayments.filter((p) => selectedIds.has(p.payment_id)))
                }
                onExportSelectedPDF={() =>
                    handleExportPDF(filteredPayments.filter((p) => selectedIds.has(p.payment_id)))
                }
                penaltyBalances={penaltyBalances}
                advanceBillsMap={advanceBillsMap}
                isKcbPayment={isKcbPayment}
                isMpesaDirect={isMpesaDirect}
                parseNoteTag={parseNoteTag}
                cleanNoteDisplay={cleanNoteDisplay}
                buildWhatsAppLink={buildWhatsAppLink}
                onViewReceipt={viewReceipt}
                onEditPayment={(p) => {
                    const mMatch = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
                    setEditingPayment(p);
                    setEditForm({
                        amount: String(p.amount || ''),
                        payment_method: p.payment_method || 'Cash',
                        payment_month:
                            mMatch
                                ? mMatch[1]
                                : p.payment_date?.slice(0, 7) || new Date().toISOString().slice(0, 7),
                        mpesa_receipt: p.mpesa_receipt || '',
                        mpesa_phone: p.mpesa_phone || '',
                        reference_no: p.reference_no || '',
                        notes_display: cleanNoteDisplay(p.notes),
                    });
                }}
                onDeletePayment={(p) => setDeletingPayment(p)}
                onCopyCode={(code) => {
                    navigator.clipboard.writeText(code);
                    toast.success(`Copied ${code} to clipboard!`);
                }}
                totals={scopeTotals}
            />

            {/* ════════════════ PAY RENT MODAL ════════════════ */}
            <PaymentModal
                isOpen={showPayModal}
                onClose={() => setShowPayModal(false)}
                tenants={tenants}
                locationId={locationId}
                initialMethod={payModalInitialMethod}
                onPaymentRecorded={() => loadData(locationId, true, true)}
            />

            {/* ════════════════ ADD CHARGE / ARREARS ADJUSTMENT MODAL ════════════════ */}
            {showAddChargeModal && (
                <AddChargeModal
                    isOpen={showAddChargeModal}
                    onClose={() => {
                        setShowAddChargeModal(false);
                        setAddChargeTenantId(null);
                    }}
                    tenants={tenants}
                    initialTenantId={addChargeTenantId}
                    onSuccess={() => loadData(locationId, true, true)}
                />
            )}

            {/* ════════════════ EXECUTIVE AURORA EDIT PAYMENT MODAL ════════════════ */}
            {editingPayment &&
                (() => {
                    const isMpesaEdit =
                        editForm.payment_method === 'M-Pesa' ||
                        editForm.payment_method === 'KCB Buni' ||
                        editForm.payment_method?.startsWith('Jenga');
                    const methodTiles = [
                        {
                            id: 'KCB Buni',
                            icon: '💳',
                            bg: 'linear-gradient(135deg, #071b45 0%, #059669 100%)',
                            border: 'border-emerald-200',
                        },
                        {
                            id: 'Cash',
                            icon: '💵',
                            bg: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                            border: 'border-amber-200',
                        },
                        {
                            id: 'M-Pesa',
                            icon: '📱',
                            bg: 'linear-gradient(135deg, #0891b2 0%, #06b6d4 100%)',
                            border: 'border-cyan-200',
                        },
                        {
                            id: 'Bank Transfer',
                            icon: '🏦',
                            bg: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 100%)',
                            border: 'border-indigo-200',
                        },
                    ];

                    return (
                        <div
                            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#071b45]/60 backdrop-blur-md animate-fadeIn"
                            onClick={() => setEditingPayment(null)}
                        >
                            <div
                                className="bg-white rounded-[28px] border-2 border-white shadow-[0_24px_75px_rgba(7,27,69,0.45)] w-full max-w-[600px] overflow-hidden flex flex-col animate-scaleUp"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {/* Radiant Aurora Header */}
                                <div
                                    className="relative overflow-hidden px-6 py-4 flex items-center justify-between text-white"
                                    style={{
                                        background: 'linear-gradient(125deg, #071b45 0%, #4f46e5 55%, #059669 100%)',
                                    }}
                                >
                                    <div className="relative flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center border border-white/25">
                                            <FiEdit2 size={18} className="text-emerald-200" />
                                        </div>
                                        <div>
                                            <h2 className="text-base font-black text-white leading-tight">
                                                Edit Payment Record
                                            </h2>
                                            <p className="text-cyan-100 text-[11px] font-semibold mt-0.5">
                                                Updates automatically recompute FIFO tenant balances
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setEditingPayment(null)}
                                        className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                                    >
                                        <FiX size={16} />
                                    </button>
                                </div>

                                <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto bg-gradient-to-b from-[#f4f8ff] via-white to-[#f2fdf9]">
                                    {/* Folio Summary */}
                                    <div className="rounded-2xl p-3.5 bg-gradient-to-r from-[#eff6ff] via-white to-[#ecfdf5] border border-indigo-200 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div
                                                className="w-10 h-10 rounded-2xl flex items-center justify-center text-white text-sm font-black shrink-0"
                                                style={{ background: 'linear-gradient(135deg, #4f46e5, #059669)' }}
                                            >
                                                {(editingPayment.arms_tenants?.tenant_name || 'T')
                                                    .charAt(0)
                                                    .toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-black text-indigo-600 uppercase tracking-wider">
                                                    Tenant Folio
                                                </p>
                                                <p className="text-sm sm:text-base font-black text-slate-900 truncate">
                                                    {editingPayment.arms_tenants?.tenant_name || '—'}
                                                </p>
                                                <p className="text-[11px] font-semibold text-slate-500">
                                                    Room{' '}
                                                    <b className="text-indigo-700">
                                                        {editingPayment.arms_tenants?.arms_units?.unit_name || '—'}
                                                    </b>{' '}
                                                    · {editingPayment.arms_tenants?.phone || '—'}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono shrink-0">
                                            Was {fmt(editingPayment.amount)}
                                        </span>
                                    </div>

                                    {/* Amount & Month (with AuroraSelect) */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="text-[10.5px] font-black uppercase tracking-wider text-emerald-800 mb-1 block">
                                                Amount (KES) *
                                            </label>
                                            <div className="relative">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                                    KES
                                                </span>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    step="any"
                                                    value={editForm.amount}
                                                    onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                                                    className="w-full pl-14 pr-3 py-2.5 bg-white border border-emerald-200 rounded-2xl text-base font-black text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                                                    placeholder="0.00"
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="text-[10.5px] font-black uppercase tracking-wider text-indigo-800 mb-1 block">
                                                For Billing Month *
                                            </label>
                                            <AuroraSelect
                                                value={editForm.payment_month}
                                                onChange={(val) => setEditForm({ ...editForm, payment_month: val })}
                                                options={editMonthOptions}
                                                searchPlaceholder="Search month…"
                                                accentColor="indigo"
                                                icon={<LuCalendar size={13} />}
                                                iconBgClass="bg-indigo-100 text-indigo-700"
                                            />
                                        </div>
                                    </div>

                                    {/* Payment Method Tiles */}
                                    <div>
                                        <label className="text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5 block">
                                            Payment Channel
                                        </label>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                            {methodTiles.map((m) => {
                                                const active = editForm.payment_method === m.id;
                                                return (
                                                    <button
                                                        key={m.id}
                                                        type="button"
                                                        onClick={() => setEditForm({ ...editForm, payment_method: m.id })}
                                                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-2xl text-xs font-black border transition ${
                                                            active
                                                                ? 'text-white border-transparent shadow-md scale-[1.02]'
                                                                : `bg-white text-slate-700 ${m.border} hover:bg-slate-50`
                                                        }`}
                                                        style={active ? { background: m.bg } : undefined}
                                                    >
                                                        <span>{m.icon}</span>
                                                        <span className="truncate">{m.id}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {isMpesaEdit && (
                                        <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200/80">
                                            <div>
                                                <label className="text-[10px] font-black uppercase tracking-wider text-emerald-800 mb-1 block">
                                                    M-Pesa / KCB Code
                                                </label>
                                                <input
                                                    value={editForm.mpesa_receipt}
                                                    onChange={(e) =>
                                                        setEditForm({
                                                            ...editForm,
                                                            mpesa_receipt: e.target.value.toUpperCase(),
                                                        })
                                                    }
                                                    className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-black text-slate-800 uppercase focus:outline-none focus:border-emerald-500"
                                                    placeholder="e.g. QX1234ABCD"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-black uppercase tracking-wider text-emerald-800 mb-1 block">
                                                    Sender Phone
                                                </label>
                                                <input
                                                    value={editForm.mpesa_phone}
                                                    onChange={(e) =>
                                                        setEditForm({ ...editForm, mpesa_phone: e.target.value })
                                                    }
                                                    className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-emerald-500"
                                                    placeholder="07XXXXXXXX"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1 block">
                                                Reference No.
                                            </label>
                                            <input
                                                value={editForm.reference_no}
                                                onChange={(e) =>
                                                    setEditForm({ ...editForm, reference_no: e.target.value })
                                                }
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                                                placeholder="Optional"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1 block">
                                                Notes
                                            </label>
                                            <input
                                                value={editForm.notes_display}
                                                onChange={(e) =>
                                                    setEditForm({ ...editForm, notes_display: e.target.value })
                                                }
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                                                placeholder="Optional"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="px-6 py-4 border-t border-indigo-100 flex gap-3 justify-end bg-[#f8faff]">
                                    <button
                                        type="button"
                                        onClick={() => setEditingPayment(null)}
                                        className="px-4 py-2 rounded-full text-xs font-black text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleEditSave}
                                        disabled={actionLoading || !editForm.amount || parseFloat(editForm.amount) <= 0}
                                        className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.35)] transition disabled:opacity-50"
                                        style={{
                                            background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)',
                                        }}
                                    >
                                        <LuCheck size={14} />
                                        <span>{actionLoading ? 'Saving…' : 'Save & Reallocate via FIFO'}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })()}

            {/* ════════════════ EXECUTIVE DELETE PAYMENT MODAL ════════════════ */}
            {deletingPayment && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071b45]/60 backdrop-blur-md animate-fadeIn"
                    onClick={() => setDeletingPayment(null)}
                >
                    <div
                        className="bg-white rounded-[28px] border-2 border-white shadow-[0_24px_70px_rgba(159,18,57,0.35)] w-full max-w-[440px] overflow-hidden animate-scaleUp"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="px-6 py-4 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(125deg, #881337 0%, #e11d48 60%, #f59e0b 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                                    <FiTrash2 size={17} />
                                </div>
                                <div>
                                    <h2 className="text-base font-black">Reverse Payment Record?</h2>
                                    <p className="text-[11px] text-rose-100 font-medium">
                                        FIFO debt &amp; cleared bills will be restored
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDeletingPayment(null)}
                                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                            >
                                <FiX size={15} />
                            </button>
                        </div>

                        <div className="p-6 text-center space-y-3 bg-gradient-to-b from-rose-50/40 to-white">
                            <p className="text-3xl font-black text-rose-600 font-mono">{fmt(deletingPayment.amount)}</p>
                            <p className="text-xs text-slate-600">
                                Recorded for{' '}
                                <strong className="text-slate-900">
                                    {deletingPayment.arms_tenants?.tenant_name || 'Tenant'}
                                </strong>
                            </p>
                            <p className="text-xs font-semibold text-amber-800 bg-amber-50 rounded-2xl px-3.5 py-2.5 border border-amber-200">
                                ⚠️ Deleting this payment reverses its FIFO allocations and restores the owed balance on the tenant folio.
                            </p>
                        </div>

                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex gap-3">
                            <button
                                type="button"
                                onClick={() => setDeletingPayment(null)}
                                className="flex-1 py-2.5 rounded-full text-xs font-black text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={actionLoading}
                                className="flex-1 py-2.5 rounded-full text-xs font-black text-white shadow-md hover:opacity-95 transition disabled:opacity-50"
                                style={{ background: 'linear-gradient(95deg, #be123c 0%, #e11d48 100%)' }}
                            >
                                {actionLoading ? 'Deleting…' : 'Confirm Reverse & Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Receipt Modal */}
            {showReceipt && <RentReceipt payment={showReceipt} onClose={() => setShowReceipt(null)} />}
        </div>
    );
}
