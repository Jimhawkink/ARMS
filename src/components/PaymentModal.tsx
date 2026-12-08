'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
    recordPayment, getAccumulatedArrearsForTenant,
    getEffectiveRent, c2bSupabase, getMpesaTransactions, markPenaltiesPaid,
    addTenantCharge, getTenantPrepaymentStatus
} from '@/lib/supabase';
import toast from 'react-hot-toast';
import {
    FiX, FiRefreshCw, FiCheck, FiDollarSign, FiCalendar, FiUser,
    FiSmartphone, FiCreditCard, FiZap, FiList, FiEdit3, FiPlusCircle, FiArrowRight
} from 'react-icons/fi';
import {
    LuCalendar,
    LuCheck,
    LuDollarSign,
    LuSlidersHorizontal,
    LuSparkles,
    LuWallet,
} from 'react-icons/lu';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import RentReceipt from '@/components/RentReceipt';
import SearchableTenantSelector from '@/components/SearchableTenantSelector';
import ArrearsBreakdownTable from '@/components/ArrearsBreakdownTable';
import AllocationPreviewPanel from '@/components/AllocationPreviewPanel';
import StkPushSection from '@/components/StkPushSection';
import { triggerFireworks } from '@/lib/fireworksEffect';
import { playPaymentSuccessSound } from '@/lib/soundEffects';
import { useStkPush } from '@/hooks/useStkPush';

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

interface PaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    tenants: any[];
    locationId: number | null;
    onPaymentRecorded: () => void;
    initialMethod?: string;
}

// Clean month generator without vacation tags (includes future advance months)
function getMonthOptions() {
    const options: { value: string; label: string }[] = [];
    const now = new Date();
    const currentMonthVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    for (let i = -12; i <= 6; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        let label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        if (val > currentMonthVal) {
            label += ' (Advance / Prepay)';
        }
        options.push({ value: val, label });
    }
    return options;
}

const PAYMENT_METHODS = [
    {
        key: 'Cash',
        icon: '💵',
        label: 'Cash',
        activeBg: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
        ring: 'shadow-amber-500/30',
        border: 'border-amber-200 hover:border-amber-400',
    },
    {
        key: 'M-Pesa',
        icon: '📱',
        label: 'M-Pesa',
        activeBg: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
        ring: 'shadow-emerald-500/30',
        border: 'border-emerald-200 hover:border-emerald-400',
    },
    {
        key: 'stk_push',
        icon: '💳',
        label: 'KCB STK',
        activeBg: 'linear-gradient(135deg, #071b45 0%, #0d9488 100%)',
        ring: 'shadow-teal-500/30',
        border: 'border-teal-200 hover:border-teal-400',
    },
    {
        key: 'Bank Transfer',
        icon: '🏦',
        label: 'Bank',
        activeBg: 'linear-gradient(135deg, #1d4ed8 0%, #4f46e5 100%)',
        ring: 'shadow-blue-500/30',
        border: 'border-blue-200 hover:border-blue-400',
    },
    {
        key: 'Cheque',
        icon: '📄',
        label: 'Cheque',
        activeBg: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
        ring: 'shadow-purple-500/30',
        border: 'border-purple-200 hover:border-purple-400',
    },
    {
        key: 'mpesa_callback',
        icon: '🔄',
        label: 'C2B Match',
        activeBg: 'linear-gradient(135deg, #0891b2 0%, #06b6d4 100%)',
        ring: 'shadow-cyan-500/30',
        border: 'border-cyan-200 hover:border-cyan-400',
    },
];

const ADJUST_CATEGORY_OPTIONS: AuroraSelectOption[] = [
    { value: 'Water', label: '💧 Water Bill', badge: 'Utility', badgeTone: 'blue' },
    { value: 'Electricity', label: '⚡ Electricity', badge: 'Utility', badgeTone: 'amber' },
    { value: 'Garbage', label: '🗑️ Garbage', badge: 'Service', badgeTone: 'slate' },
    { value: 'Repairs', label: '🔧 Repairs', badge: 'Damage', badgeTone: 'rose' },
    { value: 'Roommate', label: '👥 Roommate', badge: 'Shared', badgeTone: 'purple' },
    { value: 'Balance Adjustment', label: '⚖️ Arrears Adjust', badge: 'Ledger', badgeTone: 'amber' },
    { value: 'Credit', label: '🎁 Credit (Deduct)', badge: 'Credit', badgeTone: 'emerald' },
];

