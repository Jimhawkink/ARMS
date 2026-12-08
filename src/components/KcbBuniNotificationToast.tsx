'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { getKcbBuniPayments, markPaymentVerified } from '@/lib/supabase';
import { playPaymentSuccessSound } from '@/lib/soundEffects';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { fmtKES } from '@/components/dashboard/UltraRentalCharts';
import toast from 'react-hot-toast';
import {
    LuCalendar,
    LuCheckCheck,
    LuClock,
    LuCopy,
    LuRefreshCw,
    LuSearch,
    LuSmartphone,
    LuX,
    LuZap,
} from 'react-icons/lu';

interface KcbToastItem {
    payment_id: number;
    amount: number;
    tenant_name: string;
    unit_name: string;
    location_name: string;
    phone: string;
    receipt: string;
    payment_date: string;
    notes: string;
    is_verified: boolean;
}

const STORAGE_KEY = 'arms_verified_kcb_payments';
const PAGE_SIZE = 10;

function getLocalVerified(): Set<string> {
    if (typeof window === 'undefined') return new Set();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
        return new Set();
    }
}

function saveLocalVerified(idOrReceipt: string) {
    if (typeof window === 'undefined' || !idOrReceipt) return;
    try {
        const set = getLocalVerified();
        set.add(String(idOrReceipt));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch { /* ignore */ }
}

function formatDateAndTime(iso: string): { date: string; time: string } {
    if (!iso) return { date: '—', time: '—' };
    try {
        const d = new Date(iso);
        return {
            date: d.toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' }),
            time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
        };
    } catch {
        return { date: '—', time: '—' };
    }
}

/**
 * Executive Aurora C2B KCB Toast & Expandable Queue Drawer:
 * - Minimized to a sleek bottom-right pill so it never obscures navbar or KPI cards.
 * - Expands into an Image-2-styled M-Pesa/KCB Till card panel with search, refresh, Verify All,
 *   numbered white cards, green receipt code pill, blue date pill, purple time pill, and 10/page pagination.
 */
export default function KcbBuniNotificationToast() {
    const router = useRouter();
    const [pendingItems, setPendingItems] = useState<KcbToastItem[]>([]);
    const [expanded, setExpanded] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [verifyingId, setVerifyingId] = useState<number | null>(null);
    const [bulkVerifying, setBulkVerifying] = useState(false);
    const knownIdsRef = useRef<Set<number>>(new Set());
    const isFirstRunRef = useRef(true);

    const checkPayments = useCallback(async () => {
        setLoading(true);
        try {
            const rawPayments = await getKcbBuniPayments(200);
            const localVerified = getLocalVerified();
            const now = Date.now();
            const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

            const unverifiedList: KcbToastItem[] = [];

            for (const p of rawPayments) {
                const idStr = String(p.payment_id);
                const receiptStr = String(p.mpesa_receipt || p.reference_no || '');

                const isVerified =
                    p.is_verified ||
                    localVerified.has(idStr) ||
                    (receiptStr && localVerified.has(receiptStr)) ||
                    (p.notes && (p.notes.includes('[VerifiedBy:') || p.notes.includes('[Verified:true]')));

                if (!isVerified) {
                    const pTime = new Date(p.payment_date || p.created_at || now).getTime();
                    if (pTime >= sevenDaysAgo || unverifiedList.length < 50) {
                        const tenant = p.arms_tenants;
                        const unitName = tenant?.arms_units?.unit_name || (tenant?.unit_id ? `Room ${tenant.unit_id}` : '');
                        const locationName =
                            p.arms_locations?.location_name || tenant?.arms_locations?.location_name || '';

                        unverifiedList.push({
                            payment_id: p.payment_id,
                            amount: p.amount || 0,
                            tenant_name: tenant?.tenant_name || 'Tenant Payment',
                            unit_name: unitName,
                            location_name: locationName,
                            phone: p.mpesa_phone || tenant?.phone || '',
                            receipt: p.mpesa_receipt || p.reference_no || `KCB-${p.payment_id}`,
                            payment_date: p.payment_date || p.created_at || new Date().toISOString(),
                            notes: p.notes || '',
                            is_verified: false,
                        });
                    }
                }
            }

            if (!isFirstRunRef.current && unverifiedList.length > 0) {
                const hasNew = unverifiedList.some((item) => !knownIdsRef.current.has(item.payment_id));
                if (hasNew) {
                    playPaymentSuccessSound();
                    setDismissed(false);
                }
            }
            isFirstRunRef.current = false;
            knownIdsRef.current = new Set(unverifiedList.map((item) => item.payment_id));
            setPendingItems(unverifiedList);
        } catch (err: any) {
            console.error('KcbBuniNotificationToast error:', err?.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        checkPayments();
        const interval = setInterval(checkPayments, 15000);
        return () => clearInterval(interval);
    }, [checkPayments]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return pendingItems;
        return pendingItems.filter((it) =>
            `${it.tenant_name} ${it.receipt} ${it.unit_name} ${it.location_name} ${it.phone}`
                .toLowerCase()
                .includes(q)
        );
    }, [pendingItems, search]);

    const totalKes = useMemo(
        () => filtered.reduce((s, it) => s + (Number(it.amount) || 0), 0),
        [filtered]
    );

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const handleVerify = async (item: KcbToastItem, e: React.MouseEvent) => {
        e.stopPropagation();
        setVerifyingId(item.payment_id);
        try {
            const userStr = typeof window !== 'undefined' ? localStorage.getItem('arms_user') : null;
            const user = userStr ? JSON.parse(userStr) : null;
            const managerName = user?.name || user?.email || 'Manager';

            await markPaymentVerified(item.payment_id, managerName);
            saveLocalVerified(String(item.payment_id));
            if (item.receipt) saveLocalVerified(item.receipt);

            playPaymentSuccessSound();
            toast.success(`Verified: ${item.tenant_name} (${fmtKES(item.amount)})`, { icon: '✅', duration: 2600 });
            setPendingItems((prev) => prev.filter((t) => t.payment_id !== item.payment_id));
        } catch (err: any) {
            toast.error(`Verification error: ${err.message}`);
        } finally {
            setVerifyingId(null);
        }
    };

    const handleVerifyAll = async () => {
        if (!filtered.length) return;
        setBulkVerifying(true);
        try {
            const userStr = typeof window !== 'undefined' ? localStorage.getItem('arms_user') : null;
            const user = userStr ? JSON.parse(userStr) : null;
            const managerName = user?.name || user?.email || 'Manager';

            const batch = filtered.slice(0, 20);
            for (const item of batch) {
                await markPaymentVerified(item.payment_id, managerName);
                saveLocalVerified(String(item.payment_id));
                if (item.receipt) saveLocalVerified(item.receipt);
            }

            playPaymentSuccessSound();
            toast.success(`Verified ${batch.length} KCB payments!`, { icon: '🎉' });
            const verifiedIds = new Set(batch.map((b) => b.payment_id));
            setPendingItems((prev) => prev.filter((p) => !verifiedIds.has(p.payment_id)));
        } catch (err: any) {
            toast.error(`Error: ${err.message}`);
        } finally {
            setBulkVerifying(false);
        }
    };

    const handleCopy = (text: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text);
            toast.success(`Copied: ${text}`, { duration: 1400 });
        }
    };

    if (pendingItems.length === 0 || dismissed) return null;

    return (
        <div className="fixed bottom-12 right-4 z-[85] flex flex-col items-end gap-2 pointer-events-auto no-print max-w-[calc(100vw-2rem)]">
            {!expanded ? (
                <div
                    className="flex items-center gap-1.5 rounded-full p-1 pr-2 shadow-[0_10px_30px_rgba(4,17,48,0.28)] border border-emerald-400/45 text-white"
                    style={{ background: 'linear-gradient(95deg, #041d29 0%, #071b45 45%, #059669 100%)' }}
                >
                    <button
                        type="button"
                        onClick={() => setExpanded(true)}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-black hover:bg-white/10 transition"
                    >
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-300" />
                        </span>
                        <LuSmartphone size={13} className="text-emerald-300" />
                        <span>
                            KCB C2B · {pendingItems.length} Unverified ({fmtKES(totalKes)})
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setDismissed(true)}
                        className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-white/80"
                        title="Hide toast"
                    >
                        <LuX size={13} />
                    </button>
                </div>
            ) : (
                <div className="w-[410px] max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_20px_50px_rgba(4,17,48,0.3)] overflow-hidden">
                    {/* Aurora Diagonal Header (Exact Image-2 Match) */}
                    <div className="relative px-4 pt-3.5 pb-3 border-b border-slate-100">
                        <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
                            <svg className="absolute inset-0 w-full h-full" viewBox="0 0 600 90" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id="toastWaveBg" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="#16a34a" stopOpacity="0.95" />
                                        <stop offset="22%" stopColor="#047857" stopOpacity="0.95" />
                                        <stop offset="55%" stopColor="#071e4e" stopOpacity="0.92" />
                                        <stop offset="85%" stopColor="#10b981" stopOpacity="0.18" />
                                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <path
                                    d="M0,0 L600,0 L600,22 C460,30 350,12 240,22 C130,32 70,10 34,42 C18,56 8,75 0,90 Z"
                                    fill="url(#toastWaveBg)"
                                />
                            </svg>
                        </div>

                        <div className="relative z-10 flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md ring-2 ring-white shrink-0">
                                    <LuSmartphone size={16} />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                                            KCB Buni Till
                                        </span>
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                    </div>
                                    <p className="text-[11px] font-bold text-slate-600 font-mono">
                                        {filtered.length} · {fmtKES(totalKes)}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={handleVerifyAll}
                                    disabled={bulkVerifying || filtered.length === 0}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-black text-white shadow-md hover:scale-[1.02] transition disabled:opacity-50"
                                    style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                                >
                                    <LuCheckCheck size={12} />
                                    <span>{bulkVerifying ? '…' : `Verify All (${Math.min(20, filtered.length)})`}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSearchOpen((v) => !v)}
                                    className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-600 flex items-center justify-center shadow-sm"
                                    title="Search"
                                >
                                    <LuSearch size={13} />
                                </button>
                                <button
                                    type="button"
                                    onClick={checkPayments}
                                    className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-600 flex items-center justify-center shadow-sm"
                                    title="Refresh"
                                >
                                    <LuRefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setExpanded(false)}
                                    className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center shadow-sm"
                                    title="Minimize"
                                >
                                    <LuX size={13} />
                                </button>
                            </div>
                        </div>

                        {searchOpen && (
                            <div className="relative z-10 mt-2.5">
                                <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => {
                                        setSearch(e.target.value);
                                        setPage(1);
                                    }}
                                    placeholder="Search tenant, receipt, room..."
                                    className="w-full pl-8 pr-3 py-1.5 bg-[#f5f8fd] border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-emerald-500"
                                />
                            </div>
                        )}
                    </div>

                    {/* 10-Per-Page Card Stack */}
                    <div className="max-h-[420px] overflow-y-auto p-3 space-y-2 bg-[#f8fbff]">
                        {paginated.map((item, idx) => {
                            const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                            const dt = formatDateAndTime(item.payment_date);
                            const isVerifying = verifyingId === item.payment_id;
                            return (
                                <div
                                    key={item.payment_id}
                                    onClick={() =>
                                        router.push(
                                            `/dashboard/kcb-transactions?search=${encodeURIComponent(item.receipt)}`
                                        )
                                    }
                                    className="relative rounded-[16px] border border-emerald-200/80 hover:border-emerald-400 bg-white px-3 py-2.5 shadow-sm cursor-pointer overflow-hidden transition"
                                >
                                    <div
                                        className="absolute top-0 bottom-0 left-0 w-1.5"
                                        style={{
                                            background: 'linear-gradient(180deg, #10b981 0%, #06b6d4 55%, #2563eb 100%)',
                                        }}
                                    />

                                    <div className="pl-2 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="w-6 h-6 rounded-full bg-[#eef5fe] border border-blue-200 text-slate-800 text-[10px] font-black flex items-center justify-center shrink-0">
                                                    {rowNum}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-black text-slate-900 uppercase truncate">
                                                        {item.tenant_name}
                                                    </p>
                                                    {(item.unit_name || item.location_name) && (
                                                        <p className="text-[9.5px] font-semibold text-slate-500 truncate">
                                                            {[item.unit_name, item.location_name].filter(Boolean).join(' · ')}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="text-xs font-black font-mono text-slate-900">
                                                    {fmtKES(item.amount)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleVerify(item, e)}
                                                    disabled={isVerifying}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black text-white shadow-sm"
                                                    style={{
                                                        background: isVerifying
                                                            ? '#94a3b8'
                                                            : 'linear-gradient(95deg, #2563eb 0%, #06b6d4 100%)',
                                                    }}
                                                >
                                                    <LuZap size={10} />
                                                    <span>{isVerifying ? '…' : 'VERIFY'}</span>
                                                </button>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={(e) => handleCopy(item.receipt, e)}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[9.5px] font-black"
                                            >
                                                <span>{item.receipt}</span>
                                                <LuCopy size={9} />
                                            </button>

                                            <div className="flex items-center gap-1">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[9.5px] font-bold">
                                                    <LuCalendar size={9} />
                                                    {dt.date}
                                                </span>
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-purple-700 text-[9.5px] font-bold font-mono">
                                                    <LuClock size={9} />
                                                    {dt.time}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <AuroraPagination
                        page={safePage}
                        totalPages={totalPages}
                        totalItems={filtered.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setPage}
                        rightAction={
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/kcb-transactions')}
                                className="text-[11px] font-black text-blue-600 hover:text-blue-800"
                            >
                                Open Ledger →
                            </button>
                        }
                    />
                </div>
            )}
        </div>
    );
}
