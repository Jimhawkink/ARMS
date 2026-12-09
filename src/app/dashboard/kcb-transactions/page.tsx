'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    getKcbBuniPayments,
    getKcbStkRequests,
    getLocations,
    getUnits,
    getTenants,
    getActivePenaltiesMap,
    getSettings,
    markPaymentVerified,
    supabase,
} from '@/lib/supabase';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import RentReceipt from '@/components/RentReceipt';
import PaymentModal from '@/components/PaymentModal';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraKcbDataGrid,
    type KcbGatewayTab,
    type KcbSortKey,
} from '@/components/kcb/UltraKcbDataGrid';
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
import { Bar, Doughnut } from 'react-chartjs-2';
import { FiPrinter, FiSmartphone } from 'react-icons/fi';
import {
    LuBuilding2,
    LuCalendar,
    LuCheck,
    LuCreditCard,
    LuDollarSign,
    LuFileSpreadsheet,
    LuFileText,
    LuFilter,
    LuHouse,
    LuRefreshCw,
    LuSearch,
    LuShield,
    LuSmartphone,
    LuSparkles,
    LuTrendingUp,
    LuTriangleAlert,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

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
        .replace(/\[VerifiedBy:[^\]]+\]/g, '')
        .replace(/\[VerifiedAt:[^\]]+\]/g, '')
        .replace(/\[Verified:true\]/g, '')
        .trim();

function toLocalYmd(input: string | Date): string {
    if (!input) return '';
    const d = input instanceof Date ? input : new Date(input);
    if (isNaN(d.getTime())) return typeof input === 'string' ? input.slice(0, 10) : '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateTime(iso: string) {
    if (!iso) return { date: '—', time: '—', full: '—' };
    try {
        const d = new Date(iso);
        const date = d.toLocaleDateString('en-KE', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });
        const time = d.toLocaleTimeString('en-KE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
        });
        return { date, time, full: `${date} at ${time}` };
    } catch {
        return { date: iso, time: '', full: iso };
    }
}

function timeAgo(iso: string) {
    if (!iso) return '';
    try {
        const diff = Date.now() - new Date(iso).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'just now';
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        const days = Math.floor(hrs / 24);
        return `${days}d ago`;
    } catch {
        return '';
    }
}