export default function PaymentModal({ isOpen, onClose, tenants, locationId, onPaymentRecorded, initialMethod }: PaymentModalProps) {
    const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
    const [tenantArrearData, setTenantArrearData] = useState<any>(null);
    const [tenantPenalty, setTenantPenalty] = useState<{ total_penalty: number; penalty_days: number; penalty_dates: string[]; daily_rate?: number } | null>(null);
    const [prepaymentStatus, setPrepaymentStatus] = useState<any>(null);
    const [loadingArrears, setLoadingArrears] = useState(false);
    const [selectedMonths, setSelectedMonths] = useState<Set<string>>(new Set());
    // Cash is default on web app
    const [paymentMethod, setPaymentMethod] = useState('Cash');
    const [amount, setAmount] = useState('');
    const [mpesaReceipt, setMpesaReceipt] = useState('');
    const [mpesaPhone, setMpesaPhone] = useState('');
    const [referenceNo, setReferenceNo] = useState('');
    const [notes, setNotes] = useState('');
    const [paymentMonth, setPaymentMonth] = useState(() => {
        const n = new Date();
        return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
    });
    const [showReceipt, setShowReceipt] = useState<any>(null);
    const [submitting, setSubmitting] = useState(false);
    const [mpesaTxns, setMpesaTxns] = useState<any[]>([]);
    const [c2bPayments, setC2bPayments] = useState<any[]>([]);
    const [loadingCallbacks, setLoadingCallbacks] = useState(false);

    // ── Update Arrears / Add Charge directly in Pay Rent Modal ──
    const [showAdjustBalance, setShowAdjustBalance] = useState(false);
    const [adjustMode, setAdjustMode] = useState<'add' | 'set'>('add');
    const [adjustAmount, setAdjustAmount] = useState('200');
    const [adjustTargetBalance, setAdjustTargetBalance] = useState('');
    const [adjustCategory, setAdjustCategory] = useState('Water');
    const [adjustNote, setAdjustNote] = useState('');
    const [adjusting, setAdjusting] = useState(false);

    const selectedTenant = useMemo(() => {
        return tenants.find((t: any) => t.tenant_id === selectedTenantId) ?? null;
    }, [tenants, selectedTenantId]);

    const effectiveRent = selectedTenant?.monthly_rent || 0;
    const monthOptions = useMemo(() => getMonthOptions(), []);
    const monthSelectOptions: AuroraSelectOption[] = useMemo(() => {
        const now = new Date();
        const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        return monthOptions.map((o) => ({
            value: o.value,
            label: o.label.replace(' (Advance / Prepay)', ''),
            badge: o.value === cur ? 'CURRENT' : o.value > cur ? 'ADVANCE' : 'PAST',
            badgeTone: o.value === cur ? 'blue' : o.value > cur ? 'emerald' : 'amber',
        }));
    }, [monthOptions]);

    const rentArrearsBalance = useMemo(() => {
        if (tenantArrearData && typeof tenantArrearData.totalDue === 'number') {
            return tenantArrearData.totalDue;
        }
        return selectedTenant?.balance || 0;
    }, [tenantArrearData, selectedTenant]);

    const penaltyAmount = tenantPenalty?.total_penalty || 0;
    const penaltyDaysCount = tenantPenalty?.penalty_days || 0;
    const totalToPayWithPenalty = rentArrearsBalance + penaltyAmount;
    const totalTenantDebt = totalToPayWithPenalty;

    // Arrears update math
    const parsedAdjustAmt = parseFloat(adjustAmount) || 0;
    // Preserve negative numbers entered by user, or enforce negative for Credit
    const rawAdjustSigned = adjustCategory === 'Credit' ? -Math.abs(parsedAdjustAmt) : parsedAdjustAmt;

    // What the user sees as current balance in the folio:
    // If penalty > 0, Total Due = rentArrearsBalance + penaltyAmount (e.g. 6,750 + 850 = 7,600)
    const currentBaseForSet = penaltyAmount > 0 ? totalToPayWithPenalty : rentArrearsBalance;
    const parsedTargetBal = parseFloat(adjustTargetBalance) || 0;

    const effectiveDiff = adjustMode === 'set'
        ? Math.round((parsedTargetBal - currentBaseForSet) * 100) / 100
        : Math.round(rawAdjustSigned * 100) / 100;

    const calculatedNewRentBalance = Math.max(0, Math.round((rentArrearsBalance + effectiveDiff) * 100) / 100);
    const calculatedNewTotalDue = Math.max(0, Math.round((totalToPayWithPenalty + effectiveDiff) * 100) / 100);

    const reloadTenantArrears = useCallback(async (tenantId: number) => {
        setLoadingArrears(true);
        try {
            const [arrears, pen, prep] = await Promise.all([
                getAccumulatedArrearsForTenant(tenantId),
                fetch(`/api/penalties?tenantId=${tenantId}`).then(r => r.json()).catch(() => null),
                getTenantPrepaymentStatus(tenantId)
            ]);
            setTenantArrearData(arrears);
            if (pen && typeof pen.total_penalty === 'number') {
                setTenantPenalty(pen);
            } else {
                setTenantPenalty(null);
            }
            setPrepaymentStatus(prep || null);
        } catch {
            // non-fatal
        } finally {
            setLoadingArrears(false);
        }
    }, []);

    const handleApplyArrearsUpdate = async () => {
        if (!selectedTenantId) {
            toast.error('Please select a tenant first');
            return;
        }
        if (effectiveDiff === 0) {
            toast.error('Adjustment amount is 0 (no change)');
            return;
        }

        setAdjusting(true);
        try {
            const res = await addTenantCharge({
                tenantId: selectedTenantId,
                amount: effectiveDiff,
                type: adjustCategory,
                month: paymentMonth,
                description: adjustNote.trim() || (effectiveDiff < 0 ? `Credit / Arrears Reduction` : `${adjustCategory} adjustment`),
                recordedBy: 'Admin'
            });

            const newTotal = penaltyAmount > 0 ? calculatedNewTotalDue : calculatedNewRentBalance;
            toast.success(`Updated! New total is KES ${newTotal.toLocaleString()}`);
            if (selectedTenant) {
                selectedTenant.balance = calculatedNewRentBalance;
            }
            await reloadTenantArrears(selectedTenantId);
            setShowAdjustBalance(false);
            setAdjustTargetBalance('');
            onPaymentRecorded();
        } catch (err: any) {
            console.error('Failed to update rent arrears:', err);
            toast.error(err.message || 'Failed to update arrears');
        } finally {
            setAdjusting(false);
        }
    };

    // KCB STK Push integration
    const { status: stkStatus, error: stkError, send: stkSend, retry: stkRetry, reset: stkReset } = useStkPush({
        onReceiptReceived: (receipt) => {
            setMpesaReceipt(receipt);
            setPaymentMethod('KCB Buni');
            toast.success('KCB Buni receipt verified & auto-filled!');
        },
    });

    // Reset modal state on open - respect optional initialMethod (default Cash)
    useEffect(() => {
        if (isOpen) {
            setSelectedTenantId(null);
            setTenantArrearData(null);
            setTenantPenalty(null);
            setPrepaymentStatus(null);
            setSelectedMonths(new Set());
            setPaymentMethod(initialMethod || 'Cash');
            setAmount('');
            setMpesaReceipt('');
            setMpesaPhone('');
            setReferenceNo('');
            setNotes('');
            const n = new Date();
            setPaymentMonth(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`);
            setShowReceipt(null);
            stkReset();
            loadCallbacks();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, initialMethod]);

    // Fetch arrears & billing history when tenant changes
    useEffect(() => {
        if (!selectedTenantId) {
            setTenantArrearData(null);
            setTenantPenalty(null);
            setPrepaymentStatus(null);
            setSelectedMonths(new Set());
            return;
        }
        setLoadingArrears(true);
        Promise.all([
            getAccumulatedArrearsForTenant(selectedTenantId),
            fetch(`/api/penalties?tenantId=${selectedTenantId}`).then(r => r.json()).catch(() => null),
            getTenantPrepaymentStatus(selectedTenantId)
        ])
            .then(([arrears, pen, prep]) => {
                setTenantArrearData(arrears);
                if (pen && typeof pen.total_penalty === 'number') {
                    setTenantPenalty(pen);
                } else {
                    setTenantPenalty(null);
                }
                setPrepaymentStatus(prep || null);
            })
            .catch(() => {
                setTenantArrearData(null);
                setTenantPenalty(null);
                setPrepaymentStatus(null);
            })
            .finally(() => setLoadingArrears(false));
    }, [selectedTenantId]);

    const loadCallbacks = async () => {
        setLoadingCallbacks(true);
        try {
            const [m, c2b] = await Promise.all([
                getMpesaTransactions(false),
                c2bSupabase.from('c2b_transactions').select('*').order('created_at', { ascending: false }).limit(60),
            ]);
            setMpesaTxns(m || []);
            setC2bPayments((c2b as any).data || []);
        } catch { /* silent */ }
        setLoadingCallbacks(false);
    };

    const handleTenantSelect = useCallback((id: number | null) => {
        setSelectedTenantId(id);
        setSelectedMonths(new Set());
        const t = tenants.find((x: any) => x.tenant_id === id);
        if (t?.phone) setMpesaPhone(t.phone);
        stkReset();
    }, [tenants, stkReset]);

    // When selecting specific months in the monthly breakdown table
    const handleMonthsSelectionChange = (newMonths: Set<string>) => {
        setSelectedMonths(newMonths);
        if (newMonths.size > 0 && tenantArrearData?.bills) {
            const sum = tenantArrearData.bills
                .filter((b: any) => newMonths.has(b.billing_month))
                .reduce((s: number, b: any) => s + (b.balance || 0), 0);
            if (sum > 0) {
                setAmount(sum.toString());
            }
        }
    };

    const selectCallback = (txn: any) => {
        const amt = txn.trans_amount || txn.amount || 0;
        const code = txn.trans_id || txn.mpesa_receipt || txn.reference || '';
        const rawPhone = txn.msisdn || txn.phone || '';
        const normalizePhone = (p: string) => p.replace(/[^0-9]/g, '').replace(/^254/, '0');
        const txnPhone = normalizePhone(rawPhone);
        const matched = tenants.find((t: any) => {
            const tp = normalizePhone(t.phone || '');
            return tp.length >= 9 && tp === txnPhone;
        });
        setAmount(amt.toString());
        setMpesaReceipt(code);
        setMpesaPhone(rawPhone);
        setPaymentMethod('M-Pesa');
        if (matched) {
            setSelectedTenantId(matched.tenant_id);
            toast.success(`🎯 Auto-matched → ${matched.tenant_name}`);
        }
    };

    const handleStkPush = () => {
        if (!selectedTenant || !amount) { toast.error('Select tenant and enter amount first'); return; }
        stkSend({
            phone: mpesaPhone || selectedTenant.phone || '',
            amount: parseFloat(amount),
            tenantId: selectedTenant.tenant_id,
            tenantName: selectedTenant.tenant_name,
        });
    };

    const handleSubmit = async () => {
        if (!selectedTenantId) { toast.error('Please select a tenant'); return; }
        if (!amount) { toast.error('Please enter a payment amount'); return; }
        const parsedAmount = parseFloat(amount);
        if (isNaN(parsedAmount) || parsedAmount <= 0) { toast.error('Payment amount must be greater than zero'); return; }
        const tenant = tenants.find((t: any) => t.tenant_id === selectedTenantId);
        if (!tenant) { toast.error('Tenant not found'); return; }

        setSubmitting(true);
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            const paymentTime = new Date().toISOString();
            const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const actualMethod = paymentMethod === 'stk_push' ? 'KCB Buni'
                : paymentMethod === 'mpesa_callback' ? 'M-Pesa'
                : paymentMethod;

            const result = await recordPayment({
                tenant_id: selectedTenantId,
                amount: parsedAmount,
                payment_method: actualMethod,
                mpesa_receipt: mpesaReceipt || undefined,
                mpesa_phone: mpesaPhone || undefined,
                reference_no: referenceNo || undefined,
                notes: `[Month: ${paymentMonth}] [Time: ${timeStr}] ${penaltyAmount > 0 ? `[PenaltyCleared:${Math.min(parsedAmount, penaltyAmount)}]` : ''} ${notes || ''}`.trim(),
                recorded_by: user.name || 'Admin',
                location_id: tenant.location_id,
            });

            // Only mark active penalties as Paid if payment EXCEEDED rent arrears and covered penalties
            const excessForPenalties = Math.max(0, Math.round((parsedAmount - rentArrearsBalance) * 100) / 100);
            if (penaltyAmount > 0 && excessForPenalties > 0) {
                await markPenaltiesPaid(selectedTenantId, undefined, excessForPenalties).catch(() => {});
            }

            // 🎆 Play beautiful celebratory audio & show fireworks for ANY payment method
            playPaymentSuccessSound();
            triggerFireworks();

            toast.success('Payment recorded successfully!');
            const balanceBefore = totalToPayWithPenalty;
            setShowReceipt({
                payment_id: (result as any)?.payment_id,
                tenant_name: tenant.tenant_name,
                phone: tenant.phone || '',
                id_number: tenant.id_number || '',
                unit_name: tenant.arms_units?.unit_name || '-',
                location_name: tenant.arms_locations?.location_name || '-',
                monthly_rent: tenant.monthly_rent || 0,
                amount: parsedAmount,
                payment_method: actualMethod,
                mpesa_receipt: mpesaReceipt || '',
                payment_date: paymentTime,
                payment_month: paymentMonth,
                balance_before: balanceBefore,
                balance_after: Math.max(0, balanceBefore - parsedAmount),
                recorded_by: user.name || 'Admin',
                arrears_paid: (result as any).arrearsPaid ?? 0,
                current_rent_paid: (result as any).currentRentPaid ?? 0,
                penalty_amount: penaltyAmount,
                penalty_days: penaltyDaysCount,
            });
            // Update table non-blockingly so celebration animations remain silky smooth
            setTimeout(() => {
                onPaymentRecorded();
            }, 60);
        } catch (err: any) {
            toast.error(err.message || 'Failed to record payment');
        }
        setSubmitting(false);
    };

    if (!isOpen) return null;

    const numAmount = parseFloat(amount) || 0;

    if (showReceipt) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md">
                <RentReceipt payment={showReceipt} onClose={() => { setShowReceipt(null); onClose(); }} />
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#071b45]/60 backdrop-blur-md animate-fadeIn">
        <div
            className="bg-white rounded-[28px] shadow-[0_24px_75px_rgba(7,27,69,0.45)] border-2 border-white w-full overflow-hidden flex flex-col font-sans max-h-[92vh] max-w-[660px] animate-scaleUp"
        >
            {/* ── 1. Radiant Executive Aurora Header ── */}
            <div
                className="relative overflow-hidden px-6 py-4 flex items-center justify-between flex-shrink-0 text-white"
                style={{
                    background: 'linear-gradient(125deg, #071b45 0%, #1d4ed8 48%, #059669 100%)',
                }}
            >
                <div className="absolute -right-8 -top-10 w-36 h-36 rounded-full bg-emerald-400/20 blur-2xl pointer-events-none" />
                <div className="absolute left-1/3 -bottom-10 w-36 h-36 rounded-full bg-cyan-300/15 blur-2xl pointer-events-none" />

                <div className="relative flex items-center gap-3">
                    <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-lg border border-white/25"
                        style={{ background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)' }}
                    >
                        <LuWallet size={21} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-lg font-black text-white leading-tight tracking-tight">
                                Record Rent Payment
                            </h2>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-white/20 text-emerald-100 border border-white/25 backdrop-blur-sm">
                                <LuSparkles size={10} className="text-emerald-300" /> FIFO Auto-Allocate
                            </span>
                        </div>
                        <p className="text-[11px] text-cyan-100 font-semibold mt-0.5">
                            Arrears-first settlement engine with live KCB STK &amp; instant receipting
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    className="relative w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition active:scale-95 border border-white/20"
                    title="Close Modal"
                >
                    <FiX size={16} />
                </button>
            </div>

                {/* ── 2. Bright Executive Body ── */}
                <div className="overflow-y-auto flex-1 px-5 sm:px-6 py-4 space-y-4 bg-gradient-to-b from-[#f4f8ff] via-white to-[#f2fdf9]">

                    {/* Section 1: Tenant Selector */}
                    <div className="rounded-2xl p-3.5 bg-white/95 border border-indigo-100 shadow-xs">
                        <label className="text-[10.5px] font-black uppercase tracking-wider text-indigo-800 mb-1.5 flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                                <FiUser size={11} />
                            </span>
                            <span>1. Select Tenant Folio</span>
                        </label>
                        <SearchableTenantSelector
                            tenants={tenants}
                            selectedTenantId={selectedTenantId}
                            onSelect={handleTenantSelect}
                            placeholder="Search tenant by name, phone, unit, or estate…"
                            selectedBalanceOverride={tenantArrearData ? totalTenantDebt : undefined}
                        />

                        {/* Selected Tenant Quick Folio Strip */}
                        {selectedTenant && (
                            <div className="mt-3 rounded-2xl p-3.5 bg-gradient-to-br from-[#eff6ff] via-white to-[#ecfdf5] border border-indigo-200/80 shadow-xs">
                                <div className="flex items-center justify-between text-xs gap-2.5 flex-wrap sm:flex-nowrap">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                            className="w-10 h-10 rounded-2xl flex items-center justify-center text-sm font-black text-white shrink-0 shadow-sm"
                                            style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #059669 100%)' }}
                                        >
                                            {selectedTenant.tenant_name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-black text-slate-900 truncate">
                                                {selectedTenant.tenant_name}
                                            </p>
                                            <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                                Unit <b className="text-indigo-700">{selectedTenant.arms_units?.unit_name || '—'}</b> · Rent <b className="text-emerald-700">{fmt(effectiveRent)}/mo</b>
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right flex-shrink-0 flex items-center gap-1.5 flex-wrap justify-end">
                                        {penaltyAmount > 0 ? (
                                            <>
                                                {rentArrearsBalance > 0 && (
                                                    <span className="text-[10.5px] font-bold px-2.5 py-1 rounded-full bg-amber-100/90 text-amber-900 border border-amber-300">
                                                        Rent: {fmt(rentArrearsBalance)}
                                                    </span>
                                                )}
                                                <span className="text-[10.5px] font-black px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-300">
                                                    ⚡ Penalty: +{fmt(penaltyAmount)}
                                                </span>
                                                <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-600 text-white shadow-xs">
                                                    Total Due: {fmt(totalToPayWithPenalty)}
                                                </span>
                                            </>
                                        ) : totalTenantDebt > 0 ? (
                                            <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-rose-600 text-white shadow-xs">
                                                Arrears: {fmt(totalTenantDebt)}
                                            </span>
                                        ) : (
                                            <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-600 text-white shadow-xs">
                                                ✓ Up to Date
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowAdjustBalance(!showAdjustBalance);
                                                if (!adjustTargetBalance) {
                                                    setAdjustTargetBalance(String(currentBaseForSet));
                                                }
                                            }}
                                            className="text-[10.5px] font-black px-3 py-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white transition shadow-sm flex items-center gap-1 active:scale-95 cursor-pointer"
                                            title="Update or add to this tenant's rent arrears"
                                        >
                                            <FiEdit3 size={11} />
                                            <span>Update Arrears</span>
                                        </button>
                                    </div>
                                </div>

                                {/* ── Advance Prepayment Highlight Banner (Shown if Tenant has Advance Rent) ── */}
                                {prepaymentStatus?.hasAdvance && (
                                    <div className="mt-2.5 p-3 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border-2 border-emerald-400/80 shadow-xs flex items-center justify-between flex-wrap gap-2">
                                        <div className="flex items-center gap-2.5">
                                            <span className="text-xl">💰</span>
                                            <div>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-[11px] font-black text-emerald-950">
                                                        Prepayment Active:
                                                    </span>
                                                    <span className="font-mono font-black text-emerald-700 bg-white px-2 py-0.5 rounded-lg border border-emerald-300 text-xs shadow-2xs">
                                                        +{fmt(prepaymentStatus.totalAdvance)}
                                                    </span>
                                                </div>
                                                <p className="text-[10.5px] text-emerald-800 font-semibold mt-0.5">
                                                    {prepaymentStatus.isDecCovered
                                                        ? '✓ December 2026 rent is 100% fully covered'
                                                        : prepaymentStatus.decPaidAmount > 0
                                                        ? `Partial December 2026: ${fmt(prepaymentStatus.decPaidAmount)} paid (Rem: ${fmt(prepaymentStatus.decBalance)})`
                                                        : prepaymentStatus.latestCredit > 0
                                                        ? `Overpayment credit: ${fmt(prepaymentStatus.latestCredit)} carried forward`
                                                        : 'Advance payment recorded'}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="px-2.5 py-1 rounded-full text-[9.5px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                                            {prepaymentStatus.isDecCovered ? 'Dec 2026 Covered' : 'Advance Active'}
                                        </span>
                                    </div>
                                )}

                                {/* 1-Click Quick Fill Chips */}
                                <div className="flex items-center gap-1.5 mt-2.5 pt-2.5 border-t border-indigo-100/80 flex-wrap">
                                    <span className="text-[9.5px] font-black uppercase text-indigo-700 flex items-center gap-1 mr-0.5">
                                        <FiZap size={11} className="text-amber-500" /> Quick Fill:
                                    </span>
                                    {penaltyAmount > 0 ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setAmount(totalToPayWithPenalty.toString())}
                                                className="px-3 py-1 rounded-full text-[10.5px] font-black bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white transition shadow-xs flex items-center gap-1"
                                                title="Clear combined Rent and Late Penalties"
                                            >
                                                <span>⚡ Clear Rent + Penalty ({fmt(totalToPayWithPenalty)})</span>
                                            </button>
                                            {rentArrearsBalance > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setAmount(rentArrearsBalance.toString())}
                                                    className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 transition"
                                                >
                                                    Rent Only ({fmt(rentArrearsBalance)})
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setAmount(penaltyAmount.toString())}
                                                className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 transition"
                                            >
                                                Penalty Only ({fmt(penaltyAmount)})
                                            </button>
                                        </>
                                    ) : totalTenantDebt > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setAmount(totalTenantDebt.toString())}
                                            className="px-3 py-1 rounded-full text-[10.5px] font-black bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white transition shadow-xs"
                                        >
                                            Clear Debt ({fmt(totalTenantDebt)})
                                        </button>
                                    ) : null}
                                    {effectiveRent > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setAmount(effectiveRent.toString())}
                                            className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-300 transition"
                                        >
                                            1 Mo. Rent ({fmt(effectiveRent)})
                                        </button>
                                    )}
                                    {/* 📅 Quick Prepay Next Month */}
                                    {effectiveRent > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setAmount(effectiveRent.toString());
                                                const nextM = prepaymentStatus?.isDecCovered ? '2027-01' : '2026-12';
                                                setPaymentMonth(nextM);
                                                toast.success(`Selected ${nextM === '2027-01' ? 'January 2027' : 'December 2026'} Advance Rent (${fmt(effectiveRent)})`);
                                            }}
                                            className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 transition flex items-center gap-1"
                                            title="Prepay next month in advance"
                                        >
                                            <span>📅 Prepay {prepaymentStatus?.isDecCovered ? 'Jan 2027' : 'Dec 2026'} ({fmt(effectiveRent)})</span>
                                        </button>
                                    )}
                                </div>

                                {/* ── Inline Arrears Update / Adjustment Panel (AuroraSelect Edition) ── */}
                                {showAdjustBalance && (
                                    <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 via-orange-50/80 to-yellow-50 border-2 border-amber-300 shadow-sm animate-fadeIn">
                                        <div className="flex items-center justify-between mb-2.5">
                                            <span className="font-black text-amber-950 flex items-center gap-1.5 text-xs">
                                                <span>⚡ Adjust Arrears &amp; Bills</span>
                                                <span className="text-[10px] bg-amber-200/90 text-amber-950 px-2.5 py-0.5 rounded-full font-extrabold">
                                                    Current {penaltyAmount > 0 ? 'Total Due' : 'Rent'}: {fmt(currentBaseForSet)}
                                                </span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setShowAdjustBalance(false)}
                                                className="text-amber-800 hover:text-amber-950 text-xs font-black px-1.5 py-0.5 rounded-lg hover:bg-amber-200/60"
                                            >
                                                ✕
                                            </button>
                                        </div>

                                        {/* Mode selector */}
                                        <div className="flex rounded-xl bg-amber-200/70 p-1 mb-3 gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setAdjustMode('add')}
                                                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-black transition ${
                                                    adjustMode === 'add'
                                                        ? 'bg-white text-amber-950 shadow-sm'
                                                        : 'text-amber-900 hover:bg-white/40'
                                                }`}
                                            >
                                                ➕ Add / Deduct
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAdjustMode('set');
                                                    if (!adjustTargetBalance) setAdjustTargetBalance(String(currentBaseForSet));
                                                }}
                                                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-black transition ${
                                                    adjustMode === 'set'
                                                        ? 'bg-white text-amber-950 shadow-sm'
                                                        : 'text-amber-900 hover:bg-white/40'
                                                }`}
                                            >
                                                🎯 Set Exact {penaltyAmount > 0 ? 'Total Due' : 'Balance'}
                                            </button>
                                        </div>

                                        {adjustMode === 'add' ? (
                                            <div className="space-y-2.5">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                    <div>
                                                        <label className="text-[10px] font-black text-amber-950 uppercase block mb-1">
                                                            Charge / Credit Category
                                                        </label>
                                                        <AuroraSelect
                                                            value={adjustCategory}
                                                            onChange={(val) => setAdjustCategory(val)}
                                                            options={ADJUST_CATEGORY_OPTIONS}
                                                            searchable={false}
                                                            accentColor="indigo"
                                                            icon={<LuSlidersHorizontal size={12} />}
                                                            iconBgClass="bg-amber-100 text-amber-800"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] font-black text-amber-950 uppercase block mb-1">
                                                            Amount (KES) <span className="text-slate-600 font-semibold">(- to deduct)</span>
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            value={adjustAmount}
                                                            onChange={(e) => setAdjustAmount(e.target.value)}
                                                            placeholder="e.g. -400 or +200"
                                                            className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                                                        />
                                                    </div>
                                                </div>

                                                {/* Quick Chips */}
                                                <div className="flex items-center gap-1 flex-wrap">
                                                    <span className="text-[9.5px] font-black text-amber-900 mr-0.5">Quick:</span>
                                                    {[-500, -200, 100, 200, 300, 500, 1000, 2000].map(amt => (
                                                        <button
                                                            key={amt}
                                                            type="button"
                                                            onClick={() => setAdjustAmount(String(amt))}
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black transition border ${
                                                                adjustAmount === String(amt)
                                                                    ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                                                    : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
                                                            }`}
                                                        >
                                                            {amt > 0 ? `+${amt}` : amt}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-bold text-amber-900 uppercase block">
                                                    Desired {penaltyAmount > 0 ? 'Total Due (Rent + 10% Penalty)' : 'Total Balance'} (KES)
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="any"
                                                    value={adjustTargetBalance}
                                                    onChange={(e) => setAdjustTargetBalance(e.target.value)}
                                                    placeholder={`e.g. ${currentBaseForSet}`}
                                                    className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-sm font-black text-slate-900"
                                                />
                                                <p className="text-[10px] text-amber-800">
                                                    Current is <b>{fmt(currentBaseForSet)}</b>. Adjustment required: <b className={effectiveDiff < 0 ? 'text-emerald-700' : 'text-amber-900'}>{effectiveDiff >= 0 ? `+KES ${effectiveDiff.toLocaleString()}` : `-KES ${Math.abs(effectiveDiff).toLocaleString()}`}</b>
                                                </p>
                                            </div>
                                        )}

                                        {/* Optional Note */}
                                        <div className="mt-2">
                                            <input
                                                type="text"
                                                value={adjustNote}
                                                onChange={(e) => setAdjustNote(e.target.value)}
                                                placeholder="Note (e.g. October meter reading, broken tap...)"
                                                className="w-full px-2.5 py-1.5 bg-white/90 border border-amber-200 rounded-lg text-[11px] text-slate-800 placeholder:text-slate-400"
                                            />
                                        </div>

                                        {/* Calculation Preview */}
                                        <div className="mt-2 p-2.5 bg-white/95 rounded-xl border border-amber-300 space-y-1 text-xs">
                                            <div className="flex items-center justify-between text-slate-600">
                                                <span className="text-[11px]">
                                                    Current {penaltyAmount > 0 ? 'Total Due:' : 'Balance:'}
                                                </span>
                                                <span className="font-extrabold text-slate-800">
                                                    {fmt(currentBaseForSet)}
                                                    {penaltyAmount > 0 && (
                                                        <span className="text-[10px] text-slate-400 font-normal ml-1">
                                                            (Rent {fmt(rentArrearsBalance)} + 10% Pen. {fmt(penaltyAmount)})
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between font-extrabold text-[11px]">
                                                <span className="text-amber-800">Adjustment to Apply:</span>
                                                <span className={effectiveDiff < 0 ? 'text-emerald-700' : 'text-amber-700'}>
                                                    {effectiveDiff >= 0 ? '+' : ''}{fmt(effectiveDiff)}
                                                </span>
                                            </div>
                                            <div className="pt-1.5 border-t border-amber-200 flex items-center justify-between">
                                                <span className="text-[11px] font-black uppercase text-slate-800 tracking-wider">
                                                    {penaltyAmount > 0 ? 'New Total Due:' : 'New Balance:'}
                                                </span>
                                                <span className="text-sm font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                                                    {fmt(penaltyAmount > 0 ? calculatedNewTotalDue : calculatedNewRentBalance)}
                                                </span>
                                            </div>
                                            {penaltyAmount > 0 && (
                                                <div className="text-[10px] text-slate-500 flex justify-between pt-0.5">
                                                    <span>New Rent: <b>{fmt(calculatedNewRentBalance)}</b></span>
                                                    <span>10% Penalty (unchanged): <b>{fmt(penaltyAmount)}</b></span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Action Button */}
                                        <button
                                            type="button"
                                            disabled={adjusting || effectiveDiff === 0}
                                            onClick={handleApplyArrearsUpdate}
                                            className="w-full mt-2 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-black text-xs shadow-md transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                                        >
                                            {adjusting ? (
                                                <>Applying Update...</>
                                            ) : (
                                                <>
                                                    <FiCheck size={14} />
                                                    <span>
                                                        Save New {penaltyAmount > 0 ? 'Total Due' : 'Arrears'} ({fmt(penaltyAmount > 0 ? calculatedNewTotalDue : calculatedNewRentBalance)})
                                                    </span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Late Rent Penalty Highlight Alert Box */}
                        {selectedTenant && penaltyAmount > 0 && (
                            <div className="mt-2.5 rounded-xl border border-rose-200/90 bg-rose-50/70 p-2.5">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-5 h-5 rounded-md bg-rose-600 text-white flex items-center justify-center text-[10px] font-black">
                                            ⚡
                                        </span>
                                        <span className="text-[11px] font-black text-rose-900">
                                            Late Rent Penalty Accrued (10% Monthly Flat Fee)
                                        </span>
                                    </div>
                                    <span className="text-[11px] font-black text-rose-700 bg-white px-2 py-0.5 rounded-md border border-rose-200">
                                        +{fmt(penaltyAmount)}
                                    </span>
                                </div>
                                <div className="grid grid-cols-4 gap-1.5 mt-2 text-center text-[10px]">
                                    <div className="bg-white/90 p-1.5 rounded-lg border border-rose-100">
                                        <p className="text-[9px] font-bold text-slate-400 uppercase">Penalty Rate</p>
                                        <p className="font-black text-rose-700">⚡ 10% Flat</p>
                                    </div>
                                    <div className="bg-white/90 p-1.5 rounded-lg border border-rose-100">
                                        <p className="text-[9px] font-bold text-slate-400 uppercase">Effective</p>
                                        <p className="font-extrabold text-slate-700">6th of Month</p>
                                    </div>
                                    <div className="bg-white/90 p-1.5 rounded-lg border border-rose-100">
                                        <p className="text-[9px] font-bold text-slate-400 uppercase">Unpaid Rent</p>
                                        <p className="font-extrabold text-amber-800">{fmt(rentArrearsBalance)}</p>
                                    </div>
                                    <div className="bg-white/90 p-1.5 rounded-lg border border-emerald-200">
                                        <p className="text-[9px] font-bold text-slate-400 uppercase">Total Due</p>
                                        <p className="font-black text-emerald-700">{fmt(totalToPayWithPenalty)}</p>
                                    </div>
                                </div>
                                <p className="text-[10px] text-slate-600 mt-1.5 leading-tight">
                                    Auto-applied on the 6th if rent is uncleared. Total required to fully clear rent & penalty: <b className="text-emerald-700">{fmt(totalToPayWithPenalty)}</b>.
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Section 2: Monthly Arrears Breakdown & Billing History */}
                    {selectedTenantId && (
                        <div>
                            {loadingArrears ? (
                                <div className="flex items-center justify-center gap-2 py-4 rounded-xl bg-white border border-slate-200 text-xs text-slate-500 font-semibold shadow-xs">
                                    <FiRefreshCw size={12} className="animate-spin text-indigo-600" />
                                    <span>Loading tenant monthly billing history…</span>
                                </div>
                            ) : tenantArrearData ? (
                                <ArrearsBreakdownTable
                                    arrearsData={tenantArrearData}
                                    selectedMonths={selectedMonths}
                                    onSelectionChange={handleMonthsSelectionChange}
                                    tenantIsOnVacation={false}
                                    penaltyData={tenantPenalty}
                                />
                            ) : null}
                        </div>
                    )}

                    {/* Section 3: Amount & Month (Bright Aurora Deck) */}
                    <div className="rounded-2xl p-3.5 bg-gradient-to-br from-white via-emerald-50/40 to-indigo-50/40 border border-emerald-200/80 shadow-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[10.5px] font-black uppercase tracking-wider text-emerald-800 mb-1.5 flex items-center gap-1.5">
                                    <span className="w-5 h-5 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                                        <LuDollarSign size={11} />
                                    </span>
                                    <span>Amount Paid (KES) *</span>
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                        KES
                                    </span>
                                    <input
                                        type="number"
                                        min="1"
                                        value={amount}
                                        onChange={e => setAmount(e.target.value)}
                                        placeholder="e.g. 15000"
                                        className="w-full pl-14 pr-3 py-2.5 bg-white border border-emerald-200 rounded-2xl text-base font-black text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100/80 transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-[10.5px] font-black uppercase tracking-wider text-indigo-800 mb-1.5 flex items-center gap-1.5">
                                    <span className="w-5 h-5 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                                        <LuCalendar size={11} />
                                    </span>
                                    <span>Allocation Month *</span>
                                </label>
                                <AuroraSelect
                                    value={paymentMonth}
                                    onChange={(val) => setPaymentMonth(val)}
                                    options={monthSelectOptions}
                                    placeholder="Select billing month…"
                                    searchPlaceholder="Search month…"
                                    accentColor="emerald"
                                    icon={<LuCalendar size={13} />}
                                    iconBgClass="bg-indigo-100 text-indigo-700"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Section 4: Live FIFO Allocation Preview */}
                    {selectedTenantId && numAmount > 0 && (
                        <AllocationPreviewPanel
                            amount={numAmount}
                            arrearsData={tenantArrearData}
                            selectedMonths={selectedMonths}
                            penaltyAmount={penaltyAmount}
                            penaltyDays={penaltyDaysCount}
                        />
                    )}

                    {/* Section 5: Radiant Payment Method Tiles */}
                    <div className="rounded-2xl p-3.5 bg-white/95 border border-indigo-100 shadow-xs">
                        <label className="text-[10.5px] font-black uppercase tracking-wider text-indigo-800 mb-2 flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
                                <FiCreditCard size={11} />
                            </span>
                            <span>Settlement Method</span>
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            {PAYMENT_METHODS.map(m => {
                                const isActive = paymentMethod === m.key;
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        onClick={() => setPaymentMethod(m.key)}
                                        className={`relative flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-2xl text-xs font-black transition-all border ${
                                            isActive
                                                ? `text-white border-transparent shadow-md ${m.ring} scale-[1.02]`
                                                : `bg-white hover:bg-slate-50 text-slate-700 ${m.border}`
                                        }`}
                                        style={isActive ? { background: m.activeBg } : undefined}
                                    >
                                        <span className="text-sm">{m.icon}</span>
                                        <span>{m.label}</span>
                                        {isActive && (
                                            <span className="w-4 h-4 rounded-full bg-white/25 text-white flex items-center justify-center">
                                                <LuCheck size={10} />
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Section 6: Contextual Method Details */}

                    {/* 6A. KCB STK Push Section (Active when user clicks KCB STK) */}
                    {paymentMethod === 'stk_push' && (
                        <div className="bg-white rounded-2xl p-3 border border-emerald-200 shadow-xs">
                            <StkPushSection
                                tenantId={selectedTenantId}
                                amount={amount}
                                phone={mpesaPhone}
                                onPhoneChange={setMpesaPhone}
                                onReceiptReceived={(r) => {
                                    setMpesaReceipt(r);
                                    setPaymentMethod('KCB Buni');
                                    toast.success('KCB Buni receipt auto-filled!');
                                }}
                                status={stkStatus}
                                error={stkError}
                                onSend={handleStkPush}
                                onRetry={stkRetry}
                            />
                        </div>
                    )}

                    {/* 6B. Direct M-Pesa or KCB Buni Details */}
                    {(paymentMethod === 'M-Pesa' || paymentMethod === 'KCB Buni') && (
                        <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
                                        Receipt Code
                                    </label>
                                    <input
                                        type="text"
                                        value={mpesaReceipt}
                                        onChange={e => setMpesaReceipt(e.target.value.toUpperCase())}
                                        placeholder="e.g. UJOJFBAFCM"
                                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800 uppercase focus:outline-none focus:border-indigo-500 focus:bg-white"
                                    />
                                </div>
                                <div>
                                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
                                        Sender Phone
                                    </label>
                                    <input
                                        type="tel"
                                        value={mpesaPhone}
                                        onChange={e => setMpesaPhone(e.target.value)}
                                        placeholder="e.g. 0712345678"
                                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 6C. Bank Slip / Cheque Reference */}
                    {(paymentMethod === 'Bank Transfer' || paymentMethod === 'Cheque') && (
                        <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs">
                            <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                {paymentMethod === 'Bank Transfer' ? 'Bank Slip / Wire Reference' : 'Cheque Serial Number'}
                            </label>
                            <input
                                type="text"
                                value={referenceNo}
                                onChange={e => setReferenceNo(e.target.value)}
                                placeholder={paymentMethod === 'Bank Transfer' ? 'e.g. Equity Ref #...' : 'e.g. CHQ-82910'}
                                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white"
                            />
                        </div>
                    )}

                    {/* 6D. C2B Callback Reconciler */}
                    {paymentMethod === 'mpesa_callback' && (
                        <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs space-y-1.5">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-slate-600 uppercase">Incoming C2B Callbacks</span>
                                <button
                                    type="button"
                                    onClick={loadCallbacks}
                                    className="text-[9px] text-indigo-600 font-bold flex items-center gap-0.5"
                                >
                                    <FiRefreshCw size={9} className={loadingCallbacks ? 'animate-spin' : ''} /> Refresh
                                </button>
                            </div>
                            <div className="rounded-lg border border-slate-100 divide-y divide-slate-100 max-h-32 overflow-y-auto">
                                {c2bPayments.length === 0 && mpesaTxns.length === 0 ? (
                                    <div className="p-3 text-center text-[11px] text-slate-400">No incoming transactions found</div>
                                ) : (
                                    [...c2bPayments, ...mpesaTxns].slice(0, 15).map((txn: any, i: number) => {
                                        const amt = txn.trans_amount || txn.amount || 0;
                                        const phone = txn.msisdn || txn.phone || '—';
                                        const code = txn.trans_id || txn.mpesa_receipt || txn.reference || '—';
                                        return (
                                            <div
                                                key={i}
                                                onClick={() => selectCallback(txn)}
                                                className="flex items-center justify-between px-2.5 py-1.5 text-xs cursor-pointer hover:bg-indigo-50 transition"
                                            >
                                                <div>
                                                    <p className="font-bold text-slate-800 leading-tight">{phone}</p>
                                                    <p className="text-[9px] text-slate-400 font-mono">{code}</p>
                                                </div>
                                                <span className="font-mono font-black text-emerald-700">{fmt(amt)}</span>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                    {/* Section 7: Notes */}
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1 block">
                            Notes (Optional)
                        </label>
                        <textarea
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            rows={2}
                            placeholder="Any transaction notes…"
                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition resize-none"
                        />
                    </div>
                </div>

                {/* ── 3. Luminous Executive Footer ── */}
                <div className="px-6 py-3.5 bg-gradient-to-r from-[#f8faff] via-white to-[#f0fdf9] border-t border-indigo-100 flex items-center justify-between gap-3 flex-shrink-0">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-full text-xs font-black text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 transition shadow-2xs"
                        >
                            Cancel
                        </button>
                        {selectedTenant && numAmount > 0 && (
                            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                                <span>After Pay:</span>
                                <span
                                    className={`px-2 py-0.5 rounded-full font-black ${
                                        totalToPayWithPenalty - numAmount <= 0
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-amber-100 text-amber-900'
                                    }`}
                                >
                                    {totalToPayWithPenalty - numAmount <= 0
                                        ? `✓ Cleared${numAmount > totalToPayWithPenalty ? ` (+${fmt(numAmount - totalToPayWithPenalty)} Adv)` : ''}`
                                        : `${fmt(totalToPayWithPenalty - numAmount)} left`}
                                </span>
                            </div>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0}
                        className="flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-black transition-all shadow-md active:scale-95"
                        style={{
                            background: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? '#e2e8f0'
                                : 'linear-gradient(95deg, #071b45 0%, #4f46e5 45%, #059669 100%)',
                            color: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? '#94a3b8'
                                : 'white',
                            boxShadow: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? undefined
                                : '0 8px 20px rgba(5, 150, 105, 0.35)',
                            cursor: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? 'not-allowed'
                                : 'pointer',
                        }}
                    >
                        {submitting ? (
                            <>
                                <FiRefreshCw size={13} className="animate-spin" />
                                <span>Recording…</span>
                            </>
                        ) : (
                            <>
                                <LuCheck size={14} />
                                <span>
                                    Record Payment {numAmount > 0 ? `(${fmt(numAmount)})` : ''}
                                </span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
