'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
    getKcbBuniPayments,
    getMpesaTransactions,
    markPaymentVerified,
} from '@/lib/supabase';
import { playPaymentSuccessSound } from '@/lib/soundEffects';
import {
    LuArrowRight,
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
import { AuroraPagination } from './AuroraPagination';
import { fmtKES } from './UltraRentalCharts';

type FeedMode = 'kcb' | 'mpesa';

const STORAGE_KEY = 'arms_verified_kcb_payments';

function formatReceiptDate(iso: string): { date: string; time: string } {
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

function getLocalVerified(): Set<string> {
    if (typeof window === 'undefined') return new Set();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
        return new Set();
    }
}

function saveLocalVerified(val: string) {
    if (typeof window === 'undefined' || !val) return;
    try {
        const set = getLocalVerified();
        set.add(val);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch { /* ignore */ }
}

/**
 * Executive Aurora "M-Pesa & KCB Unlinked C2B" card grid styled after the Energy App M-Pesa Till widget:
 * diagonal emerald-navy wave header, search + refresh circles, Verify/Link All pill, and 10-per-page cards.
 */
export function C2BUnlinkedFeedCard({
    locationId,
    onActionComplete,
}: {
    locationId?: number | null;
    onActionComplete?: () => void;
}) {
    const [mode, setMode] = useState<FeedMode>('kcb');
    const [kcbList, setKcbList] = useState<any[]>([]);
    const [mpesaList, setMpesaList] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchOpen, setSearchOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [busyId, setBusyId] = useState<string | number | null>(null);
    const [bulkBusy, setBulkBusy] = useState(false);

    const PAGE_SIZE = 10;

    const loadFeeds = useCallback(async () => {
        setLoading(true);
        try {
            const [rawKcb, rawMpesa] = await Promise.all([
                getKcbBuniPayments(200),
                getMpesaTransactions(false).catch(() => []),
            ]);
            const localVer = getLocalVerified();

            const kcbPending = (rawKcb || []).filter((p: any) => {
                if (locationId && Number(p.location_id) !== Number(locationId)) return false;
                const idStr = String(p.payment_id);
                const rec = String(p.mpesa_receipt || p.reference_no || '');
                const verified =
                    p.is_verified ||
                    localVer.has(idStr) ||
                    (rec && localVer.has(rec)) ||
                    (p.notes && (p.notes.includes('[VerifiedBy:') || p.notes.includes('[Verified:true]')));
                return !verified;
            });

            setKcbList(kcbPending);
            setMpesaList(rawMpesa || []);
        } catch (err: any) {
            console.error('C2BUnlinkedFeedCard load error:', err?.message);
        } finally {
            setLoading(false);
        }
    }, [locationId]);

    useEffect(() => {
        loadFeeds();
    }, [loadFeeds]);

    const activeRaw = mode === 'kcb' ? kcbList : mpesaList;

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return activeRaw;
        return activeRaw.filter((item: any) => {
            if (mode === 'kcb') {
                const name = item.arms_tenants?.tenant_name || '';
                const rec = item.mpesa_receipt || item.reference_no || '';
                const room = item.arms_tenants?.arms_units?.unit_name || '';
                const loc = item.arms_locations?.location_name || item.arms_tenants?.arms_locations?.location_name || '';
                const phone = item.mpesa_phone || item.arms_tenants?.phone || '';
                return `${name} ${rec} ${room} ${loc} ${phone}`.toLowerCase().includes(q);
            }
            const sender = `${item.first_name || ''} ${item.last_name || ''}`;
            return `${sender} ${item.trans_id || ''} ${item.msisdn || ''}`.toLowerCase().includes(q);
        });
    }, [activeRaw, mode, search]);

    const totalAmount = useMemo(
        () =>
            filtered.reduce(
                (s: number, it: any) => s + Number(mode === 'kcb' ? it.amount : it.trans_amount || 0),
                0
            ),
        [filtered, mode]
    );

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const handleCopy = (txt: string) => {
        if (!txt || !navigator.clipboard) return;
        navigator.clipboard.writeText(txt);
        toast.success(`Copied ${txt}`, { duration: 1500 });
    };

    const handleVerifySingleKcb = async (p: any) => {
        setBusyId(p.payment_id);
        try {
            const rawUser = typeof window !== 'undefined' ? localStorage.getItem('arms_user') : null;
            const user = rawUser ? JSON.parse(rawUser) : null;
            const managerName = user?.name || user?.email || 'Manager';
            await markPaymentVerified(p.payment_id, managerName);
            saveLocalVerified(String(p.payment_id));
            if (p.mpesa_receipt) saveLocalVerified(String(p.mpesa_receipt));
            playPaymentSuccessSound();
            toast.success(`Verified ${p.arms_tenants?.tenant_name || 'Payment'} (${fmtKES(p.amount)})`);
            setKcbList((prev) => prev.filter((x) => x.payment_id !== p.payment_id));
            onActionComplete?.();
        } catch (err: any) {
            toast.error(`Verification failed: ${err.message}`);
        } finally {
            setBusyId(null);
        }
    };

    const handleLinkSingleMpesa = async (txn: any) => {
        setBusyId(txn.id);
        try {
            const res = await fetch('/api/mpesa/auto-match', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ transactionId: txn.id }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'Auto-match failed');
            if (json.matched > 0) {
                playPaymentSuccessSound();
                toast.success(`Linked M-Pesa ${txn.trans_id} (${fmtKES(txn.trans_amount)})`);
                await loadFeeds();
                onActionComplete?.();
            } else {
                toast('No matching active tenant phone found for this M-Pesa number', { icon: '⚠️' });
            }
        } catch (err: any) {
            toast.error(err.message || 'Link error');
        } finally {
            setBusyId(null);
        }
    };

    const handleBulkAction = async () => {
        if (filtered.length === 0) return;
        if (mode === 'kcb') {
            setBulkBusy(true);
            try {
                const rawUser = typeof window !== 'undefined' ? localStorage.getItem('arms_user') : null;
                const user = rawUser ? JSON.parse(rawUser) : null;
                const managerName = user?.name || user?.email || 'Manager';
                const batch = filtered.slice(0, 25);
                for (const item of batch) {
                    await markPaymentVerified(item.payment_id, managerName);
                    saveLocalVerified(String(item.payment_id));
                    if (item.mpesa_receipt) saveLocalVerified(String(item.mpesa_receipt));
                }
                playPaymentSuccessSound();
                toast.success(`Verified ${batch.length} KCB payments!`);
                await loadFeeds();
                onActionComplete?.();
            } catch (err: any) {
                toast.error(err.message || 'Bulk verify failed');
            } finally {
                setBulkBusy(false);
            }
        } else {
            setBulkBusy(true);
            try {
                const res = await fetch('/api/mpesa/auto-match', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({}),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || 'Auto-match error');
                toast.success(json.message || `Re-matched ${json.matched || 0} transactions`);
                await loadFeeds();
                onActionComplete?.();
            } catch (err: any) {
                toast.error(err.message || 'Auto-match error');
            } finally {
                setBulkBusy(false);
            }
        }
    };

    return (
        <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_10px_32px_rgba(15,40,95,0.08)] overflow-hidden">
            {/* Aurora Top Wave Banner Header (Exact Image-2 Aesthetic) */}
            <div className="relative px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100">
                <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
                    <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1200 110" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="c2bHeaderWave" x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="#16a34a" stopOpacity="0.9" />
                                <stop offset="16%" stopColor="#047857" stopOpacity="0.92" />
                                <stop offset="42%" stopColor="#071e4e" stopOpacity="0.92" />
                                <stop offset="68%" stopColor="#10b981" stopOpacity="0.2" />
                                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                            </linearGradient>
                        </defs>
                        <path
                            d="M0,0 L1200,0 L1200,26 C950,36 740,14 540,24 C290,36 160,8 65,42 C30,54 15,80 0,110 Z"
                            fill="url(#c2bHeaderWave)"
                        />
                    </svg>
                </div>

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-[0_4px_14px_rgba(16,185,129,0.4)] ring-2 ring-white shrink-0">
                            <LuSmartphone size={18} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate">
                                    M-Pesa &amp; KCB C2B Queue
                                </h2>
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            </div>
                            <p className="text-xs font-bold text-slate-600 font-mono">
                                {filtered.length} pending · {fmtKES(totalAmount)}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {/* Mode Switcher Pills */}
                        <div className="flex items-center p-1 bg-[#f1f6fd] border border-slate-200/80 rounded-full">
                            <button
                                type="button"
                                onClick={() => {
                                    setMode('kcb');
                                    setPage(1);
                                }}
                                className={`px-3 py-1 rounded-full text-[11px] font-black transition ${
                                    mode === 'kcb'
                                        ? 'bg-gradient-to-r from-blue-600 to-emerald-600 text-white shadow-sm'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                KCB Verify ({kcbList.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMode('mpesa');
                                    setPage(1);
                                }}
                                className={`px-3 py-1 rounded-full text-[11px] font-black transition ${
                                    mode === 'mpesa'
                                        ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                Unlinked C2B ({mpesaList.length})
                            </button>
                        </div>

                        {filtered.length > 0 && (
                            <button
                                type="button"
                                onClick={handleBulkAction}
                                disabled={bulkBusy}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(16,185,129,0.35)] hover:scale-[1.02] active:scale-95 transition disabled:opacity-50"
                                style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                            >
                                <LuCheckCheck size={14} />
                                <span>
                                    {bulkBusy
                                        ? 'Processing…'
                                        : mode === 'kcb'
                                          ? `Verify All (${Math.min(25, filtered.length)})`
                                          : `Link All (${filtered.length})`}
                                </span>
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => setSearchOpen((v) => !v)}
                            className={`w-9 h-9 rounded-full border flex items-center justify-center transition shadow-sm ${
                                searchOpen || search
                                    ? 'bg-blue-50 border-blue-300 text-blue-600'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                            title="Search C2B queue"
                        >
                            <LuSearch size={15} />
                        </button>

                        <button
                            type="button"
                            onClick={loadFeeds}
                            disabled={loading}
                            className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-600 flex items-center justify-center transition shadow-sm"
                            title="Refresh C2B queue"
                        >
                            <LuRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {searchOpen && (
                    <div className="relative z-10 mt-3">
                        <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Filter by tenant name, phone, receipt code (UL8...), or room..."
                            className="w-full pl-9 pr-9 py-2 bg-[#f5f8fd] border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-emerald-500"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    setPage(1);
                                }}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            >
                                <LuX size={14} />
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Transaction Rows Grid (10 Per Page, Exact Image-2 Pill & Accent Card Style) */}
            <div className="p-3.5 sm:p-4 bg-gradient-to-b from-[#f8fbff] to-white space-y-2.5">
                {loading ? (
                    <div className="space-y-2.5 animate-pulse">
                        {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="h-[78px] rounded-[18px] bg-slate-100" />
                        ))}
                    </div>
                ) : paginated.length === 0 ? (
                    <div className="py-10 text-center rounded-[18px] border border-dashed border-emerald-200 bg-emerald-50/30">
                        <p className="text-sm font-black text-emerald-800">
                            {mode === 'kcb'
                                ? '✅ All KCB Buni payments are verified!'
                                : '✅ All M-Pesa C2B transactions are linked!'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                            New incoming M-Pesa &amp; KCB STK payments appear here automatically.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {paginated.map((item: any, idx: number) => {
                            const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                            const isKcb = mode === 'kcb';
                            const idKey = isKcb ? item.payment_id : item.id;
                            const name = isKcb
                                ? item.arms_tenants?.tenant_name || 'Tenant Payment'
                                : `${item.first_name || ''} ${item.last_name || ''}`.trim() || item.msisdn || 'M-Pesa Sender';
                            const amount = isKcb ? item.amount || 0 : item.trans_amount || 0;
                            const code = isKcb
                                ? item.mpesa_receipt || item.reference_no || `KCB-${item.payment_id}`
                                : item.trans_id || `MP-${item.id}`;
                            const metaSub = isKcb
                                ? [
                                      item.arms_tenants?.arms_units?.unit_name,
                                      item.arms_locations?.location_name || item.arms_tenants?.arms_locations?.location_name,
                                  ]
                                      .filter(Boolean)
                                      .join(' · ') || item.mpesa_phone || 'KCB STK'
                                : item.msisdn || 'Safaricom C2B';
                            const dt = formatReceiptDate(isKcb ? item.payment_date || item.created_at : item.created_at);
                            const isBusy = busyId === idKey;

                            return (
                                <div
                                    key={idKey}
                                    className="relative rounded-[18px] border border-emerald-200/80 hover:border-emerald-400 bg-white px-3.5 py-3 shadow-[0_3px_14px_rgba(15,40,90,0.05)] hover:shadow-[0_8px_22px_rgba(16,185,129,0.12)] transition-all overflow-hidden group"
                                >
                                    {/* Subtle Image-2 Curved Left Aurora Accent */}
                                    <div
                                        className="absolute left-0 top-0 bottom-0 w-1.5"
                                        style={{ background: 'linear-gradient(180deg, #10b981 0%, #06b6d4 55%, #2563eb 100%)' }}
                                    />

                                    <div className="pl-2 space-y-2">
                                        {/* Top Row: # + Name + KES + Electric Blue Pill Action */}
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <span className="w-7 h-7 rounded-full bg-[#eef5fe] border border-blue-200/70 text-slate-800 text-[11px] font-black flex items-center justify-center shrink-0">
                                                    {rowNum}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="text-xs sm:text-[13px] font-black text-slate-900 uppercase truncate leading-tight">
                                                        {name}
                                                    </p>
                                                    <p className="text-[10px] text-slate-500 font-semibold truncate">
                                                        {metaSub}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2.5 shrink-0">
                                                <span className="text-xs sm:text-sm font-black text-slate-900 font-mono whitespace-nowrap">
                                                    {fmtKES(amount)}
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        isKcb ? handleVerifySingleKcb(item) : handleLinkSingleMpesa(item)
                                                    }
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-black text-white shadow-[0_4px_12px_rgba(37,99,235,0.35)] hover:scale-[1.03] active:scale-95 transition disabled:opacity-50"
                                                    style={{ background: 'linear-gradient(95deg, #2563eb 0%, #06b6d4 100%)' }}
                                                >
                                                    <LuZap size={12} />
                                                    <span>{isBusy ? '…' : isKcb ? 'VERIFY' : 'LINK'}</span>
                                                </button>
                                            </div>
                                        </div>

                                        {/* Bottom Strip: Receipt Pill + Date Pill + Time Pill */}
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => handleCopy(code)}
                                                title="Copy transaction code"
                                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-mono text-[10.5px] font-black transition"
                                            >
                                                <span>{code}</span>
                                                <LuCopy size={10} />
                                            </button>

                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
                                                    <LuCalendar size={10} />
                                                    <span>{dt.date}</span>
                                                </span>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 text-[10px] font-bold font-mono">
                                                    <LuClock size={10} />
                                                    <span>{dt.time}</span>
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <AuroraPagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filtered.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                rightAction={
                    <Link
                        href={mode === 'kcb' ? '/dashboard/kcb-transactions' : '/dashboard/mpesa-transactions'}
                        className="inline-flex items-center gap-1 text-xs font-black text-blue-600 hover:text-blue-800"
                    >
                        <span>{mode === 'kcb' ? 'Open KCB Ledger' : 'Open M-Pesa C2B'}</span>
                        <LuArrowRight size={12} />
                    </Link>
                }
            />
        </div>
    );
}