function KcbBuniTransactionsContent() {
    const searchParams = useSearchParams();
    const initialSearch = searchParams?.get('search') || '';

    const [payments, setPayments] = useState<any[]>([]);
    const [stkRequests, setStkRequests] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [units, setUnits] = useState<any[]>([]);
    const [tenants, setTenants] = useState<any[]>([]);
    const [penaltyBalances, setPenaltyBalances] = useState<
        Record<number, { total: number; count: number; total_debt?: number }>
    >({});
    const [advanceBillsMap, setAdvanceBillsMap] = useState<
        Record<number, { amount_paid: number; month: string; status: string }>
    >({});
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});

    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [verifyingId, setVerifyingId] = useState<number | null>(null);
    const [bulkVerifying, setBulkVerifying] = useState(false);
    const [checkingStkId, setCheckingStkId] = useState<string | null>(null);
    const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<any | null>(null);
    const [showStkModal, setShowStkModal] = useState(false);

    // Gateway Tabs & Density
    const [activeTab, setActiveTab] = useState<KcbGatewayTab>('settled');
    const [compact, setCompact] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

    // Filters
    const [search, setSearch] = useState(initialSearch);
    const [locationFilter, setLocationFilter] = useState<string>('all');
    const [unitFilter, setUnitFilter] = useState<string>('all');
    const [verificationFilter, setVerificationFilter] = useState<'all' | 'verified' | 'pending' | 'failed'>('all');
    const [quickDateKey, setQuickDateKey] = useState<'all' | 'today' | 'yesterday' | 'this_week' | 'this_month'>('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [sortBy, setSortBy] = useState<KcbSortKey>('date_desc');

    // Pagination (Executive default: 10 rows per page)
    const [page, setPage] = useState(1);
    const [stkPage, setStkPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    useGlobalSearchSync((q) => { setSearch(q); setPage(1); setStkPage(1); });

    const loadData = useCallback(async (silent = false) => {
        if (silent) setSyncing(true);
        else setLoading(true);
        topProgress.start();

        try {
            const [pList, stkList, locList, unitList, tenList, penMap, settingsRows] = await Promise.all([
                getKcbBuniPayments(1000),
                getKcbStkRequests(250),
                getLocations(),
                getUnits(),
                getTenants(),
                getActivePenaltiesMap(true).catch(() => ({})),
                getSettings().catch(() => []),
            ]);

            let localVerified = new Set<string>();
            try {
                const raw = localStorage.getItem('arms_verified_kcb_payments');
                if (raw) localVerified = new Set(JSON.parse(raw));
            } catch {
                /* ignore */
            }

            const enriched = (pList || []).map((p: any) => {
                const idStr = String(p.payment_id);
                const recStr = String(p.mpesa_receipt || p.reference_no || '');
                const isVerified =
                    p.is_verified ||
                    localVerified.has(idStr) ||
                    (recStr && localVerified.has(recStr)) ||
                    Boolean(p.notes && (p.notes.includes('[VerifiedBy:') || p.notes.includes('[Verified:true]')));

                let verifiedBy = '';
                let verifiedAt = '';
                if (p.notes) {
                    const mBy = p.notes.match(/\[VerifiedBy:([^\]]+)\]/);
                    if (mBy) verifiedBy = mBy[1];
                    const mAt = p.notes.match(/\[VerifiedAt:([^\]]+)\]/);
                    if (mAt) verifiedAt = mAt[1];
                }

                return {
                    ...p,
                    is_verified: isVerified,
                    verified_by: verifiedBy,
                    verified_at: verifiedAt,
                };
            });

            setPayments(enriched);
            setStkRequests(stkList || []);
            setLocations(locList || []);
            setUnits(unitList || []);
            setTenants((tenList || []).filter((t: any) => t.status === 'Active'));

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

            // Track strictly future advance bills (> current local billing month)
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
                /* non-fatal */
            }
        } catch (err: any) {
            toast.error(`Failed to load KCB Buni transactions: ${err.message}`);
        } finally {
            topProgress.done();
            setLoading(false);
            setSyncing(false);
        }
    }, []);

    // Initial load + sync with header estate switcher
    useEffect(() => {
        const savedLoc = localStorage.getItem('arms_location');
        if (savedLoc && savedLoc !== 'all') {
            setLocationFilter(savedLoc);
        }
        loadData();

        const handleLocChange = (e: any) => {
            const nextLoc = e.detail ? String(e.detail) : 'all';
            setLocationFilter(nextLoc);
            setUnitFilter('all');
            setPage(1);
            setStkPage(1);
        };
        window.addEventListener('arms-location-change', handleLocChange);
        return () => window.removeEventListener('arms-location-change', handleLocChange);
    }, [loadData]);

    // Real-time Supabase stream for KCB inflows & STK updates
    useEffect(() => {
        const channel = supabase
            .channel('kcb-gateway-realtime')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'arms_payments' },
                (payload: any) => {
                    const row = payload.new;
                    if (
                        row?.payment_method === 'KCB Buni' ||
                        String(row?.payment_method || '').toLowerCase().includes('kcb')
                    ) {
                        toast.success(`Live KCB Payment Received: ${fmt(Number(row.amount) || 0)}`, {
                            icon: '💳',
                        });
                        loadData(true);
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'arms_kcb_stk_requests' },
                () => {
                    loadData(true);
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [loadData]);

    const setQuickDate = (type: 'all' | 'today' | 'yesterday' | 'this_week' | 'this_month') => {
        const now = new Date();
        setQuickDateKey(type);
        if (type === 'all') {
            setDateFrom('');
            setDateTo('');
        } else if (type === 'today') {
            const t = toLocalYmd(now);
            setDateFrom(t);
            setDateTo(t);
        } else if (type === 'yesterday') {
            const y = new Date(now);
            y.setDate(y.getDate() - 1);
            const yStr = toLocalYmd(y);
            setDateFrom(yStr);
            setDateTo(yStr);
        } else if (type === 'this_week') {
            const d = new Date(now);
            const day = d.getDay();
            const diff = d.getDate() - day + (day === 0 ? -6 : 1);
            const monday = new Date(d.setDate(diff));
            setDateFrom(toLocalYmd(monday));
            setDateTo(toLocalYmd(now));
        } else if (type === 'this_month') {
            const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            setDateFrom(toLocalYmd(startMonth));
            setDateTo(toLocalYmd(now));
        }
        setPage(1);
        setStkPage(1);
    };

    const clearAllFilters = () => {
        setSearch('');
        setLocationFilter('all');
        setUnitFilter('all');
        setVerificationFilter('all');
        setQuickDateKey('all');
        setDateFrom('');
        setDateTo('');
        setMinAmount('');
        setMaxAmount('');
        setSortBy('date_desc');
        setSelectedIds(new Set());
        setPage(1);
        setStkPage(1);
    };

    // Verify helper shared between single & batch verification
    const verifyPaymentList = async (items: any[]) => {
        const unverified = items.filter((i) => !i.is_verified);
        if (unverified.length === 0) {
            toast.success('Selected transactions are already verified!');
            return;
        }
        const userStr = typeof window !== 'undefined' ? localStorage.getItem('arms_user') : null;
        const user = userStr ? JSON.parse(userStr) : null;
        const managerName = user?.name || user?.email || 'Manager';

        await Promise.all(unverified.map((item) => markPaymentVerified(item.payment_id, managerName)));

        try {
            const raw = localStorage.getItem('arms_verified_kcb_payments');
            const set = raw ? new Set(JSON.parse(raw)) : new Set();
            unverified.forEach((item) => set.add(String(item.payment_id)));
            localStorage.setItem('arms_verified_kcb_payments', JSON.stringify(Array.from(set)));
        } catch {
            /* ignore */
        }

        const verifiedSet = new Set(unverified.map((i) => i.payment_id));
        const nowIso = new Date().toISOString();
        setPayments((prev) =>
            prev.map((p) =>
                verifiedSet.has(p.payment_id)
                    ? { ...p, is_verified: true, verified_by: managerName, verified_at: nowIso }
                    : p
            )
        );
    };

    const handleVerifySingle = async (paymentId: number, tenantName: string, amount: number) => {
        setVerifyingId(paymentId);
        try {
            const target = payments.find((p) => p.payment_id === paymentId);
            if (target) await verifyPaymentList([target]);
            toast.success(`Verified: ${tenantName} (${fmt(amount)})`, { icon: '✅' });
        } catch (err: any) {
            toast.error(`Verification error: ${err.message}`);
        } finally {
            setVerifyingId(null);
        }
    };

    const handleVerifyBatch = async (items: any[], label: string) => {
        const pendingItems = items.filter((i) => !i.is_verified);
        if (!pendingItems.length) return;
        if (!window.confirm(`Verify ${pendingItems.length} pending KCB Buni ${label}?`)) return;
        setBulkVerifying(true);
        try {
            await verifyPaymentList(pendingItems);
            setSelectedIds(new Set());
            toast.success(`Successfully verified ${pendingItems.length} KCB payments!`);
        } catch (err: any) {
            toast.error(`Bulk verification failed: ${err.message}`);
        } finally {
            setBulkVerifying(false);
        }
    };

    const handleCheckStkStatus = async (stk: any) => {
        const checkoutId = stk.checkout_request_id;
        if (!checkoutId) return;
        setCheckingStkId(checkoutId);
        try {
            const res = await fetch(
                `/api/kcb/status?checkoutRequestId=${encodeURIComponent(checkoutId)}&source=web`,
                { cache: 'no-store' }
            );
            const data = await res.json();
            if (data.status === 'Completed') {
                toast.success(`Confirmed Completed! Receipt: ${data.receipt || 'Synced'}`);
                await loadData(true);
            } else if (data.status === 'Failed') {
                toast.error(`STK Status: Failed (${data.resultDesc || data.resultCode || 'Cancelled'})`);
                await loadData(true);
            } else {
                toast('Still Pending M-Pesa PIN confirmation on phone', { icon: '⏳' });
            }
        } catch (err: any) {
            toast.error(`Sync failed: ${err.message}`);
        } finally {
            setCheckingStkId(null);
        }
    };

    const copyText = (txt: string) => {
        if (!txt) return;
        navigator.clipboard?.writeText(txt);
        toast.success(`Copied: ${txt}`);
    };

    // Dropdown Options (AuroraSelect)
    const locationOptions = useMemo<AuroraSelectOption[]>(() => {
        return [
            { value: 'all', label: 'All Properties & Estates', badge: `${locations.length} Total`, badgeTone: 'blue' },
            ...locations.map((loc: any) => ({
                value: String(loc.location_id),
                label: loc.location_name,
                subtitle: loc.address || undefined,
            })),
        ];
    }, [locations]);

    const unitOptions = useMemo<AuroraSelectOption[]>(() => {
        const scopedUnits =
            locationFilter !== 'all'
                ? units.filter((u: any) => String(u.location_id) === locationFilter)
                : units;
        return [
            { value: 'all', label: 'All Rooms / Units', badge: `${scopedUnits.length}`, badgeTone: 'purple' },
            ...scopedUnits.map((u: any) => ({
                value: u.unit_name || String(u.unit_id),
                label: u.unit_name || `Room ${u.unit_id}`,
                subtitle: u.arms_locations?.location_name || undefined,
            })),
        ];
    }, [units, locationFilter]);

    const statusOptions = useMemo<AuroraSelectOption[]>(() => {
        if (activeTab === 'telemetry') {
            return [
                { value: 'all', label: 'All STK Requests' },
                { value: 'verified', label: 'Completed Prompts', badge: 'Success', badgeTone: 'emerald' },
                { value: 'pending', label: 'Pending Prompts', badge: 'Live', badgeTone: 'blue' },
                { value: 'failed', label: 'Failed / Cancelled', badge: 'Error', badgeTone: 'rose' },
            ];
        }
        return [
            { value: 'all', label: 'All KCB Settlements' },
            { value: 'pending', label: 'Pending Verification', badge: 'Action', badgeTone: 'amber' },
            { value: 'verified', label: 'Verified & Audited', badge: 'Cleared', badgeTone: 'emerald' },
        ];
    }, [activeTab]);

    const sortOptions: AuroraSelectOption[] = [
        { value: 'date_desc', label: 'Newest Date First' },
        { value: 'date_asc', label: 'Oldest Date First' },
        { value: 'amount_desc', label: 'Highest Amount First' },
        { value: 'amount_asc', label: 'Lowest Amount First' },
    ];

    // Filtered Settled KCB Payments
    const filteredPayments = useMemo(() => {
        let list = [...payments];

        if (search.trim()) {
            const q = search.toLowerCase().trim();
            list = list.filter((p) => {
                const tenantName = (p.arms_tenants?.tenant_name || '').toLowerCase();
                const phone = (p.mpesa_phone || p.arms_tenants?.phone || '').toLowerCase();
                const receipt = (p.mpesa_receipt || '').toLowerCase();
                const refNo = (p.reference_no || '').toLowerCase();
                const unit = (p.arms_tenants?.arms_units?.unit_name || '').toLowerCase();
                const loc = (
                    p.arms_locations?.location_name ||
                    p.arms_tenants?.arms_locations?.location_name ||
                    ''
                ).toLowerCase();
                const notes = (p.notes || '').toLowerCase();
                return (
                    tenantName.includes(q) ||
                    phone.includes(q) ||
                    receipt.includes(q) ||
                    refNo.includes(q) ||
                    unit.includes(q) ||
                    loc.includes(q) ||
                    notes.includes(q)
                );
            });
        }

        if (locationFilter !== 'all') {
            const locId = Number(locationFilter);
            list = list.filter((p) => p.location_id === locId || p.arms_tenants?.location_id === locId);
        }

        if (unitFilter !== 'all') {
            list = list.filter((p) => {
                const uName = p.arms_tenants?.arms_units?.unit_name;
                return uName === unitFilter || String(p.arms_tenants?.unit_id) === unitFilter;
            });
        }

        if (verificationFilter === 'verified') list = list.filter((p) => p.is_verified);
        else if (verificationFilter === 'pending') list = list.filter((p) => !p.is_verified);

        if (dateFrom) list = list.filter((p) => toLocalYmd(p.payment_date) >= dateFrom);
        if (dateTo) list = list.filter((p) => toLocalYmd(p.payment_date) <= dateTo);

        if (minAmount && !isNaN(parseFloat(minAmount))) {
            const min = parseFloat(minAmount);
            list = list.filter((p) => (p.amount || 0) >= min);
        }
        if (maxAmount && !isNaN(parseFloat(maxAmount))) {
            const max = parseFloat(maxAmount);
            list = list.filter((p) => (p.amount || 0) <= max);
        }

        list.sort((a, b) => {
            if (sortBy === 'date_desc')
                return new Date(b.payment_date || 0).getTime() - new Date(a.payment_date || 0).getTime();
            if (sortBy === 'date_asc')
                return new Date(a.payment_date || 0).getTime() - new Date(b.payment_date || 0).getTime();
            if (sortBy === 'amount_desc') return (b.amount || 0) - (a.amount || 0);
            return (a.amount || 0) - (b.amount || 0);
        });

        return list;
    }, [
        payments,
        search,
        locationFilter,
        unitFilter,
        verificationFilter,
        dateFrom,
        dateTo,
        minAmount,
        maxAmount,
        sortBy,
    ]);

    // Filtered Live STK Telemetry Requests
    const filteredStkRequests = useMemo(() => {
        let list = [...stkRequests];

        if (search.trim()) {
            const q = search.toLowerCase().trim();
            list = list.filter((s) => {
                const tenantName = (s.arms_tenants?.tenant_name || '').toLowerCase();
                const phone = (s.phone || s.arms_tenants?.phone || '').toLowerCase();
                const chk = (s.checkout_request_id || '').toLowerCase();
                const rec = (s.mpesa_receipt || '').toLowerCase();
                const unit = (s.arms_tenants?.arms_units?.unit_name || '').toLowerCase();
                const desc = (s.result_desc || '').toLowerCase();
                return (
                    tenantName.includes(q) ||
                    phone.includes(q) ||
                    chk.includes(q) ||
                    rec.includes(q) ||
                    unit.includes(q) ||
                    desc.includes(q)
                );
            });
        }

        if (locationFilter !== 'all') {
            const locId = Number(locationFilter);
            list = list.filter(
                (s) => s.location_id === locId || s.arms_tenants?.location_id === locId
            );
        }

        if (unitFilter !== 'all') {
            list = list.filter((s) => {
                const uName = s.arms_tenants?.arms_units?.unit_name;
                return uName === unitFilter || String(s.arms_tenants?.unit_id) === unitFilter;
            });
        }

        if (verificationFilter !== 'all') {
            list = list.filter((s) => {
                const st = String(s.status || 'Pending').toLowerCase();
                if (verificationFilter === 'verified') return st === 'completed' || st === 'success';
                if (verificationFilter === 'failed') return st === 'failed' || st === 'cancelled';
                return st === 'pending';
            });
        }

        if (dateFrom) list = list.filter((s) => toLocalYmd(s.created_at) >= dateFrom);
        if (dateTo) list = list.filter((s) => toLocalYmd(s.created_at) <= dateTo);

        list.sort((a, b) => {
            if (sortBy === 'date_asc')
                return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
            if (sortBy === 'amount_desc')
                return (b.amount_paid || b.amount || 0) - (a.amount_paid || a.amount || 0);
            if (sortBy === 'amount_asc')
                return (a.amount_paid || a.amount || 0) - (b.amount_paid || b.amount || 0);
            return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        });

        return list;
    }, [stkRequests, search, locationFilter, unitFilter, verificationFilter, dateFrom, dateTo, sortBy]);

    // KPI Metrics & Telemetry Aggregates
    const metrics = useMemo(() => {
        const todayStr = toLocalYmd(new Date());
        const totalInflow = filteredPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const totalCount = filteredPayments.length;

        const todayTxns = filteredPayments.filter((p) => toLocalYmd(p.payment_date) === todayStr);
        const todayInflow = todayTxns.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const todayCount = todayTxns.length;

        const pendingList = filteredPayments.filter((p) => !p.is_verified);
        const pendingCount = pendingList.length;
        const pendingAmount = pendingList.reduce((s, p) => s + (Number(p.amount) || 0), 0);

        const verifiedList = filteredPayments.filter((p) => p.is_verified);
        const verifiedCount = verifiedList.length;
        const verifiedAmount = verifiedList.reduce((s, p) => s + (Number(p.amount) || 0), 0);

        const arrearsPaid = filteredPayments.reduce((s, p) => s + (Number(p.arrears_paid) || 0), 0);
        const currentRent = filteredPayments.reduce((s, p) => s + (Number(p.current_rent_paid) || 0), 0);

        const stkCompleted = stkRequests.filter((s) => {
            const st = String(s.status || '').toLowerCase();
            return st === 'completed' || st === 'success';
        }).length;
        const stkPending = stkRequests.filter(
            (s) => String(s.status || 'pending').toLowerCase() === 'pending'
        ).length;
        const stkFailed = stkRequests.filter((s) => {
            const st = String(s.status || '').toLowerCase();
            return st === 'failed' || st === 'cancelled';
        }).length;
        const stkSuccessRate =
            stkRequests.length > 0 ? Math.round((stkCompleted / stkRequests.length) * 100) : 100;

        return {
            totalInflow,
            totalCount,
            todayInflow,
            todayCount,
            pendingCount,
            pendingAmount,
            verifiedCount,
            verifiedAmount,
            arrearsPaid,
            currentRent,
            pendingList,
            stkCompleted,
            stkPending,
            stkFailed,
            stkSuccessRate,
        };
    }, [filteredPayments, stkRequests]);

    // 14-day inflow series & chart data (EAT local calendar)
    const dailyChart = useMemo(() => {
        const buckets: Record<string, { label: string; total: number }> = {};
        const now = new Date();
        for (let i = 13; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(d.getDate() - i);
            const key = toLocalYmd(d);
            buckets[key] = {
                label: d.toLocaleDateString('en-KE', { day: '2-digit', month: 'short' }),
                total: 0,
            };
        }
        filteredPayments.forEach((p) => {
            const key = toLocalYmd(p.payment_date);
            if (buckets[key]) buckets[key].total += Number(p.amount) || 0;
        });
        const entries = Object.values(buckets);
        const total14 = entries.reduce((s, e) => s + e.total, 0);
        const peak = entries.reduce((best, cur) => (cur.total > best.total ? cur : best), {
            label: '—',
            total: 0,
        });
        return {
            labels: entries.map((e) => e.label),
            values: entries.map((e) => e.total),
            total14,
            peak,
        };
    }, [filteredPayments]);

    const barChartData = {
        labels: dailyChart.labels,
        datasets: [
            {
                label: 'KCB Buni Inflow (KES)',
                data: dailyChart.values,
                backgroundColor: (ctx: any) => {
                    const chart = ctx.chart;
                    const { ctx: c, chartArea } = chart;
                    if (!chartArea) return '#059669';
                    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                    g.addColorStop(0, '#059669');
                    g.addColorStop(0.55, '#0d9488');
                    g.addColorStop(1, '#2563eb');
                    return g;
                },
                borderRadius: 8,
                barPercentage: 0.65,
            },
        ],
    };

    const barChartOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` Inflow: ${fmt(c.parsed.y || 0)}` },
            },
        },
        scales: {
            y: {
                beginAtZero: true,
                grid: { color: 'rgba(226, 232, 240, 0.7)' },
                ticks: {
                    callback: (v: any) => `${(Number(v) / 1000).toFixed(0)}K`,
                    font: { size: 10, family: 'Inter, sans-serif', weight: '600' },
                    color: '#64748b',
                },
                border: { display: false },
            },
            x: {
                grid: { display: false },
                ticks: { font: { size: 10, family: 'Inter, sans-serif', weight: '600' }, color: '#475569' },
                border: { display: false },
            },
        },
    };

    const donutData = {
        labels: ['Verified Audited Inflow', 'Pending Manager Verification'],
        datasets: [
            {
                data: [
                    metrics.verifiedAmount > 0 ? metrics.verifiedAmount : metrics.pendingAmount > 0 ? 0 : 1,
                    metrics.pendingAmount,
                ],
                backgroundColor: ['#059669', '#f59e0b'],
                borderWidth: 3,
                borderColor: '#ffffff',
                hoverOffset: 6,
            },
        ],
    };

    const donutOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
            legend: {
                position: 'bottom' as const,
                labels: {
                    boxWidth: 10,
                    usePointStyle: true,
                    font: { size: 11, family: 'Inter, sans-serif', weight: '700' },
                },
            },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: {
                    label: (c: any) => ` ${c.label}: ${fmt(c.parsed || 0)}`,
                },
            },
        },
    };

    // Pagination slices
    const paginatedPayments = useMemo(
        () => filteredPayments.slice((page - 1) * pageSize, page * pageSize),
        [filteredPayments, page, pageSize]
    );

    const paginatedStkRequests = useMemo(
        () => filteredStkRequests.slice((stkPage - 1) * pageSize, stkPage * pageSize),
        [filteredStkRequests, stkPage, pageSize]
    );

    // Selection helpers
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
            paginatedPayments.forEach((p) => {
                if (allSelected) next.delete(p.payment_id);
                else next.add(p.payment_id);
            });
            return next;
        });
    };

    // Org-Branded Excel & PDF Exports
    const mapToExportRows = useCallback(
        (list: any[]): PaymentExportRow[] => {
            const nowL = new Date();
            const currentMo = `${nowL.getFullYear()}-${String(nowL.getMonth() + 1).padStart(2, '0')}`;
            return list.map((p, idx) => {
                const monthMatch = p.notes?.match(/\[Month:\s*(\d{4}-\d{2})\]/);
                const payTime = new Date(p.payment_date).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                });
                const billingMonth = p.arms_billing?.billing_month;
                const payMonth =
                    billingMonth || (monthMatch ? monthMatch[1] : null) || p.payment_date?.slice(0, 7);
                const periodLabel = payMonth
                    ? new Date(`${payMonth}-02`).toLocaleDateString('en-US', {
                          month: 'short',
                          year: 'numeric',
                      })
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
                    phone: p.mpesa_phone || p.arms_tenants?.phone || '—',
                    locationName:
                        p.arms_locations?.location_name ||
                        p.arms_tenants?.arms_locations?.location_name ||
                        '—',
                    unitName: p.arms_tenants?.arms_units?.unit_name || '—',
                    periodLabel,
                    amount: Number(p.amount) || 0,
                    arrearsPaid: Number(p.arrears_paid) || 0,
                    currentRentPaid: Number(p.current_rent_paid) || 0,
                    prepaymentLabel,
                    remainingDebt: remDebt,
                    penaltyAmount: pen,
                    finalDebt: remDebt + pen,
                    methodLabel: p.is_verified ? 'KCB STK · Verified' : 'KCB STK · Pending',
                    receiptCode: p.mpesa_receipt || p.reference_no || `KCB-${p.payment_id}`,
                    recordedBy: p.verified_by
                        ? `Verified: ${p.verified_by}`
                        : p.recorded_by || 'KCB Buni Auto',
                };
            });
        },
        [penaltyBalances, advanceBillsMap]
    );

    const handleExportExcel = async (subset?: any[]) => {
        const list = subset || filteredPayments;
        if (list.length === 0) {
            toast.error('No KCB transactions to export');
            return;
        }
        setExporting(true);
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            const rows = mapToExportRows(list);
            await exportPaymentsToExcel(
                rows,
                subset
                    ? `Selected KCB Buni Audit Schedule (${rows.length})`
                    : 'KCB Buni Gateway & STK Reconciliation Ledger',
                user.name || 'ARMS Admin',
                orgProfile
            );
            toast.success(`Exported ${rows.length} KCB rows to Executive Excel!`);
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed');
        } finally {
            setExporting(false);
        }
    };

    const handleExportPDF = (subset?: any[]) => {
        const list = subset || filteredPayments;
        if (list.length === 0) {
            toast.error('No KCB transactions to export');
            return;
        }
        const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
        const rows = mapToExportRows(list);
        exportPaymentsToPDF(
            rows,
            subset
                ? `Selected KCB Buni Audit Schedule (${rows.length})`
                : 'KCB Buni Gateway & STK Reconciliation Ledger',
            user.name || 'ARMS Admin',
            orgProfile
        );
    };

    const hasActiveFilters = Boolean(
        search ||
            locationFilter !== 'all' ||
            unitFilter !== 'all' ||
            verificationFilter !== 'all' ||
            dateFrom ||
            dateTo ||
            minAmount ||
            maxAmount
    );

    const selectedItems = useMemo(
        () => payments.filter((p) => selectedIds.has(p.payment_id)),
        [payments, selectedIds]
    );

    if (loading) {
        return (
            <div className="min-h-[480px] flex flex-col items-center justify-center gap-4">
                <div className="relative">
                    <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl animate-pulse"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #059669 100%)' }}
                    >
                        <LuCreditCard size={28} />
                    </div>
                    <div className="absolute -inset-2.5 rounded-full border-2 border-emerald-300 animate-ping opacity-35" />
                </div>
                <div className="text-center">
                    <p className="text-base font-black text-slate-800 tracking-tight">
                        Synchronizing KCB Buni Gateway Telemetry
                    </p>
                    <p className="text-xs text-slate-400 mt-1 font-medium">
                        Streaming settled M-Pesa receipts, manager audits, and live STK callbacks…
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-5 pb-16 font-sans text-slate-800">
            {/* ══════════════════════════════════════════════════════════════════
                1. EXECUTIVE PEARL-AURORA KCB GATEWAY HEADER
            ══════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #047857 55%, #0ea5e9 100%)' }}
                    >
                        <LuCreditCard size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
                                KCB Buni Gateway &amp; STK Inflow Ledger
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                LIVE REALTIME STREAM
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            <b className="text-slate-800">{payments.length}</b> settled receipts · Inflow{' '}
                            <b className="text-emerald-700">{fmt(metrics.totalInflow)}</b> · Today{' '}
                            <b className="text-blue-700">{fmt(metrics.todayInflow)}</b> ({metrics.todayCount})
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(true)}
                        disabled={syncing}
                        title="Synchronize KCB gateway records"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs disabled:opacity-60"
                    >
                        <LuRefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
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
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                    >
                        <FiPrinter size={13} />
                        <span>Print</span>
                    </button>

                    {metrics.pendingCount > 0 && (
                        <button
                            type="button"
                            onClick={() => handleVerifyBatch(metrics.pendingList, 'payments in view')}
                            disabled={bulkVerifying}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-slate-950 shadow-[0_6px_16px_rgba(245,158,11,0.32)] hover:scale-[1.02] transition disabled:opacity-60"
                            style={{ background: 'linear-gradient(95deg, #fbbf24 0%, #f59e0b 100%)' }}
                        >
                            <LuCheck size={14} />
                            <span>
                                {bulkVerifying ? 'Verifying…' : `Verify All (${metrics.pendingCount})`}
                            </span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setShowStkModal(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(13,148,136,0.35)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #0f766e 55%, #0284c7 100%)' }}
                    >
                        <FiSmartphone size={14} />
                        <span>Send KCB STK Push</span>
                    </button>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                2. 5 SYMMETRICAL 3D-ORB PEARL HERO KPI CARDS
            ══════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuWallet size={20} />}
                    value={fmt(metrics.totalInflow)}
                    label="Total KCB Inflow"
                    sublabel={`${metrics.totalCount} settled receipts`}
                    badge="KCB Buni"
                    trendSeries={dailyChart.values}
                    onClick={() => {
                        setActiveTab('settled');
                        setVerificationFilter('all');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuZap size={20} />}
                    value={fmt(metrics.todayInflow)}
                    label="Today's Inflow"
                    sublabel={`${metrics.todayCount} cleared today (EAT)`}
                    badge={metrics.todayCount > 0 ? 'Live Today' : 'Quiet'}
                    pulse={metrics.todayCount > 0}
                    trendSeries={dailyChart.values}
                    onClick={() => {
                        setActiveTab('settled');
                        setQuickDate(quickDateKey === 'today' ? 'all' : 'today');
                    }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuTriangleAlert size={20} />}
                    value={String(metrics.pendingCount)}
                    label="Pending Verify"
                    sublabel={`${fmt(metrics.pendingAmount)} awaiting approval`}
                    badge={metrics.pendingCount > 0 ? 'Action' : 'Clean'}
                    pulse={metrics.pendingCount > 0}
                    onClick={() => {
                        setActiveTab('settled');
                        setVerificationFilter(verificationFilter === 'pending' ? 'all' : 'pending');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuShield size={20} />}
                    value={fmt(metrics.verifiedAmount)}
                    label="Verified & Audited"
                    sublabel={`${metrics.verifiedCount} signed by manager`}
                    badge="Reconciled"
                    onClick={() => {
                        setActiveTab('settled');
                        setVerificationFilter(verificationFilter === 'verified' ? 'all' : 'verified');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuSmartphone size={20} />}
                    value={`${metrics.stkSuccessRate}%`}
                    label="STK Conversion"
                    sublabel={`${metrics.stkCompleted} ok · ${metrics.stkPending} live · ${metrics.stkFailed} err`}
                    badge={`${stkRequests.length} Prompts`}
                    onClick={() => {
                        setActiveTab('telemetry');
                        setVerificationFilter('all');
                        setStkPage(1);
                    }}
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                3. TELEMETRY BENTO STRIP (14-DAY INFLOW & VERIFICATION SPLIT)
            ══════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)]">
                    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
                                <LuTrendingUp size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    14-Day KCB Buni Collection Velocity
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    Rolling 2 weeks · Peak: <b className="text-emerald-700">{dailyChart.peak.label}</b> (
                                    {fmt(dailyChart.peak.total)})
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-black text-emerald-700">
                            14d: {fmt(dailyChart.total14)}
                        </span>
                    </div>
                    <div className="h-[190px]">
                        <Bar data={barChartData} options={barChartOpts} />
                    </div>
                </div>

                <div className="lg:col-span-5 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                                <LuSparkles size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    Audit Split &amp; STK Gateway Health
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    Current rent {fmt(metrics.currentRent)} · Arrears {fmt(metrics.arrearsPaid)}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="h-[160px]">
                        <Doughnut data={donutData} options={donutOpts} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-emerald-700">STK Done</p>
                            <p className="text-xs font-black text-emerald-900">{metrics.stkCompleted}</p>
                        </div>
                        <div className="rounded-xl bg-blue-50/80 border border-blue-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-blue-700">STK Live</p>
                            <p className="text-xs font-black text-blue-900">{metrics.stkPending}</p>
                        </div>
                        <div className="rounded-xl bg-rose-50/80 border border-rose-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-rose-700">STK Err</p>
                            <p className="text-xs font-black text-rose-900">{metrics.stkFailed}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                4. PEARL-AURORA SEARCH & FILTER DECK (USING AuroraSelect)
            ══════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
                            <LuFilter size={13} />
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-slate-800">
                            Gateway Precision Filters
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black">
                            {activeTab === 'settled' ? filteredPayments.length : filteredStkRequests.length} matching
                        </span>
                    </div>

                    {/* Quick Date Pills + Clear */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {(
                            [
                                { key: 'all', label: 'All Time' },
                                { key: 'today', label: 'Today' },
                                { key: 'yesterday', label: 'Yesterday' },
                                { key: 'this_week', label: 'This Week' },
                                { key: 'this_month', label: 'This Month' },
                            ] as const
                        ).map((q) => (
                            <button
                                key={q.key}
                                type="button"
                                onClick={() => setQuickDate(q.key)}
                                className={`px-3 py-1 rounded-full text-[11px] font-black transition ${
                                    quickDateKey === q.key
                                        ? 'bg-gradient-to-r from-[#071b45] to-emerald-600 text-white shadow-xs'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                {q.label}
                            </button>
                        ))}
                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={clearAllFilters}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition"
                            >
                                <LuX size={11} />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Primary Controls Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuSearch size={11} className="text-emerald-600" />
                            <span>Search Receipt / Tenant / Phone</span>
                        </label>
                        <div className="relative">
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                    setStkPage(1);
                                }}
                                placeholder="Name, 07xx, Receipt, CheckoutID…"
                                className="w-full pl-9 pr-8 py-2.5 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                            />
                            <LuSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                    <LuX size={13} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuBuilding2 size={11} className="text-blue-600" />
                            <span>Location / Estate</span>
                        </label>
                        <AuroraSelect
                            value={locationFilter}
                            onChange={(val) => {
                                setLocationFilter(val);
                                setUnitFilter('all');
                                setPage(1);
                                setStkPage(1);
                            }}
                            options={locationOptions}
                            accentColor="emerald"
                            icon={<LuBuilding2 size={13} />}
                            iconBgClass="bg-blue-100 text-blue-700"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuHouse size={11} className="text-purple-600" />
                            <span>Room / Unit</span>
                        </label>
                        <AuroraSelect
                            value={unitFilter}
                            onChange={(val) => {
                                setUnitFilter(val);
                                setPage(1);
                                setStkPage(1);
                            }}
                            options={unitOptions}
                            accentColor="purple"
                            icon={<LuHouse size={13} />}
                            iconBgClass="bg-purple-100 text-purple-700"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuShield size={11} className="text-emerald-600" />
                            <span>{activeTab === 'telemetry' ? 'STK Status' : 'Verification Status'}</span>
                        </label>
                        <AuroraSelect
                            value={verificationFilter}
                            onChange={(val) => {
                                setVerificationFilter(val as any);
                                setPage(1);
                                setStkPage(1);
                            }}
                            options={statusOptions}
                            accentColor="emerald"
                            searchable={false}
                            icon={<LuShield size={13} />}
                            iconBgClass="bg-emerald-100 text-emerald-700"
                        />
                    </div>
                </div>

                {/* Secondary Row: Date Range, Amount Range, Sort */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCalendar size={11} className="text-slate-400" />
                            <span>Date From</span>
                        </label>
                        <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => {
                                setDateFrom(e.target.value);
                                setQuickDateKey('all');
                                setPage(1);
                                setStkPage(1);
                            }}
                            className="w-full px-3 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCalendar size={11} className="text-slate-400" />
                            <span>Date To</span>
                        </label>
                        <input
                            type="date"
                            value={dateTo}
                            onChange={(e) => {
                                setDateTo(e.target.value);
                                setQuickDateKey('all');
                                setPage(1);
                                setStkPage(1);
                            }}
                            className="w-full px-3 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuDollarSign size={11} className="text-slate-400" />
                            <span>Amount Range (KES)</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                            <input
                                type="number"
                                placeholder="Min"
                                value={minAmount}
                                onChange={(e) => {
                                    setMinAmount(e.target.value);
                                    setPage(1);
                                }}
                                className="w-1/2 px-2.5 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                            />
                            <span className="text-slate-300 font-bold">-</span>
                            <input
                                type="number"
                                placeholder="Max"
                                value={maxAmount}
                                onChange={(e) => {
                                    setMaxAmount(e.target.value);
                                    setPage(1);
                                }}
                                className="w-1/2 px-2.5 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuTrendingUp size={11} className="text-slate-400" />
                            <span>Sort Order</span>
                        </label>
                        <AuroraSelect
                            value={sortBy}
                            onChange={(val) => setSortBy(val as KcbSortKey)}
                            options={sortOptions}
                            accentColor="indigo"
                            searchable={false}
                        />
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                5. EXECUTIVE DUAL-MODE KCB DATA GRID
            ══════════════════════════════════════════════════════════════════ */}
            <UltraKcbDataGrid
                activeTab={activeTab}
                onTabChange={(t) => {
                    setActiveTab(t);
                    setVerificationFilter('all');
                }}
                settledCount={payments.length}
                telemetryCount={stkRequests.length}
                pendingVerifyCount={metrics.pendingCount}
                pendingStkCount={metrics.stkPending}
                payments={paginatedPayments}
                filteredPaymentsCount={filteredPayments.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                    setStkPage(1);
                }}
                compact={compact}
                onToggleCompact={() => setCompact((c) => !c)}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelectRow}
                onToggleSelectAllVisible={toggleSelectAllVisible}
                onClearSelection={() => setSelectedIds(new Set())}
                onVerifySelected={() => handleVerifyBatch(selectedItems, 'selected payments')}
                onExportSelectedExcel={() => handleExportExcel(selectedItems)}
                onExportSelectedPDF={() => handleExportPDF(selectedItems)}
                bulkVerifying={bulkVerifying}
                verifyingId={verifyingId}
                onVerifySingle={handleVerifySingle}
                onViewReceipt={(p) => {
                    const tenant = p.arms_tenants;
                    const tid = tenant?.tenant_id ?? p.tenant_id;
                    const penTotal = tid ? penaltyBalances[tid]?.total || 0 : 0;
                    const unitName =
                        tenant?.arms_units?.unit_name || (tenant?.unit_id ? `Room ${tenant.unit_id}` : '—');
                    const locationName =
                        p.arms_locations?.location_name || tenant?.arms_locations?.location_name || '—';
                    const phone = p.mpesa_phone || tenant?.phone || '—';
                    const receipt = p.mpesa_receipt || p.reference_no || `KCB-${p.payment_id}`;
                    const monthMatch = p.notes?.match(/\[Month:\s*(\d{4}-\d{2})\]/);
                    const payMonth =
                        p.arms_billing?.billing_month ||
                        (monthMatch ? monthMatch[1] : toLocalYmd(p.payment_date).slice(0, 7));

                    setSelectedReceiptPayment({
                        payment_id: p.payment_id,
                        tenant_name: tenant?.tenant_name || 'Tenant Payment',
                        phone,
                        id_number: tenant?.id_number || '',
                        unit_name: unitName,
                        location_name: locationName,
                        monthly_rent: tenant?.monthly_rent || 0,
                        amount: p.amount,
                        payment_method: 'KCB Buni',
                        mpesa_receipt: receipt,
                        payment_date: p.payment_date,
                        payment_month: payMonth,
                        balance_before: (tenant?.balance || 0) + (p.amount || 0),
                        balance_after: Math.max(0, tenant?.balance || 0) + penTotal,
                        recorded_by: p.verified_by || p.recorded_by || 'KCB Buni Auto',
                        notes: cleanNoteDisplay(p.notes || ''),
                        arrears_paid: p.arrears_paid || 0,
                        current_rent_paid: p.current_rent_paid || 0,
                        penalty_amount: penTotal,
                    });
                }}
                onCopyText={copyText}
                penaltyBalances={penaltyBalances}
                advanceBillsMap={advanceBillsMap}
                parseNoteTag={parseNoteTag}
                cleanNoteDisplay={cleanNoteDisplay}
                formatDateTime={formatDateTime}
                timeAgo={timeAgo}
                scopeTotals={{
                    amount: metrics.totalInflow,
                    arrearsPaid: metrics.arrearsPaid,
                    currentRent: metrics.currentRent,
                    pendingAmount: metrics.pendingAmount,
                }}
                sortBy={sortBy}
                onSortChange={setSortBy}
                stkRequests={paginatedStkRequests}
                filteredStkCount={filteredStkRequests.length}
                stkPage={stkPage}
                onStkPageChange={setStkPage}
                checkingStkId={checkingStkId}
                onCheckStkStatus={handleCheckStkStatus}
            />

            {/* ── Official Rent Receipt Modal ── */}
            {selectedReceiptPayment && (
                <div className="fixed inset-0 z-[9999999] flex items-center justify-center p-4 bg-[#071b45]/65 backdrop-blur-md">
                    <RentReceipt
                        payment={selectedReceiptPayment}
                        onClose={() => setSelectedReceiptPayment(null)}
                    />
                </div>
            )}

            {/* ── Live KCB STK Push Modal ── */}
            {showStkModal && (
                <PaymentModal
                    isOpen={showStkModal}
                    onClose={() => setShowStkModal(false)}
                    tenants={tenants}
                    locationId={locationFilter !== 'all' ? Number(locationFilter) : null}
                    onPaymentRecorded={() => {
                        setShowStkModal(false);
                        loadData(true);
                    }}
                    initialMethod="stk_push"
                />
            )}
        </div>
    );
}

export default function KcbBuniTransactionsPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-[400px] flex items-center justify-center text-xs text-slate-400 font-bold">
                    Loading KCB Buni Gateway Ledger…
                </div>
            }
        >
            <KcbBuniTransactionsContent />
        </Suspense>
    );
}
