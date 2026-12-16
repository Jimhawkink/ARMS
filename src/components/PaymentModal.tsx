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
    { value: 'Balance Adjustment', label: '⚖️ Arrears Adjust', badge: 'Ledger', badgeTone: 'amber' },
    { value: 'Credit', label: '🎁 Credit (Deduct)', badge: 'Credit', badgeTone: 'emerald' },
    { value: 'Water', label: '💧 Water Bill', badge: 'Utility', badgeTone: 'blue' },
    { value: 'Electricity', label: '⚡ Electricity', badge: 'Utility', badgeTone: 'amber' },
    { value: 'Garbage', label: '🗑️ Garbage', badge: 'Service', badgeTone: 'slate' },
    { value: 'Repairs', label: '🔧 Repairs', badge: 'Damage', badgeTone: 'rose' },
    { value: 'Roommate', label: '👥 Roommate', badge: 'Shared', badgeTone: 'purple' },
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
    const [adjustCategory, setAdjustCategory] = useState('Balance Adjustment');
    const [adjustTargetScope, setAdjustTargetScope] = useState<'fifo' | 'month_first'>('fifo');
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
    const rawAdjustSigned = adjustCategory === 'Credit' ? -Math.abs(parsedAdjustAmt) : parsedAdjustAmt;
    const currentBaseForSet = penaltyAmount > 0 ? totalToPayWithPenalty : rentArrearsBalance;
    const parsedTargetBal = parseFloat(adjustTargetBalance);
    const hasValidTarget = !isNaN(parsedTargetBal) && parsedTargetBal >= 0;

    const rawDiff = adjustMode === 'set'
        ? (hasValidTarget ? Math.round((parsedTargetBal - currentBaseForSet) * 100) / 100 : 0)
        : Math.round(rawAdjustSigned * 100) / 100;
    const effectiveDiff = rawDiff < 0 ? Math.max(-rentArrearsBalance, rawDiff) : rawDiff;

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
        if (effectiveDiff === 0 && !(adjustMode === 'set' && hasValidTarget)) {
            toast.error('Adjustment amount is 0 (no change)');
            return;
        }

        setAdjusting(true);
        try {
            const now = new Date();
            const curMo = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const adjMonth = paymentMonth && paymentMonth <= curMo ? paymentMonth : curMo;
            const resolvedType =
                adjustMode === 'set'
                    ? effectiveDiff < 0
                        ? 'Credit'
                        : 'Balance Adjustment'
                    : adjustCategory;

            const res = await addTenantCharge({
                tenantId: selectedTenantId,
                amount: effectiveDiff,
                type: resolvedType,
                month: adjMonth,
                description:
                    adjustNote.trim() ||
                    (effectiveDiff < 0 ? 'Credit / Arrears Reduction' : `${resolvedType} adjustment`),
                recordedBy: 'Admin',
                mode: adjustMode,
                targetBalance: adjustMode === 'set' ? calculatedNewRentBalance : undefined,
                allocationStrategy: adjustTargetScope,
            });

            const confirmedRentBal = typeof res.newBalance === 'number' ? res.newBalance : calculatedNewRentBalance;
            const newTotal = penaltyAmount > 0 ? confirmedRentBal + penaltyAmount : confirmedRentBal;
            toast.success(`Updated! New balance is KES ${newTotal.toLocaleString()}`);
            await reloadTenantArrears(selectedTenantId);
            setShowAdjustBalance(false);
            setAdjustTargetBalance('');
            setAdjustNote('');
            setSelectedMonths(new Set());
            setAmount(newTotal > 0 ? String(newTotal) : '');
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
            setShowAdjustBalance(false);
            setAdjustMode('add');
            setAdjustCategory('Balance Adjustment');
            setAdjustAmount('200');
            setAdjustTargetBalance('');
            setAdjustTargetScope('fifo');
            setAdjustNote('');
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
        setShowAdjustBalance(false);
        setAdjustMode('add');
        setAdjustCategory('Balance Adjustment');
        setAdjustAmount('200');
        setAdjustTargetBalance('');
        setAdjustTargetScope('fifo');
        setAdjustNote('');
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

            const excessForPenalties = Math.max(0, Math.round((parsedAmount - rentArrearsBalance) * 100) / 100);
            const appliedPenaltyCleared = Math.min(excessForPenalties, penaltyAmount);

            const result = await recordPayment({
                tenant_id: selectedTenantId,
                amount: parsedAmount,
                payment_method: actualMethod,
                mpesa_receipt: mpesaReceipt || undefined,
                mpesa_phone: mpesaPhone || undefined,
                reference_no: referenceNo || undefined,
                notes: `[Month: ${paymentMonth}] [Time: ${timeStr}] ${appliedPenaltyCleared > 0 ? `[PenaltyCleared:${appliedPenaltyCleared}]` : ''} ${notes || ''}`.trim(),
                recorded_by: user.name || 'Admin',
                location_id: tenant.location_id,
            });

            // Only mark active penalties as Paid if payment EXCEEDED rent arrears and covered penalties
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#071b45]/60 backdrop-blur-md animate-fadeIn">
        <div
            className="bg-white rounded-2xl shadow-[0_20px_60px_rgba(7,27,69,0.42)] border-2 border-white w-full overflow-hidden flex flex-col font-sans max-h-[92vh] max-w-[520px] animate-scaleUp"
        >
            {/* ── 1. Compact Radiant Executive Aurora Header ── */}
            <div
                className="relative overflow-hidden px-4 py-2.5 flex items-center justify-between flex-shrink-0 text-white"
                style={{
                    background: 'linear-gradient(125deg, #071b45 0%, #1d4ed8 50%, #059669 100%)',
                }}
            >
                <div className="relative flex items-center gap-2.5">
                    <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm border border-white/25"
                        style={{ background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)' }}
                    >
                        <LuWallet size={16} />
                    </div>
                    <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <h2 className="text-sm font-black text-white leading-tight tracking-tight">
                                Record Rent Payment
                            </h2>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[8.5px] font-black uppercase tracking-wider bg-white/20 text-emerald-100 border border-white/25">
                                <LuSparkles size={8} className="text-emerald-300" /> FIFO Auto
                            </span>
                        </div>
                        <p className="text-[10px] text-cyan-100 font-medium leading-tight">
                            Arrears-first settlement with KCB STK &amp; instant receipting
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    className="relative w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition active:scale-95 border border-white/20"
                    title="Close Modal"
                >
                    <FiX size={14} />
                </button>
            </div>

                {/* ── 2. Compact Bright Body ── */}
                <div className="overflow-y-auto flex-1 px-4 py-3 space-y-2.5 bg-gradient-to-b from-[#f4f8ff] via-white to-[#f2fdf9]">

                    {/* Section 1: Tenant Selector */}
                    <div className="rounded-xl p-2.5 bg-white/95 border border-indigo-100 shadow-2xs">
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-indigo-800 mb-1 flex items-center gap-1">
                            <FiUser size={10} className="text-indigo-600" />
                            <span>1. Select Tenant Folio</span>
                        </label>
                        <SearchableTenantSelector
                            tenants={tenants}
                            selectedTenantId={selectedTenantId}
                            onSelect={handleTenantSelect}
                            placeholder="Search tenant by name, phone, unit…"
                            selectedBalanceOverride={tenantArrearData ? totalTenantDebt : undefined}
                        />

                        {/* Selected Tenant Quick Folio Strip */}
                        {selectedTenant && (
                            <div className="mt-2 rounded-xl p-2.5 bg-gradient-to-br from-[#eff6ff] via-white to-[#ecfdf5] border border-indigo-200/80 shadow-2xs">
                                <div className="flex items-center justify-between text-xs gap-2 flex-wrap sm:flex-nowrap">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <div
                                            className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0 shadow-2xs"
                                            style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #059669 100%)' }}
                                        >
                                            {selectedTenant.tenant_name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-black text-slate-900 truncate">
                                                {selectedTenant.tenant_name}
                                            </p>
                                            <p className="text-[10px] font-semibold text-slate-500">
                                                Unit <b className="text-indigo-700">{selectedTenant.arms_units?.unit_name || '—'}</b> · Rent <b className="text-emerald-700">{fmt(effectiveRent)}/mo</b>
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right flex-shrink-0 flex items-center gap-1 flex-wrap justify-end">
                                        {penaltyAmount > 0 ? (
                                            <>
                                                {rentArrearsBalance > 0 && (
                                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-amber-100/90 text-amber-900 border border-amber-300">
                                                        Rent: {fmt(rentArrearsBalance)}
                                                    </span>
                                                )}
                                                <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-300">
                                                    ⚡ +{fmt(penaltyAmount)}
                                                </span>
                                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                                    Due: {fmt(totalToPayWithPenalty)}
                                                </span>
                                            </>
                                        ) : totalTenantDebt > 0 ? (
                                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-600 text-white">
                                                Due: {fmt(totalTenantDebt)}
                                            </span>
                                        ) : (
                                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                                ✓ Up to Date
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const nextOpen = !showAdjustBalance;
                                                setShowAdjustBalance(nextOpen);
                                                if (nextOpen) {
                                                    setAdjustTargetBalance(String(currentBaseForSet));
                                                }
                                            }}
                                            className="text-[9.5px] font-black px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white transition shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                                            title="Update or add to this tenant's rent arrears"
                                        >
                                            <FiEdit3 size={10} />
                                            <span>Update Arrears</span>
                                        </button>
                                    </div>
                                </div>

                                {/* ── Advance Prepayment Highlight Banner (Strictly Future Months Only) ── */}
                                {prepaymentStatus?.hasAdvance && (() => {
                                    const nextM = prepaymentStatus.nextMonth || '';
                                    const nextLabel = nextM
                                        ? new Date(`${nextM}-02`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                                        : 'Next Month';
                                    const nextShort = nextM
                                        ? new Date(`${nextM}-02`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                                        : 'Next Mo';
                                    return (
                                        <div className="mt-2 p-2 rounded-xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-400/80 flex items-center justify-between flex-wrap gap-1.5">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm">💰</span>
                                                <div>
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-[10px] font-black text-emerald-950">
                                                            Prepayment Active:
                                                        </span>
                                                        <span className="font-mono font-black text-emerald-700 bg-white px-1.5 py-0.2 rounded border border-emerald-300 text-[10px]">
                                                            +{fmt(prepaymentStatus.totalAdvance)}
                                                        </span>
                                                    </div>
                                                    <p className="text-[9.5px] text-emerald-800 font-medium">
                                                        {prepaymentStatus.nextMonthCovered
                                                            ? `✓ ${nextLabel} rent is 100% covered`
                                                            : prepaymentStatus.nextMonthPaidAmount > 0
                                                            ? `Partial ${nextShort}: ${fmt(prepaymentStatus.nextMonthPaidAmount)} paid (Rem: ${fmt(prepaymentStatus.nextMonthBalance)})`
                                                            : prepaymentStatus.latestCredit > 0
                                                            ? `Overpayment credit: ${fmt(prepaymentStatus.latestCredit)} carried forward`
                                                            : 'Future advance rent recorded'}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="px-2 py-0.5 rounded-full text-[8.5px] font-black uppercase bg-emerald-600 text-white">
                                                {prepaymentStatus.nextMonthCovered ? `${nextShort} Covered` : 'Advance'}
                                            </span>
                                        </div>
                                    );
                                })()}

                                {/* 1-Click Quick Fill Chips */}
                                <div className="flex items-center gap-1 mt-2 pt-2 border-t border-indigo-100/80 flex-wrap">
                                    <span className="text-[9px] font-black uppercase text-indigo-700 flex items-center gap-0.5 mr-0.5">
                                        <FiZap size={10} className="text-amber-500" /> Quick:
                                    </span>
                                    {penaltyAmount > 0 ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setAmount(totalToPayWithPenalty.toString())}
                                                className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-gradient-to-r from-emerald-600 to-teal-600 text-white transition flex items-center gap-1"
                                            >
                                                <span>⚡ Rent+Pen ({fmt(totalToPayWithPenalty)})</span>
                                            </button>
                                            {rentArrearsBalance > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setAmount(rentArrearsBalance.toString())}
                                                    className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 transition"
                                                >
                                                    Rent ({fmt(rentArrearsBalance)})
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setAmount(penaltyAmount.toString())}
                                                className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 transition"
                                            >
                                                Pen ({fmt(penaltyAmount)})
                                            </button>
                                        </>
                                    ) : totalTenantDebt > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setAmount(totalTenantDebt.toString())}
                                            className="px-2.5 py-0.5 rounded-full text-[9.5px] font-black bg-gradient-to-r from-rose-600 to-amber-600 text-white transition"
                                        >
                                            Clear Debt ({fmt(totalTenantDebt)})
                                        </button>
                                    ) : null}
                                    {effectiveRent > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setAmount(effectiveRent.toString())}
                                            className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-300 transition"
                                        >
                                            1 Mo. ({fmt(effectiveRent)})
                                        </button>
                                    )}
                                    {effectiveRent > 0 && (() => {
                                        const now = new Date();
                                        const baseOffset = prepaymentStatus?.nextMonthCovered ? 2 : 1;
                                        const targetDate = new Date(now.getFullYear(), now.getMonth() + baseOffset, 1);
                                        const prepayMonth = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}`;
                                        const prepayShort = targetDate.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
                                        const prepayLong = targetDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                                        return (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAmount(effectiveRent.toString());
                                                    setPaymentMonth(prepayMonth);
                                                    toast.success(`Selected ${prepayLong} Advance Rent (${fmt(effectiveRent)})`);
                                                }}
                                                className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 transition"
                                            >
                                                📅 Prepay {prepayShort} ({fmt(effectiveRent)})
                                            </button>
                                        );
                                    })()}
                                </div>

                                {/* ── Inline Compact Arrears Adjustment Drawer ── */}
                                {showAdjustBalance && (
                                    <div className="mt-2 p-2.5 rounded-xl bg-gradient-to-br from-amber-50 via-orange-50/70 to-yellow-50 border border-amber-300 shadow-2xs animate-fadeIn space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="font-black text-amber-950 flex items-center gap-1.5 text-[11px]">
                                                <span>⚡ Adjust Arrears</span>
                                                <span className="text-[9.5px] bg-amber-200/90 text-amber-950 px-2 py-0.5 rounded-full font-extrabold">
                                                    Now: {fmt(currentBaseForSet)}
                                                </span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setShowAdjustBalance(false)}
                                                className="text-amber-800 hover:text-amber-950 text-xs font-black px-1 rounded hover:bg-amber-200/60"
                                            >
                                                ✕
                                            </button>
                                        </div>

                                        {/* Mode selector */}
                                        <div className="flex rounded-lg bg-amber-200/70 p-0.5 gap-0.5">
                                            <button
                                                type="button"
                                                onClick={() => setAdjustMode('add')}
                                                className={`flex-1 py-1 rounded-md text-[10px] font-black transition ${
                                                    adjustMode === 'add'
                                                        ? 'bg-white text-amber-950 shadow-2xs'
                                                        : 'text-amber-900 hover:bg-white/40'
                                                }`}
                                            >
                                                ➕ Add / Deduct
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAdjustMode('set');
                                                    setAdjustTargetBalance(String(currentBaseForSet));
                                                }}
                                                className={`flex-1 py-1 rounded-md text-[10px] font-black transition ${
                                                    adjustMode === 'set'
                                                        ? 'bg-white text-amber-950 shadow-2xs'
                                                        : 'text-amber-900 hover:bg-white/40'
                                                }`}
                                            >
                                                🎯 Set Exact {penaltyAmount > 0 ? 'Total Due' : 'Balance'}
                                            </button>
                                        </div>

                                        {adjustMode === 'add' ? (
                                            <div className="space-y-1.5">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <div>
                                                        <label className="text-[9px] font-black text-amber-950 uppercase block mb-0.5">
                                                            Category
                                                        </label>
                                                        <AuroraSelect
                                                            value={adjustCategory}
                                                            onChange={(val) => setAdjustCategory(val)}
                                                            options={ADJUST_CATEGORY_OPTIONS}
                                                            searchable={false}
                                                            accentColor="indigo"
                                                            icon={<LuSlidersHorizontal size={11} />}
                                                            iconBgClass="bg-amber-100 text-amber-800"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[9px] font-black text-amber-950 uppercase block mb-0.5">
                                                            Amount (KES) <span className="text-slate-500 font-normal">(- deduct)</span>
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            value={adjustAmount}
                                                            onChange={(e) => setAdjustAmount(e.target.value)}
                                                            placeholder="e.g. -400 or +200"
                                                            className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                                                        />
                                                    </div>
                                                </div>

                                                {/* Quick Chips */}
                                                <div className="flex items-center gap-1 flex-wrap">
                                                    <span className="text-[9px] font-black text-amber-900">Quick:</span>
                                                    {[-500, -200, 100, 200, 300, 500, 1000, 2000].map(amt => (
                                                        <button
                                                            key={amt}
                                                            type="button"
                                                            onClick={() => setAdjustAmount(String(amt))}
                                                            className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black transition border ${
                                                                adjustAmount === String(amt)
                                                                    ? 'bg-amber-600 text-white border-amber-700'
                                                                    : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
                                                            }`}
                                                        >
                                                            {amt > 0 ? `+${amt}` : amt}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="space-y-1">
                                                <label className="text-[9px] font-black text-amber-900 uppercase block">
                                                    Desired {penaltyAmount > 0 ? 'Total Due (Rent + Penalty)' : 'Total Balance'} (KES)
                                                </label>
                                                <input
                                                    type="number"
                                                    min={penaltyAmount > 0 ? penaltyAmount : 0}
                                                    step="any"
                                                    value={adjustTargetBalance}
                                                    onChange={(e) => setAdjustTargetBalance(e.target.value)}
                                                    placeholder={`e.g. ${currentBaseForSet}`}
                                                    className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-black text-slate-900"
                                                />
                                                <p className="text-[9.5px] text-amber-800">
                                                    Now <b>{fmt(currentBaseForSet)}</b> · Delta:{' '}
                                                    <b className={effectiveDiff < 0 ? 'text-emerald-700' : 'text-amber-900'}>
                                                        {effectiveDiff >= 0 ? `+KES ${effectiveDiff.toLocaleString()}` : `-KES ${Math.abs(effectiveDiff).toLocaleString()}`}
                                                    </b>
                                                </p>
                                            </div>
                                        )}

                                        {effectiveDiff < 0 && (
                                            <div className="flex items-center justify-between gap-2 bg-white/80 px-2 py-1 rounded-lg border border-amber-200/80 text-[10px]">
                                                <span className="font-bold text-amber-900">Deduct From:</span>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setAdjustTargetScope('fifo')}
                                                        className={`px-2 py-0.5 rounded-md font-black transition ${
                                                            adjustTargetScope === 'fifo'
                                                                ? 'bg-emerald-600 text-white'
                                                                : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                                                        }`}
                                                    >
                                                        Oldest Arrears First (FIFO)
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setAdjustTargetScope('month_first')}
                                                        className={`px-2 py-0.5 rounded-md font-black transition ${
                                                            adjustTargetScope === 'month_first'
                                                                ? 'bg-indigo-600 text-white'
                                                                : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                                                        }`}
                                                    >
                                                        {paymentMonth} First
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {/* Optional Note */}
                                        <input
                                            type="text"
                                            value={adjustNote}
                                            onChange={(e) => setAdjustNote(e.target.value)}
                                            placeholder="Note (e.g. Water meter reading, waived fee...)"
                                            className="w-full px-2.5 py-1.5 bg-white/90 border border-amber-200 rounded-xl text-[11px] text-slate-800 placeholder:text-slate-400"
                                        />

                                        {/* Calculation Preview + Save Button */}
                                        <div className="p-2 bg-white/95 rounded-xl border border-amber-300 flex items-center justify-between gap-2 text-[11px]">
                                            <div>
                                                <span className="text-slate-500 font-semibold">New Balance:</span>{' '}
                                                <span className="font-black text-rose-600">
                                                    {fmt(penaltyAmount > 0 ? calculatedNewTotalDue : calculatedNewRentBalance)}
                                                </span>
                                                {penaltyAmount > 0 && (
                                                    <span className="text-[9.5px] text-slate-400 ml-1">
                                                        (Rent {fmt(calculatedNewRentBalance)} + Pen {fmt(penaltyAmount)})
                                                    </span>
                                                )}
                                            </div>
                                            <span className={`font-black text-[10px] ${effectiveDiff < 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                                {effectiveDiff >= 0 ? '+' : ''}{fmt(effectiveDiff)}
                                            </span>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={adjusting || (effectiveDiff === 0 && !(adjustMode === 'set' && hasValidTarget))}
                                            onClick={handleApplyArrearsUpdate}
                                            className="w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-black text-[11px] shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1"
                                        >
                                            {adjusting ? (
                                                <>Saving Update…</>
                                            ) : (
                                                <>
                                                    <FiCheck size={12} />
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

                    {/* Section 3: Amount & Month (Compact Aurora Deck) */}
                    <div className="rounded-xl p-2.5 bg-gradient-to-br from-white via-emerald-50/35 to-indigo-50/35 border border-emerald-200/80 shadow-2xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="text-[9.5px] font-black uppercase tracking-wider text-emerald-800 mb-1 flex items-center gap-1">
                                    <LuDollarSign size={10} className="text-emerald-600" />
                                    <span>Amount Paid (KES) *</span>
                                </label>
                                <div className="relative">
                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black">
                                        KES
                                    </span>
                                    <input
                                        type="number"
                                        min="1"
                                        value={amount}
                                        onChange={e => setAmount(e.target.value)}
                                        placeholder="e.g. 15000"
                                        className="w-full pl-11 pr-2.5 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs font-black text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-[9.5px] font-black uppercase tracking-wider text-indigo-800 mb-1 flex items-center gap-1">
                                    <LuCalendar size={10} className="text-indigo-600" />
                                    <span>Allocation Month *</span>
                                </label>
                                <AuroraSelect
                                    value={paymentMonth}
                                    onChange={(val) => setPaymentMonth(val)}
                                    options={monthSelectOptions}
                                    placeholder="Select billing month…"
                                    searchPlaceholder="Search month…"
                                    accentColor="emerald"
                                    icon={<LuCalendar size={12} />}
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

                    {/* Section 5: Compact Radiant Payment Method Tiles */}
                    <div className="rounded-xl p-2.5 bg-white/95 border border-indigo-100 shadow-2xs">
                        <label className="text-[9.5px] font-black uppercase tracking-wider text-indigo-800 mb-1.5 flex items-center gap-1">
                            <FiCreditCard size={10} className="text-purple-600" />
                            <span>Settlement Method</span>
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                            {PAYMENT_METHODS.map(m => {
                                const isActive = paymentMethod === m.key;
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        onClick={() => setPaymentMethod(m.key)}
                                        className={`relative flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-black transition-all border ${
                                            isActive
                                                ? `text-white border-transparent shadow-sm ${m.ring}`
                                                : `bg-white hover:bg-slate-50 text-slate-700 ${m.border}`
                                        }`}
                                        style={isActive ? { background: m.activeBg } : undefined}
                                    >
                                        <span className="text-xs">{m.icon}</span>
                                        <span>{m.label}</span>
                                        {isActive && (
                                            <LuCheck size={10} className="text-white" />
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

                {/* ── 3. Compact Luminous Footer ── */}
                <div className="px-4 py-2.5 bg-gradient-to-r from-[#f8faff] via-white to-[#f0fdf9] border-t border-indigo-100 flex items-center justify-between gap-2 flex-shrink-0">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-1.5 rounded-full text-[11px] font-black text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 transition"
                        >
                            Cancel
                        </button>
                        {selectedTenant && numAmount > 0 && (
                            <div className="hidden sm:flex items-center gap-1 text-[10px] font-bold text-slate-600">
                                <span>After:</span>
                                <span
                                    className={`px-2 py-0.5 rounded-full font-black ${
                                        totalToPayWithPenalty - numAmount <= 0
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-amber-100 text-amber-900'
                                    }`}
                                >
                                    {totalToPayWithPenalty - numAmount <= 0
                                        ? `✓ Cleared${numAmount > totalToPayWithPenalty ? ` (+${fmt(numAmount - totalToPayWithPenalty)})` : ''}`
                                        : `${fmt(totalToPayWithPenalty - numAmount)} left`}
                                </span>
                            </div>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0}
                        className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-black transition-all shadow-sm active:scale-95"
                        style={{
                            background: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? '#e2e8f0'
                                : 'linear-gradient(95deg, #071b45 0%, #4f46e5 45%, #059669 100%)',
                            color: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? '#94a3b8'
                                : 'white',
                            boxShadow: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? undefined
                                : '0 6px 16px rgba(5, 150, 105, 0.3)',
                            cursor: (submitting || !selectedTenantId || !amount || parseFloat(amount) <= 0)
                                ? 'not-allowed'
                                : 'pointer',
                        }}
                    >
                        {submitting ? (
                            <>
                                <FiRefreshCw size={12} className="animate-spin" />
                                <span>Recording…</span>
                            </>
                        ) : (
                            <>
                                <LuCheck size={13} />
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
