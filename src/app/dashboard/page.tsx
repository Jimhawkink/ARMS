'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    getDashboardStats,
    getRecentPayments,
    calculateUnpaidRent,
    get12MonthAnalytics,
    getCurrentMonthGrid,
    getLocations,
    getTenants,
    getArrearsPaymentsDetail,
    getNetRevenueSummary,
    supabase,
} from '@/lib/supabase';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    LineElement,
    PointElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    Filler,
    RadialLinearScale,
    RadarController,
} from 'chart.js';
import { Bar, Line, Radar } from 'react-chartjs-2';
import { topProgress } from '@/components/TopProgressBar';
import KcbBuniNotificationToast from '@/components/KcbBuniNotificationToast';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import {
    UltraMiddleRentalSection,
    RevenueBreakdownBarChart,
    ChannelDonutWidget,
    fmtKES,
    fmtShort,
    type RentalTrendPoint,
} from '@/components/dashboard/UltraRentalCharts';
import { KcbTillsDashPanel, type KcbSummary } from '@/components/dashboard/KcbTillsDashPanel';
import { C2BUnlinkedFeedCard } from '@/components/dashboard/C2BUnlinkedFeedCard';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { UltraModuleMatrix, type ArmsModuleMatrixData } from '@/components/dashboard/UltraModuleMatrix';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraCommandLaunchpad,
    ExecutiveIntelligenceStrip,
} from '@/components/dashboard/UltraCommandLaunchpad';
import {
    LuActivity,
    LuArrowRight,
    LuAward,
    LuBuilding2,
    LuCalendar,
    LuChartBar,
    LuChartColumn,
    LuChartLine,
    LuChartPie,
    LuChevronDown,
    LuChevronRight,
    LuCircleCheck,
    LuClock,
    LuCreditCard,
    LuDroplet,
    LuEye,
    LuFileText,
    LuFilter,
    LuHouse,
    LuLandmark,
    LuMapPin,
    LuMessageSquare,
    LuPhone,
    LuPlus,
    LuRefreshCw,
    LuSearch,
    LuSend,
    LuShieldAlert,
    LuSlidersHorizontal,
    LuSmartphone,
    LuSparkles,
    LuTrendingDown,
    LuTrendingUp,
    LuTriangleAlert,
    LuUsers,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    LineElement,
    PointElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    Filler,
    RadialLinearScale,
    RadarController
);

type DashboardTab = 'overview' | 'kcb' | 'arrears' | 'billing' | 'finance';

/**
 * Formats an ISO timestamp into relative human-readable elapsed time.
 */
function timeAgo(dateStr: string): string {
    if (!dateStr) return 'just now';
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

/**
 * Returns local time-of-day greeting for the executive command header.
 */
function getGreeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
}

function LivePill({ online, label }: { online: boolean; label: string }) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                online
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
        >
            <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            {label}
        </span>
    );
}

/**
 * Generates a vertical Chart.js canvas gradient anchored to the chart plot area.
 */
function makeVerticalGradient(topColor: string, bottomColor: string, fallback: string) {
    return (ctx: any) => {
        const chart = ctx?.chart;
        if (!chart?.chartArea) return fallback;
        const { top, bottom } = chart.chartArea;
        const gradient = chart.ctx.createLinearGradient(0, top, 0, bottom);
        gradient.addColorStop(0, topColor);
        gradient.addColorStop(1, bottomColor);
        return gradient;
    };
}

/**
 * Executive Aurora ARMS Rental Command Dashboard.
 */
export default function DashboardPage() {
    const router = useRouter();

    // Core data state
    const [stats, setStats] = useState<any>(null);
    const [recentPayments, setRecentPayments] = useState<any[]>([]);
    const [unpaidRentData, setUnpaidRentData] = useState<any[]>([]);
    const [analytics, setAnalytics] = useState<any[]>([]);
    const [monthGrid, setMonthGrid] = useState<any>(null);
    const [arrearsPaymentsDetail, setArrearsPaymentsDetail] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [allTenants, setAllTenants] = useState<any[]>([]);
    const [netRevenue, setNetRevenue] = useState<any>(null);
    const [kcbSummary, setKcbSummary] = useState<KcbSummary>({ totalAmount: 0, txnCount: 0, tillCount: 0 });
    const [scopedLocationId, setScopedLocationId] = useState<number | null>(null);

    // UI & interactive state
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
    const [gridTab, setGridTab] = useState<'all' | 'unpaid' | 'paid'>('all');
    const [showArrearsGrid, setShowArrearsGrid] = useState(false);
    const [chartTab, setChartTab] = useState<'revenue' | 'cashmpesa' | 'rate' | 'radar'>('revenue');
    const PAGE_SIZE = 10;
    const [gridPage, setGridPage] = useState(1);
    const [streamPage, setStreamPage] = useState(1);
    const [overduePage, setOverduePage] = useState(1);
    const [estatePage, setEstatePage] = useState(1);
    const [miniPage, setMiniPage] = useState(1);
    const [miniFilter, setMiniFilter] = useState<'all' | 'debt' | 'paid'>('all');
    const [recoveryPage, setRecoveryPage] = useState(1);

    // Omni-search & granular filters
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [showSearchDropdown, setShowSearchDropdown] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const searchRef = useRef<HTMLDivElement>(null);

    const [filterLocation, setFilterLocation] = useState<string>('');
    const [filterStatusLevel, setFilterStatusLevel] = useState<string>('all');
    const [filterDateFrom, setFilterDateFrom] = useState('');
    const [filterDateTo, setFilterDateTo] = useState('');
    const [filterArrears, setFilterArrears] = useState<string>('');
    const [showFiltersDeck, setShowFiltersDeck] = useState(false);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

    // Quick Balance Lookup Terminal
    const [miniSearch, setMiniSearch] = useState('');
    const [miniResults, setMiniResults] = useState<any[]>([]);

    const loadData = useCallback(async (locId?: number | null, isManual = false) => {
        if (isManual) setRefreshing(true);
        else setLoading(true);
        topProgress.start();
        try {
            const lid = locId ?? undefined;
            const [s, rp, ur, an, mg, apd, nr] = await Promise.all([
                getDashboardStats(lid, true),
                getRecentPayments(200, lid),
                calculateUnpaidRent(lid),
                get12MonthAnalytics(lid),
                getCurrentMonthGrid(lid),
                getArrearsPaymentsDetail(lid),
                getNetRevenueSummary(lid, true),
            ]);
            setStats(s);
            setRecentPayments(rp || []);
            setUnpaidRentData(ur || []);
            setAnalytics(an || []);
            setMonthGrid(mg);
            setArrearsPaymentsDetail(apd || []);
            setNetRevenue(nr);
        } catch (err) {
            console.error('Error loading dashboard data:', err);
        } finally {
            topProgress.done();
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        const saved = localStorage.getItem('arms_location');
        const lid = saved ? parseInt(saved) : null;
        setScopedLocationId(lid);
        if (lid) setFilterLocation(String(lid));
        loadData(lid);
        getLocations().then((l) => setLocations(l || []));
        getTenants().then((t) => setAllTenants(t || []));

        const handler = (e: any) => {
            const nextId = e.detail ? Number(e.detail) : null;
            setScopedLocationId(nextId);
            setFilterLocation(nextId ? String(nextId) : '');
            loadData(nextId);
        };
        window.addEventListener('arms-location-change', handler);
        return () => window.removeEventListener('arms-location-change', handler);
    }, [loadData]);

    // Real-time stream for live dashboard updates
    useEffect(() => {
        const channel = supabase
            .channel('dashboard-overview-realtime')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'arms_payments' }, () => {
                loadData(scopedLocationId, true);
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'arms_kcb_stk_requests' }, () => {
                loadData(scopedLocationId, true);
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [loadData, scopedLocationId]);

    // Live search suggestions
    useEffect(() => {
        if (!searchQuery.trim()) {
            setSearchResults([]);
            setShowSearchDropdown(false);
            setHighlightedIndex(-1);
            return;
        }
        const q = searchQuery.toLowerCase().trim();
        const results = (allTenants || [])
            .filter(
                (t: any) =>
                    t.tenant_name?.toLowerCase().includes(q) ||
                    t.phone?.includes(q) ||
                    t.arms_units?.unit_name?.toLowerCase().includes(q) ||
                    t.arms_locations?.location_name?.toLowerCase().includes(q) ||
                    t.email?.toLowerCase().includes(q) ||
                    t.id_number?.includes(q)
            )
            .slice(0, 10);
        setSearchResults(results);
        setShowSearchDropdown(results.length > 0);
        setHighlightedIndex(-1);
    }, [searchQuery, allTenants]);

    useEffect(() => {
        const q = miniSearch.toLowerCase().trim();
        let list = (allTenants || []).filter((t: any) => !scopedLocationId || t.location_id === scopedLocationId);
        if (miniFilter === 'debt') list = list.filter((t: any) => (t.balance || 0) > 0);
        else if (miniFilter === 'paid') list = list.filter((t: any) => (t.balance || 0) <= 0);
        if (q) {
            list = list.filter(
                (t: any) =>
                    t.tenant_name?.toLowerCase().includes(q) ||
                    t.phone?.includes(q) ||
                    t.arms_units?.unit_name?.toLowerCase().includes(q) ||
                    t.arms_locations?.location_name?.toLowerCase().includes(q)
            );
        } else {
            list = [...list].sort((a: any, b: any) => (b.balance || 0) - (a.balance || 0));
        }
        setMiniResults(list);
        setMiniPage(1);
    }, [miniSearch, miniFilter, allTenants, scopedLocationId]);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
                setShowSearchDropdown(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const handleSearchKeyDown = (e: React.KeyboardEvent) => {
        if (!showSearchDropdown || searchResults.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIndex((p) => Math.min(p + 1, searchResults.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIndex((p) => Math.max(p - 1, 0));
        } else if (e.key === 'Enter' && highlightedIndex >= 0) {
            e.preventDefault();
            setSearchQuery(searchResults[highlightedIndex].tenant_name);
            setShowSearchDropdown(false);
        } else if (e.key === 'Escape') {
            setShowSearchDropdown(false);
        }
    };

    const resetAllPages = () => {
        setGridPage(1);
        setStreamPage(1);
        setOverduePage(1);
        setEstatePage(1);
        setMiniPage(1);
        setRecoveryPage(1);
    };

    const scopeEstate = (locId: number | null) => {
        setScopedLocationId(locId);
        setFilterLocation(locId ? String(locId) : '');
        resetAllPages();
        if (locId) localStorage.setItem('arms_location', String(locId));
        else localStorage.removeItem('arms_location');
        window.dispatchEvent(new CustomEvent('arms-location-sync', { detail: locId }));
        loadData(locId);
    };

    // Core derived metrics
    const totalArrearsFromCalc = unpaidRentData.reduce((s: number, t: any) => s + (t.totalUnpaid || 0), 0);
    const totalPenaltiesFromCalc = unpaidRentData.reduce((s: number, t: any) => s + (t.totalPenalty || 0), 0);
    const totalOwedFromCalc = unpaidRentData.reduce((s: number, t: any) => s + (t.totalOwed || 0), 0);
    const collRate = stats?.collectionRate || 0;
    const totalUnitsCount = stats?.totalUnits || 0;
    const activeTenantsCount = stats?.activeTenants || 0;
    const vacantUnitsCount = Math.max(0, totalUnitsCount - activeTenantsCount);
    const occupancyRate = totalUnitsCount > 0 ? Math.round((activeTenantsCount / totalUnitsCount) * 100) : 0;
    const tenantsNewToday = stats?.tenantsNewToday || 0;
    const nowLocalDate = new Date();
    const todayStr = `${nowLocalDate.getFullYear()}-${String(nowLocalDate.getMonth() + 1).padStart(2, '0')}-${String(
        nowLocalDate.getDate()
    ).padStart(2, '0')}`;

    const paidTodayPayments = recentPayments.filter((p: any) => p.payment_date?.startsWith(todayStr));
    const paidTodayAmount = paidTodayPayments.reduce((s: number, p: any) => s + (p.amount || 0), 0);
    const paidTodayCount = paidTodayPayments.length;

    const currentMonthAnalytics = analytics[analytics.length - 1];
    const prevMonthAnalytics = analytics[analytics.length - 2];
    const momChange =
        prevMonthAnalytics?.collected > 0
            ? Math.round(
                  ((currentMonthAnalytics?.collected - prevMonthAnalytics?.collected) / prevMonthAnalytics?.collected) *
                      100
              )
            : 0;

    const revPau = totalUnitsCount > 0 ? Math.round((stats?.monthlyBilled || 0) / totalUnitsCount) : 0;
    const avgRentPerUnit = totalUnitsCount > 0 ? Math.round((stats?.maxExpectedRevenue || 0) / totalUnitsCount) : 0;
    const vacancyOpportunityLoss = vacantUnitsCount * avgRentPerUnit;
    const netMonthCollected = netRevenue?.month?.collected || 0;
    const netMonthExpenses = netRevenue?.month?.expenses || 0;
    const netMonthProfit = netRevenue?.month?.net || 0;
    const operatingMargin = netMonthCollected > 0 ? Math.round((netMonthProfit / netMonthCollected) * 100) : 0;

    const totalCash = analytics.reduce((s, a) => s + (a.cashCollected || 0), 0);
    const totalMpesa = analytics.reduce((s, a) => s + (a.mpesaCollected || 0), 0);
    const totalPaymentsVolume = totalCash + totalMpesa;
    const mpesaAdoptionRate = totalPaymentsVolume > 0 ? Math.round((totalMpesa / totalPaymentsVolume) * 100) : 0;

    const now = new Date();
    const currentDay = Math.max(1, now.getDate());
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = Math.max(0, daysInMonth - currentDay);
    const monthPct = Math.round((currentDay / daysInMonth) * 100);
    const dailyCollectionPace = Math.round((stats?.monthlyCollected || 0) / currentDay);
    const dailyVacancyLoss = Math.round(vacancyOpportunityLoss / 30);

    const healthScore = Math.min(100, Math.round(occupancyRate * 0.45 + collRate * 0.45 + 10));
    const healthColor = healthScore >= 75 ? '#10b981' : healthScore >= 50 ? '#f59e0b' : '#ef4444';
    const healthLabel = healthScore >= 75 ? 'Optimal' : healthScore >= 50 ? 'Healthy' : 'Attention';

    // Real Estate Performance Aggregation (replaces old hardcoded 0.9/90% calculation!)
    const estateSummaries = useMemo(() => {
        const allMonthBills = [...(monthGrid?.paid || []), ...(monthGrid?.unpaid || [])];
        return locations
            .map((loc) => {
                const activeLocTenants = allTenants.filter(
                    (t: any) => t.location_id === loc.location_id && t.status === 'Active'
                );
                const locBills = allMonthBills.filter((b: any) => b.location_id === loc.location_id);
                const expectedRent =
                    locBills.length > 0
                        ? locBills.reduce((s: number, b: any) => s + (Number(b.rent_amount) || 0), 0)
                        : activeLocTenants.reduce((s: number, t: any) => s + (Number(t.monthly_rent) || 0), 0);
                const collectedRent = locBills.reduce((s: number, b: any) => s + (Number(b.amount_paid) || 0), 0);
                const overdueDebt = unpaidRentData
                    .filter((u: any) => u.location_id === loc.location_id)
                    .reduce((s: number, u: any) => s + (Number(u.totalOwed) || 0), 0);
                const efficiency = expectedRent > 0 ? Math.min(100, Math.round((collectedRent / expectedRent) * 100)) : 0;

                return {
                    ...loc,
                    occupied: activeLocTenants.length,
                    expectedRent,
                    collectedRent,
                    overdueDebt,
                    efficiency,
                };
            })
            .sort((a, b) => b.collectedRent - a.collectedRent || b.occupied - a.occupied);
    }, [locations, allTenants, monthGrid, unpaidRentData]);

    const topTwoEstates = estateSummaries.slice(0, 2);
    const activeEstateObj = scopedLocationId ? locations.find((l) => l.location_id === scopedLocationId) : null;

    // Arrears brackets & watchlist
    const arrearsBrackets = [
        { label: 'Under 5K', count: unpaidRentData.filter((t: any) => t.totalOwed > 0 && t.totalOwed < 5000).length },
        {
            label: '5K - 10K',
            count: unpaidRentData.filter((t: any) => t.totalOwed >= 5000 && t.totalOwed < 10000).length,
        },
        {
            label: '10K - 20K',
            count: unpaidRentData.filter((t: any) => t.totalOwed >= 10000 && t.totalOwed < 20000).length,
        },
        { label: 'Over 20K', count: unpaidRentData.filter((t: any) => t.totalOwed >= 20000).length },
    ];

    const filteredOverdue = useMemo(() => {
        let items = unpaidRentData.filter((t: any) => (t.totalOwed || 0) > 0);
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            items = items.filter(
                (t: any) =>
                    t.tenant_name?.toLowerCase().includes(q) ||
                    t.arms_units?.unit_name?.toLowerCase().includes(q) ||
                    t.arms_locations?.location_name?.toLowerCase().includes(q) ||
                    t.phone?.includes(q)
            );
        }
        if (filterLocation) {
            items = items.filter((t: any) => String(t.location_id) === filterLocation);
        }
        return items.sort((a, b) => (b.totalOwed || 0) - (a.totalOwed || 0));
    }, [unpaidRentData, searchQuery, filterLocation]);

    const estateTotalPages = Math.max(1, Math.ceil(estateSummaries.length / PAGE_SIZE));
    const paginatedEstates = estateSummaries.slice((estatePage - 1) * PAGE_SIZE, estatePage * PAGE_SIZE);

    const streamTotalPages = Math.max(1, Math.ceil(recentPayments.length / PAGE_SIZE));
    const paginatedStream = recentPayments.slice((streamPage - 1) * PAGE_SIZE, streamPage * PAGE_SIZE);

    const overdueTotalPages = Math.max(1, Math.ceil(filteredOverdue.length / PAGE_SIZE));
    const paginatedOverdue = filteredOverdue.slice((overduePage - 1) * PAGE_SIZE, overduePage * PAGE_SIZE);

    const miniTotalPages = Math.max(1, Math.ceil(miniResults.length / PAGE_SIZE));
    const paginatedMiniResults = miniResults.slice((miniPage - 1) * PAGE_SIZE, miniPage * PAGE_SIZE);

    const recoveryTotalPages = Math.max(1, Math.ceil(arrearsPaymentsDetail.length / PAGE_SIZE));
    const paginatedRecovery = arrearsPaymentsDetail.slice((recoveryPage - 1) * PAGE_SIZE, recoveryPage * PAGE_SIZE);

    const filteredGridItems = useMemo(() => {
        let items: any[] = [];
        if (gridTab === 'paid') items = monthGrid?.paid || [];
        else if (gridTab === 'unpaid') items = monthGrid?.unpaid || [];
        else items = [...(monthGrid?.paid || []), ...(monthGrid?.unpaid || [])];

        if (filterStatusLevel === 'unpaid') items = items.filter((b: any) => b.status !== 'Paid');
        else if (filterStatusLevel === 'paid') items = items.filter((b: any) => b.status === 'Paid');
        else if (filterStatusLevel === 'partial') items = items.filter((b: any) => b.status === 'Partial');

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            items = items.filter(
                (b: any) =>
                    b.arms_tenants?.tenant_name?.toLowerCase().includes(q) ||
                    b.arms_units?.unit_name?.toLowerCase().includes(q) ||
                    b.arms_locations?.location_name?.toLowerCase().includes(q) ||
                    b.arms_tenants?.phone?.includes(q)
            );
        }

        if (filterLocation) items = items.filter((b: any) => String(b.location_id) === filterLocation);
        if (filterDateFrom) items = items.filter((b: any) => b.billing_date >= filterDateFrom);
        if (filterDateTo) items = items.filter((b: any) => b.billing_date <= filterDateTo);
        if (filterArrears === 'below5k') items = items.filter((b: any) => (b.balance || 0) > 0 && (b.balance || 0) < 5000);
        else if (filterArrears === '5kto10k')
            items = items.filter((b: any) => (b.balance || 0) >= 5000 && (b.balance || 0) < 10000);
        else if (filterArrears === 'above10k') items = items.filter((b: any) => (b.balance || 0) >= 10000);

        return items;
    }, [monthGrid, gridTab, filterStatusLevel, searchQuery, filterLocation, filterDateFrom, filterDateTo, filterArrears]);

    const totalGridDue = filteredGridItems.reduce((s: number, b: any) => s + (b.balance || 0), 0);
    const totalGridPaid = filteredGridItems.reduce((s: number, b: any) => s + (b.amount_paid || 0), 0);
    const totalPages = Math.ceil(filteredGridItems.length / PAGE_SIZE) || 1;
    const paginatedGridItems = filteredGridItems.slice((gridPage - 1) * PAGE_SIZE, gridPage * PAGE_SIZE);

    const clearFilters = () => {
        setSearchQuery('');
        setFilterLocation('');
        setFilterStatusLevel('all');
        setFilterDateFrom('');
        setFilterDateTo('');
        setFilterArrears('');
        resetAllPages();
    };

    const hasActiveFilters = Boolean(
        searchQuery || filterLocation || filterStatusLevel !== 'all' || filterDateFrom || filterDateTo || filterArrears
    );

    const urgencyStyle = (months: number) => {
        if (months >= 3)
            return { dot: 'bg-rose-500 animate-pulse', badge: 'bg-rose-50 text-rose-700 border-rose-200', label: `${months} mo critical` };
        if (months >= 2)
            return { dot: 'bg-rose-400', badge: 'bg-rose-50 text-rose-600 border-rose-200', label: `${months} mo overdue` };
        if (months >= 1)
            return { dot: 'bg-amber-400', badge: 'bg-amber-50 text-amber-700 border-amber-200', label: `${months} mo due` };
        return { dot: 'bg-slate-300', badge: 'bg-slate-50 text-slate-600 border-slate-200', label: 'Current' };
    };

    // Normalized spline & bar points from 12-month analytics
    const trendPoints: RentalTrendPoint[] = useMemo(
        () =>
            (analytics || []).map((a: any) => ({
                label: a.label,
                billed: Number(a.billed) || 0,
                collected: Number(a.collected) || 0,
                mpesaCollected: Number(a.mpesaCollected) || 0,
                cashCollected: Number(a.cashCollected) || 0,
                unpaid: Number(a.unpaid) || 0,
                rate: Number(a.rate) || 0,
            })),
        [analytics]
    );

    const totalOther = Math.max(
        0,
        (stats?.monthlyCollected || 0) -
            (analytics[analytics.length - 1]?.cashCollected || 0) -
            (analytics[analytics.length - 1]?.mpesaCollected || 0)
    );

    const latestPayment = recentPayments[0];

    const moduleMatrixData: ArmsModuleMatrixData = {
        totalUnits: totalUnitsCount,
        activeTenants: activeTenantsCount,
        vacantUnits: vacantUnitsCount,
        occupancyRate,
        monthlyBilled: stats?.monthlyBilled || 0,
        monthlyCollected: stats?.monthlyCollected || 0,
        collectionRate: collRate,
        totalArrears: totalArrearsFromCalc,
        overdueTenantsCount: filteredOverdue.length,
        totalPenalties: totalPenaltiesFromCalc,
        paidTodayAmount,
        paidTodayCount,
        mpesaAdoptionRate,
        totalMpesa,
        totalCash,
        locationsCount: locations.length,
        netMonthCollected,
        netMonthExpenses,
        netMonthProfit,
        operatingMargin,
        kcbTillTotal: kcbSummary.totalAmount,
        kcbTillCount: kcbSummary.tillCount,
        kcbTxnCount: kcbSummary.txnCount,
        clearedArrearsCount: arrearsPaymentsDetail.length,
    };

    // 12-month trajectory summary metrics for graph header strip
    const total12MoBilled = analytics.reduce((s, a) => s + (Number(a.billed) || 0), 0);
    const total12MoCollected = analytics.reduce((s, a) => s + (Number(a.collected) || 0), 0);
    const avg12MoRate =
        analytics.length > 0
            ? Math.round(analytics.reduce((s, a) => s + (Number(a.rate) || 0), 0) / analytics.length)
            : collRate;
    const peak12Mo = analytics.reduce(
        (best: any, cur: any) => ((Number(cur.collected) || 0) > (Number(best?.collected) || 0) ? cur : best),
        analytics[0] || null
    );

    // Chart.js configurations with Executive Aurora vertical gradients
    const labels = analytics.map((a) => a.label);
    const commonTooltip = {
        backgroundColor: '#071b45',
        titleColor: '#93c5fd',
        bodyColor: '#ffffff',
        padding: 13,
        cornerRadius: 14,
        borderColor: 'rgba(16, 185, 129, 0.35)',
        borderWidth: 1,
        callbacks: {
            label: (c: any) => ` ${c.dataset.label}: KES ${(c.parsed.y ?? c.parsed)?.toLocaleString()}`,
        },
    };
    const commonScales = {
        y: {
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.16)', drawTicks: false },
            ticks: { callback: (v: any) => `${(v / 1000).toFixed(0)}K`, font: { size: 11, weight: 'bold' as const }, color: '#64748b' },
            border: { display: false },
        },
        x: { grid: { display: false }, ticks: { font: { size: 11, weight: 'bold' as const }, color: '#64748b' }, border: { display: false } },
    };

    const revenueLineData = {
        labels,
        datasets: [
            {
                label: 'Invoiced / Billed',
                data: analytics.map((a) => a.billed),
                borderColor: '#2563eb',
                backgroundColor: makeVerticalGradient('rgba(37, 99, 235, 0.28)', 'rgba(37, 99, 235, 0.01)', 'rgba(37, 99, 235, 0.12)'),
                borderWidth: 3,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#ffffff',
                pointBorderColor: '#2563eb',
                pointBorderWidth: 2.5,
                pointRadius: 4,
                pointHoverRadius: 7,
            },
            {
                label: 'Rent Collected',
                data: analytics.map((a) => a.collected),
                borderColor: '#10b981',
                backgroundColor: makeVerticalGradient('rgba(16, 185, 129, 0.34)', 'rgba(16, 185, 129, 0.01)', 'rgba(16, 185, 129, 0.14)'),
                borderWidth: 3,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#ffffff',
                pointBorderColor: '#059669',
                pointBorderWidth: 2.5,
                pointRadius: 4,
                pointHoverRadius: 7,
            },
        ],
    };

    const cashMpesaData = {
        labels,
        datasets: [
            {
                label: 'Cash Inflow',
                data: analytics.map((a) => a.cashCollected),
                backgroundColor: makeVerticalGradient('#60a5fa', '#1d4ed8', 'rgba(59, 130, 246, 0.85)'),
                borderRadius: 10,
                barPercentage: 0.64,
            },
            {
                label: 'KCB STK / M-Pesa',
                data: analytics.map((a) => a.mpesaCollected),
                backgroundColor: makeVerticalGradient('#34d399', '#059669', 'rgba(16, 185, 129, 0.85)'),
                borderRadius: 10,
                barPercentage: 0.64,
            },
        ],
    };

    const rateLineData = {
        labels,
        datasets: [
            {
                label: 'Collection Rate %',
                data: analytics.map((a) => a.rate),
                borderColor: '#2563eb',
                backgroundColor: makeVerticalGradient('rgba(37, 99, 235, 0.24)', 'rgba(37, 99, 235, 0.01)', 'rgba(37, 99, 235, 0.08)'),
                borderWidth: 3,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#2563eb',
                pointRadius: 4,
                pointHoverRadius: 7,
                yAxisID: 'y',
            },
            {
                label: 'Unpaid Exposure (KES)',
                data: analytics.map((a) => a.unpaid),
                borderColor: '#e11d48',
                backgroundColor: makeVerticalGradient('rgba(225, 29, 72, 0.22)', 'rgba(225, 29, 72, 0.01)', 'rgba(239, 68, 68, 0.08)'),
                borderWidth: 3,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#e11d48',
                pointRadius: 4,
                pointHoverRadius: 7,
                yAxisID: 'y1',
            },
        ],
    };

    const radarData = {
        labels: ['Occupancy', 'Collection %', 'Low Arrears', 'KCB Digital', 'Net Margin'],
        datasets: [
            {
                label: 'Portfolio Health',
                data: [
                    occupancyRate,
                    collRate,
                    Math.max(0, 100 - Math.round((filteredOverdue.length / Math.max(activeTenantsCount, 1)) * 100)),
                    mpesaAdoptionRate,
                    Math.min(100, Math.max(0, operatingMargin > 0 ? operatingMargin : collRate - 10)),
                ],
                backgroundColor: 'rgba(16, 185, 129, 0.22)',
                borderColor: '#059669',
                borderWidth: 3,
                pointBackgroundColor: '#1d4ed8',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 2,
                pointRadius: 5,
            },
        ],
    };

    const arrearsBarPalettes: [string, string, string][] = [
        ['#34d399', '#059669', 'rgba(16, 185, 129, 0.85)'],
        ['#fbbf24', '#d97706', 'rgba(245, 158, 11, 0.85)'],
        ['#fb7185', '#e11d48', 'rgba(239, 68, 68, 0.85)'],
        ['#e11d48', '#881337', 'rgba(185, 28, 28, 0.85)'],
    ];

    const arrearsHistData = {
        labels: arrearsBrackets.map((b) => b.label),
        datasets: [
            {
                label: 'Tenants',
                data: arrearsBrackets.map((b) => b.count),
                backgroundColor: (ctx: any) => {
                    const [topColor, bottomColor, fallback] =
                        arrearsBarPalettes[ctx?.dataIndex ?? 0] || arrearsBarPalettes[0];
                    return makeVerticalGradient(topColor, bottomColor, fallback)(ctx);
                },
                borderRadius: 10,
                barPercentage: 0.62,
            },
        ],
    };

    if (loading) {
        return (
            <div className="space-y-4 animate-pulse">
                <div className="h-32 rounded-[24px] bg-white/80" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                        <div key={i} className="h-24 rounded-[20px] bg-white/80" />
                    ))}
                </div>
                <div className="h-32 rounded-[22px] bg-white/80" />
                <div className="h-72 rounded-[22px] bg-white/80" />
            </div>
        );
    }

    return (
        <div className="space-y-4 pb-10 font-sans text-slate-800">
            <KcbBuniNotificationToast />

            {/* ── 1. EXECUTIVE ESTATE SWITCHER & COMMAND HEADER (ENERGY AURORA STYLE) ── */}
            <div className="bg-white/90 backdrop-blur-xl border border-white rounded-[24px] p-4 shadow-[0_6px_28px_rgba(15,40,90,0.07)] space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div
                            className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shrink-0"
                            style={{
                                background: 'radial-gradient(circle at 32% 28%, #7dd3fc 0%, #2563eb 50%, #10b981 100%)',
                                boxShadow: '0 8px 20px -4px rgba(37,99,235,0.45), inset 0 2px 3px rgba(255,255,255,0.7)',
                            }}
                        >
                            <LuSparkles size={20} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                                    {getGreeting()} · {activeEstateObj ? activeEstateObj.location_name : 'All Rental Estates'}
                                </h1>
                                <LivePill
                                    online={activeTenantsCount > 0}
                                    label={`${activeTenantsCount}/${totalUnitsCount} Occupied`}
                                />
                            </div>
                            <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                                {locations.length} estates · {paidTodayCount} receipts today · {collRate}% collection rate ·{' '}
                                {mpesaAdoptionRate}% KCB / M-Pesa digital
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => router.push('/dashboard/payments')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.3)] hover:scale-[1.02] transition-all"
                            style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                        >
                            <LuPlus size={14} /> Log Payment
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowFiltersDeck((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                                showFiltersDeck || hasActiveFilters
                                    ? 'bg-blue-50 border-blue-300 text-blue-700'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            <LuFilter size={13} className="text-blue-600" />
                            <span>Search &amp; Filters</span>
                            {hasActiveFilters && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
                        </button>

                        <button
                            type="button"
                            onClick={() => loadData(scopedLocationId, true)}
                            disabled={refreshing}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black text-white shadow-[0_6px_16px_rgba(29,78,216,0.28)] hover:scale-[1.02] transition-all disabled:opacity-60"
                            style={{ background: 'linear-gradient(95deg, #1d4ed8 0%, #059669 100%)' }}
                        >
                            <LuRefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                            <span>{refreshing ? 'Syncing…' : 'Sync DB'}</span>
                        </button>
                    </div>
                </div>

                {/* Live Side-by-Side Top-2 Estate Switcher Cards */}
                {topTwoEstates.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {topTwoEstates.map((est, idx) => {
                            const isSelected = scopedLocationId === est.location_id;
                            const isFirst = idx === 0;
                            return (
                                <button
                                    key={est.location_id}
                                    type="button"
                                    onClick={() => scopeEstate(isSelected ? null : est.location_id)}
                                    className={`text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                                        isSelected
                                            ? isFirst
                                                ? 'border-emerald-400 bg-gradient-to-r from-emerald-50 to-teal-50 shadow-sm ring-1 ring-emerald-400/40'
                                                : 'border-blue-400 bg-gradient-to-r from-blue-50 to-cyan-50 shadow-sm ring-1 ring-blue-400/40'
                                            : isFirst
                                              ? 'border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/40 hover:border-emerald-400 shadow-sm'
                                              : 'border-blue-200/80 bg-gradient-to-r from-white to-blue-50/40 hover:border-blue-400 shadow-sm'
                                    }`}
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`w-2 h-2 rounded-full ${
                                                    est.occupied > 0
                                                        ? isFirst
                                                            ? 'bg-emerald-500'
                                                            : 'bg-blue-500'
                                                        : 'bg-slate-400'
                                                }`}
                                            />
                                            <span className="text-xs font-black text-slate-900 truncate">
                                                {est.location_name}
                                            </span>
                                            {isSelected ? (
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-white text-[9px] font-black ${
                                                        isFirst ? 'bg-emerald-600' : 'bg-blue-600'
                                                    }`}
                                                >
                                                    FILTERED
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[9px] font-bold">
                                                    #{idx + 1} Top Estate
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                                            {est.occupied} active tenants · Click to{' '}
                                            {isSelected ? 'show all estates' : 'scope dashboard'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-3 text-right shrink-0">
                                        <div>
                                            <p className="text-xs font-black text-slate-900">{est.efficiency}%</p>
                                            <p className="text-[9px] text-slate-400 font-bold uppercase">Rate</p>
                                        </div>
                                        <div>
                                            <p
                                                className={`text-xs font-black font-mono ${
                                                    isFirst ? 'text-emerald-700' : 'text-blue-700'
                                                }`}
                                            >
                                                {fmtShort(est.collectedRent)}
                                            </p>
                                            <p className="text-[9px] text-slate-400 font-bold uppercase">Collected</p>
                                        </div>
                                        <div>
                                            <p className="text-xs font-black text-rose-600 font-mono">
                                                {fmtShort(est.overdueDebt)}
                                            </p>
                                            <p className="text-[9px] text-slate-400 font-bold uppercase">Arrears</p>
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Expandable Omni-Search & Granular Telemetry Filter Deck (Executive Aurora Controls) */}
                {(showFiltersDeck || hasActiveFilters) && (
                    <div className="pt-3.5 border-t border-slate-100/90 space-y-3">
                        <div className="flex items-center gap-2.5 flex-wrap xl:flex-nowrap">
                            <div className="relative flex-1 min-w-[230px]" ref={searchRef}>
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex items-center justify-center shadow-sm pointer-events-none">
                                    <LuSearch size={12} />
                                </span>
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => {
                                        setSearchQuery(e.target.value);
                                        setGridPage(1);
                                        setOverduePage(1);
                                    }}
                                    onKeyDown={handleSearchKeyDown}
                                    onFocus={() => {
                                        if (searchQuery.trim() && searchResults.length > 0) setShowSearchDropdown(true);
                                    }}
                                    placeholder="Search tenant name, unit number, phone, estate..."
                                    className="w-full pl-10 pr-8 py-2 bg-white border border-blue-200/80 rounded-xl text-xs font-bold text-slate-800 placeholder-slate-400 shadow-sm focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchQuery('');
                                            setShowSearchDropdown(false);
                                        }}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200/70 text-slate-500 hover:text-slate-800 flex items-center justify-center"
                                    >
                                        <LuX size={11} />
                                    </button>
                                )}

                                {showSearchDropdown && searchResults.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                                        <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                                            <span className="font-bold text-slate-600">{searchResults.length} Matches</span>
                                            <span className="text-[10px] text-slate-400">↑↓ Enter</span>
                                        </div>
                                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                                            {searchResults.map((t, i) => (
                                                <button
                                                    type="button"
                                                    key={t.tenant_id}
                                                    onClick={() => {
                                                        setSearchQuery(t.tenant_name);
                                                        setShowSearchDropdown(false);
                                                    }}
                                                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition ${
                                                        highlightedIndex === i ? 'bg-blue-50' : 'hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                                                        {t.tenant_name?.charAt(0)?.toUpperCase()}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-bold text-slate-900 truncate">{t.tenant_name}</p>
                                                        <p className="text-[10.5px] text-slate-400 truncate">
                                                            {t.arms_units?.unit_name || '-'} · {t.arms_locations?.location_name || '-'}
                                                        </p>
                                                    </div>
                                                    <p
                                                        className={`text-xs font-black font-mono ${
                                                            (t.balance || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                                                        }`}
                                                    >
                                                        {(t.balance || 0) > 0 ? fmtKES(t.balance) : '✅ Paid Up'}
                                                    </p>
                                                </button>
                                            ))}
                                        </div>
                                        <div className="px-4 py-2 bg-[#f8faff] border-t border-slate-100 text-[10px] font-bold text-blue-700 flex items-center justify-between">
                                            <span>Need receipts, KCB STK IDs, penalties, or rooms?</span>
                                            <span className="font-mono font-black bg-white px-2 py-0.5 rounded border border-blue-200">
                                                Press Ctrl + K
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* AuroraSelect Estate Selector */}
                            <div className="w-full sm:w-48">
                                <AuroraSelect
                                    value={filterLocation}
                                    onChange={(val) => {
                                        setFilterLocation(val);
                                        setGridPage(1);
                                        setOverduePage(1);
                                    }}
                                    options={[
                                        {
                                            value: '',
                                            label: `All Estates (${locations.length})`,
                                            badge: `${locations.length}`,
                                            badgeTone: 'emerald',
                                        },
                                        ...locations.map((l) => ({
                                            value: String(l.location_id),
                                            label: l.location_name,
                                        })),
                                    ]}
                                    accentColor="emerald"
                                    icon={<LuBuilding2 size={13} />}
                                    iconBgClass="bg-emerald-100 text-emerald-700"
                                />
                            </div>

                            {/* AuroraSelect Folio Status Selector */}
                            <div className="w-full sm:w-44">
                                <AuroraSelect
                                    value={filterStatusLevel}
                                    onChange={(val) => {
                                        setFilterStatusLevel(val);
                                        setGridPage(1);
                                    }}
                                    options={[
                                        { value: 'all', label: 'All Folio Statuses' },
                                        { value: 'unpaid', label: 'Unpaid / Overdue', badge: 'Due', badgeTone: 'rose' },
                                        { value: 'paid', label: 'Fully Paid', badge: 'Clear', badgeTone: 'emerald' },
                                        { value: 'partial', label: 'Partial Settlement', badge: 'Part', badgeTone: 'amber' },
                                    ]}
                                    accentColor="indigo"
                                    searchable={false}
                                    icon={<LuCircleCheck size={13} />}
                                    iconBgClass="bg-indigo-100 text-indigo-700"
                                />
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowAdvancedFilters((f) => !f)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl text-xs font-black border transition-all ${
                                    showAdvancedFilters
                                        ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white border-transparent shadow-md'
                                        : 'bg-[#f8faff] border-blue-200/80 text-slate-700 hover:border-blue-400'
                                }`}
                            >
                                <LuSlidersHorizontal size={13} />
                                <span>Dates &amp; Debt</span>
                            </button>

                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="inline-flex items-center gap-1 px-3 py-2.5 rounded-2xl text-xs font-black text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
                                >
                                    <LuX size={12} /> Reset All
                                </button>
                            )}
                        </div>

                        {showAdvancedFilters && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-slate-100">
                                <div className="bg-[#f8faff] border border-slate-200/90 rounded-2xl px-3 py-2">
                                    <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-600 mb-1">
                                        <LuCalendar size={11} /> Billed From
                                    </label>
                                    <input
                                        type="date"
                                        value={filterDateFrom}
                                        onChange={(e) => {
                                            setFilterDateFrom(e.target.value);
                                            setGridPage(1);
                                        }}
                                        className="w-full bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                                    />
                                </div>
                                <div className="bg-[#f8faff] border border-slate-200/90 rounded-2xl px-3 py-2">
                                    <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-600 mb-1">
                                        <LuCalendar size={11} /> Billed To
                                    </label>
                                    <input
                                        type="date"
                                        value={filterDateTo}
                                        onChange={(e) => {
                                            setFilterDateTo(e.target.value);
                                            setGridPage(1);
                                        }}
                                        className="w-full bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <AuroraSelect
                                        value={filterArrears}
                                        onChange={(val) => {
                                            setFilterArrears(val);
                                            setGridPage(1);
                                        }}
                                        options={[
                                            { value: '', label: 'All Debt Brackets' },
                                            { value: 'below5k', label: 'Under KES 5,000' },
                                            { value: '5kto10k', label: 'KES 5,000 – 10,000' },
                                            { value: 'above10k', label: 'Over KES 10,000' },
                                        ]}
                                        accentColor="indigo"
                                        searchable={false}
                                        icon={<LuShieldAlert size={12} />}
                                        iconBgClass="bg-rose-100 text-rose-700"
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ── 2. FIRST ROW: 4 ULTRA-PREMIUM 3D-ORB HERO CARDS ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuWallet size={20} />}
                    value={fmtKES(stats?.monthlyCollected || 0)}
                    label="Monthly Rent Collected"
                    sublabel={`Today: ${fmtShort(paidTodayAmount)} (${paidTodayCount} receipts)`}
                    badge={`▲ ${collRate}% Rate`}
                    trendSeries={trendPoints.map((p) => p.collected)}
                    href="/dashboard/payments"
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuSmartphone size={20} />}
                    value={fmtKES(totalMpesa)}
                    label="KCB & M-Pesa (12-Mo)"
                    sublabel={`Cash ${fmtShort(totalCash)} · Automated Paybill`}
                    badge={`▲ ${mpesaAdoptionRate}% Digital`}
                    trendSeries={trendPoints.map((p) => p.mpesaCollected)}
                    href="/dashboard/kcb-transactions"
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuTrendingUp size={20} />}
                    value={fmtKES(stats?.maxExpectedRevenue || 0)}
                    label="Portfolio Valuation"
                    sublabel={`Billed ${fmtShort(stats?.monthlyBilled || 0)} · RevPAU ${fmtShort(revPau)}`}
                    badge={`${momChange >= 0 ? '+' : ''}${momChange}% MoM`}
                    trendSeries={trendPoints.map((p) => p.billed)}
                    href="/dashboard/billing"
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuUsers size={20} />}
                    value={`${activeTenantsCount} / ${totalUnitsCount}`}
                    label="Active Tenants & Units"
                    sublabel={`${vacantUnitsCount} vacant ready · +${tenantsNewToday} today`}
                    badge={`${occupancyRate}% Occupied`}
                    trendSeries={trendPoints.map((p) => p.rate)}
                    href="/dashboard/tenants"
                />
            </div>

            {/* ── 3. SECOND ROW: 4 EXECUTIVE TREASURY & ARREARS 3D-ORB CARDS ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="rose"
                    icon={<LuShieldAlert size={20} />}
                    value={fmtKES(totalArrearsFromCalc)}
                    label="Outstanding Arrears"
                    sublabel={`${filteredOverdue.length} debtors · Vacancy loss ${fmtShort(dailyVacancyLoss)}/d`}
                    badge={`${filteredOverdue.length} Due`}
                    pulse={totalArrearsFromCalc > 0}
                    trendSeries={trendPoints.map((p) => p.unpaid)}
                    href="/dashboard/unpaid"
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuLandmark size={20} />}
                    value={fmtKES(netMonthProfit)}
                    label="Net Surplus (This Month)"
                    sublabel={`Inflow ${fmtShort(netMonthCollected)} − OpEx ${fmtShort(netMonthExpenses)}`}
                    badge={`Margin ${operatingMargin}%`}
                    trendSeries={[
                        netRevenue?.today?.net || 0,
                        netRevenue?.week?.net || 0,
                        netRevenue?.month?.net || 0,
                        netRevenue?.year?.net || 0,
                    ]}
                    href="/dashboard/expenses"
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuCreditCard size={20} />}
                    value={fmtKES(kcbSummary.totalAmount)}
                    label="KCB Buni Tills Confirmed"
                    sublabel={`${kcbSummary.tillCount} configured till${kcbSummary.tillCount !== 1 ? 's' : ''} · ${kcbSummary.txnCount} settled`}
                    badge="Buni Live"
                    href="/dashboard/kcb-transactions"
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuZap size={20} />}
                    value={fmtKES(totalPenaltiesFromCalc)}
                    label="Late Penalties & Pace"
                    sublabel={`Pace ${fmtShort(dailyCollectionPace)}/day · Total owed ${fmtShort(totalOwedFromCalc)}`}
                    badge="10% After 5th"
                    href="/dashboard/penalties"
                />
            </div>

            {/* ── 4. EXECUTIVE 3D-ORB QUICK COMMAND LAUNCHPAD (14 MODULES) ── */}
            <UltraCommandLaunchpad
                metrics={{
                    monthlyCollected: stats?.monthlyCollected || 0,
                    monthlyBilled: stats?.monthlyBilled || 0,
                    paidTodayCount,
                    activeTenants: activeTenantsCount,
                    tenantsNewToday,
                    collectionRate: collRate,
                    totalUnits: totalUnitsCount,
                    vacantUnits: vacantUnitsCount,
                    locationsCount: locations.length,
                    kcbTillTotal: kcbSummary.totalAmount,
                    kcbTillCount: kcbSummary.tillCount,
                    mpesaAdoptionRate,
                    overdueCount: filteredOverdue.length,
                    totalArrears: totalArrearsFromCalc,
                    totalPenalties: totalPenaltiesFromCalc,
                }}
            />

            {/* ── 5. 3 COMPACT HEALTH, BILLING CYCLE & LIVE COLLECTION FEED CARDS ── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="bg-white/90 backdrop-blur-xl border border-white/95 rounded-[20px] px-4 py-3 shadow-[0_4px_20px_rgba(20,50,120,0.05)] flex items-center gap-3.5 min-h-[76px]">
                    <div className="relative w-11 h-11 flex-shrink-0">
                        <svg viewBox="0 0 36 36" className="w-11 h-11 -rotate-90">
                            <circle cx="18" cy="18" r="15" fill="none" stroke="#eef2f6" strokeWidth="3" />
                            <circle
                                cx="18"
                                cy="18"
                                r="15"
                                fill="none"
                                stroke={healthColor}
                                strokeWidth="3"
                                strokeDasharray={`${healthScore} 100`}
                                strokeLinecap="round"
                            />
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center">
                            <span className="text-[11px] font-black" style={{ color: healthColor }}>
                                {healthScore}%
                            </span>
                        </div>
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-black text-slate-800 tracking-tight">Portfolio Health Score</p>
                            <span
                                className="text-[9px] font-black px-2 py-0.5 rounded-full"
                                style={{
                                    background: healthScore >= 75 ? '#d1fae5' : '#fef3c7',
                                    color: healthScore >= 75 ? '#065f46' : '#92400e',
                                }}
                            >
                                {healthLabel}
                            </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
                            {occupancyRate}% occupied · {collRate}% collection rate
                        </p>
                    </div>
                </div>

                <div className="bg-white/90 backdrop-blur-xl border border-white/95 rounded-[20px] px-4 py-3 shadow-[0_4px_20px_rgba(20,50,120,0.05)] flex flex-col justify-center min-h-[76px]">
                    <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-1.5">
                            <LuCalendar size={13} className="text-blue-600" />
                            <p className="text-xs font-black text-slate-800 tracking-tight">
                                {now.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}
                            </p>
                        </div>
                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50/80 px-2 py-0.5 rounded-full border border-blue-100">
                            {daysRemaining} days left
                        </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                            className="h-full rounded-full"
                            style={{
                                width: `${monthPct}%`,
                                background: 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                            }}
                        />
                    </div>
                    <div className="flex items-center justify-between mt-1 text-[9px] text-slate-400 font-semibold">
                        <span>Monthly billing &amp; rent cycle</span>
                        <span>{monthPct}%</span>
                    </div>
                </div>

                <div className="bg-white/90 backdrop-blur-xl border border-white/95 rounded-[20px] px-4 py-3 shadow-[0_4px_20px_rgba(20,50,120,0.05)] flex flex-col justify-center min-h-[76px] overflow-hidden">
                    <div className="flex items-center gap-2 mb-1.5">
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                        </span>
                        <p className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">
                            Live Collection Feed
                        </p>
                    </div>
                    <p className="text-[11px] text-slate-700 font-semibold truncate">
                        {latestPayment
                            ? `Latest: ${latestPayment.arms_tenants?.tenant_name || 'Tenant'} · ${fmtKES(
                                  latestPayment.amount
                              )} (${latestPayment.payment_method || 'Payment'})`
                            : 'All KCB Buni STK & tenant payment channels online'}
                    </p>
                </div>
            </div>

            {/* ── 5b. PREDICTIVE CASHFLOW & RISK INTELLIGENCE STRIP ── */}
            <ExecutiveIntelligenceStrip
                monthlyCollected={stats?.monthlyCollected || 0}
                monthlyBilled={stats?.monthlyBilled || 0}
                currentDay={currentDay}
                daysInMonth={daysInMonth}
                criticalTenantsCount={filteredOverdue.filter((t: any) => (t.monthsOwed || 0) >= 2).length}
                criticalDebtSum={filteredOverdue
                    .filter((t: any) => (t.monthsOwed || 0) >= 2)
                    .reduce((s: number, t: any) => s + (Number(t.totalOwed) || 0), 0)}
                vacantUnitsCount={vacantUnitsCount}
                vacancyOpportunityLoss={vacancyOpportunityLoss}
                operatingMargin={operatingMargin}
                mpesaAdoptionRate={mpesaAdoptionRate}
            />

            {/* ── 6. PILL TAB NAVIGATION ── */}
            <div className="bg-white/90 backdrop-blur-xl border border-white/95 rounded-[24px] p-1.5 shadow-[0_4px_24px_rgba(20,50,120,0.06)] flex items-center gap-1.5 overflow-x-auto">
                {[
                    { key: 'overview', label: 'Full Command + Analysis', emoji: '🏢' },
                    { key: 'kcb', label: 'KCB Buni Tills & M-Pesa', emoji: '💳' },
                    { key: 'arrears', label: 'Arrears & Risk Watchlist', emoji: '⚠️' },
                    { key: 'billing', label: 'Master Billing Ledger', emoji: '🧾' },
                    { key: 'finance', label: 'Net P&L & Property Matrix', emoji: '💹' },
                ].map((t) => {
                    const isAct = activeTab === t.key;
                    return (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => setActiveTab(t.key as DashboardTab)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-black transition-all flex-shrink-0 ${
                                isAct
                                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-[0_4px_16px_rgba(37,99,235,0.4)] scale-[1.02]'
                                    : 'text-slate-600 hover:text-blue-600 hover:bg-blue-50/60 font-bold'
                            }`}
                        >
                            <span className="text-sm">{t.emoji}</span>
                            <span>{t.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* ── OVERVIEW & DOMAIN VIEWS ── */}
            {(activeTab === 'overview' || activeTab === 'finance') && (
                <>
                    {/* Middle Spline + Donut + 4 Circular Telemetry Gauges */}
                    <UltraMiddleRentalSection
                        monthlyCollected={stats?.monthlyCollected || 0}
                        monthlyBilled={stats?.monthlyBilled || 0}
                        totalMpesa={totalMpesa}
                        totalCash={totalCash}
                        totalOther={totalOther}
                        mpesaAdoptionRate={mpesaAdoptionRate}
                        occupancyRate={occupancyRate}
                        collectionRate={collRate}
                        operatingMargin={operatingMargin}
                        occupiedLabel={`${activeTenantsCount}/${totalUnitsCount} units`}
                        collectionLabel={`${fmtShort(stats?.monthlyCollected || 0)} collected`}
                        locationsCount={locations.length}
                        trendPoints={trendPoints}
                        periodLabel={now.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}
                    />

                    {/* Net Revenue Horizons Strip (Executive 3D-Orb Pearl-Aurora Cards) */}
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                        <div
                            className="px-5 py-3.5 text-white flex items-center justify-between flex-wrap gap-2"
                            style={{ background: 'linear-gradient(115deg, #065f46 0%, #0f172a 48%, #1d4ed8 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shadow-inner">
                                    <LuLandmark size={18} />
                                </div>
                                <div>
                                    <h2 className="text-sm font-black tracking-tight text-white">
                                        Net Operating Inflow Ledger (Collected Rent − Expenses)
                                    </h2>
                                    <p className="text-[11px] text-blue-200/90 font-medium">
                                        Real-time net yields across four operational horizons · Pace {fmtKES(dailyCollectionPace)}/day
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/reports')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-black text-white bg-white/15 hover:bg-white/25 border border-white/25 transition"
                            >
                                <span>Detailed Statement</span> <LuChevronRight size={13} />
                            </button>
                        </div>

                        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                            {[
                                {
                                    period: 'Today',
                                    tag: '24H Pulse',
                                    icon: LuZap,
                                    data: netRevenue?.today,
                                    accentGradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                                    orbGlow: 'radial-gradient(circle, rgba(16,185,129,0.22) 0%, rgba(16,185,129,0) 70%)',
                                    barGradient: 'linear-gradient(90deg, #059669 0%, #34d399 100%)',
                                    tintBorder: '#a7f3d0',
                                    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                                },
                                {
                                    period: 'This Week',
                                    tag: '7D Window',
                                    icon: LuActivity,
                                    data: netRevenue?.week,
                                    accentGradient: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%)',
                                    orbGlow: 'radial-gradient(circle, rgba(59,130,246,0.22) 0%, rgba(59,130,246,0) 70%)',
                                    barGradient: 'linear-gradient(90deg, #1d4ed8 0%, #60a5fa 100%)',
                                    tintBorder: '#bfdbfe',
                                    badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
                                },
                                {
                                    period: 'This Month',
                                    tag: 'Billing Cycle',
                                    icon: LuCalendar,
                                    data: netRevenue?.month,
                                    accentGradient: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
                                    orbGlow: 'radial-gradient(circle, rgba(139,92,246,0.22) 0%, rgba(139,92,246,0) 70%)',
                                    barGradient: 'linear-gradient(90deg, #6d28d9 0%, #a78bfa 100%)',
                                    tintBorder: '#ddd6fe',
                                    badgeBg: 'bg-violet-50 text-violet-700 border-violet-200',
                                },
                                {
                                    period: 'This Year (YTD)',
                                    tag: 'Annual Treasury',
                                    icon: LuAward,
                                    data: netRevenue?.year,
                                    accentGradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                                    orbGlow: 'radial-gradient(circle, rgba(245,158,11,0.24) 0%, rgba(245,158,11,0) 70%)',
                                    barGradient: 'linear-gradient(90deg, #d97706 0%, #fbbf24 100%)',
                                    tintBorder: '#fde68a',
                                    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
                                },
                            ].map((item, i) => {
                                const Icon = item.icon;
                                const netVal = item.data?.net || 0;
                                const collVal = item.data?.collected || 0;
                                const expVal = item.data?.expenses || 0;
                                const marginPct = collVal > 0 ? Math.max(0, Math.min(100, Math.round((netVal / collVal) * 100))) : netVal > 0 ? 100 : 0;
                                return (
                                    <div
                                        key={i}
                                        className="relative overflow-hidden rounded-[22px] bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,90,0.12)]"
                                        style={{
                                            border: `1.5px solid ${item.tintBorder}`,
                                            boxShadow: '0 4px 18px rgba(15,40,90,0.06), inset 0 1px 0 rgba(255,255,255,0.9)',
                                        }}
                                    >
                                        {/* Top left-to-right Aurora hairline accent */}
                                        <div className="h-1 w-full rounded-full mb-3" style={{ background: item.accentGradient }} />

                                        {/* Floating 3D glow orb top-right */}
                                        <div
                                            className="absolute -top-6 -right-6 w-28 h-28 rounded-full pointer-events-none"
                                            style={{ background: item.orbGlow }}
                                        />

                                        <div className="relative flex items-center justify-between gap-2 mb-2.5">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div
                                                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shadow-sm shrink-0"
                                                    style={{ background: item.accentGradient }}
                                                >
                                                    <Icon size={15} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-800 truncate">
                                                        {item.period}
                                                    </p>
                                                    <p className="text-[9.5px] font-bold text-slate-400">{item.tag}</p>
                                                </div>
                                            </div>
                                            <span
                                                className={`inline-flex items-center gap-1 text-[9.5px] font-black px-2.5 py-0.5 rounded-full border shrink-0 ${
                                                    netVal >= 0 ? item.badgeBg : 'bg-rose-50 text-rose-700 border-rose-200'
                                                }`}
                                            >
                                                {netVal >= 0 ? <LuTrendingUp size={10} /> : <LuTrendingDown size={10} />}
                                                {netVal >= 0 ? 'Surplus' : 'Deficit'}
                                            </span>
                                        </div>

                                        <p className={`relative text-xl font-black font-mono tracking-tight ${netVal >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                                            {fmtKES(netVal)}
                                        </p>

                                        {/* Net Efficiency Margin Bar */}
                                        <div className="relative mt-2.5 mb-2.5">
                                            <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-500 mb-1">
                                                <span>Net Retention</span>
                                                <span className="font-black text-slate-700">{marginPct}%</span>
                                            </div>
                                            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                                <div className="h-full rounded-full" style={{ width: `${marginPct}%`, background: item.barGradient }} />
                                            </div>
                                        </div>

                                        <div className="relative grid grid-cols-2 gap-1.5 text-[10.5px]">
                                            <div className="rounded-xl px-2.5 py-1.5 bg-emerald-50/75 border border-emerald-100">
                                                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Inflow</span>
                                                <b className="font-mono font-black text-emerald-800 truncate block">{fmtKES(collVal)}</b>
                                            </div>
                                            <div className="rounded-xl px-2.5 py-1.5 bg-rose-50/75 border border-rose-100 text-right">
                                                <span className="block text-[9px] font-bold text-rose-600 uppercase">OpEx</span>
                                                <b className="font-mono font-black text-rose-700 truncate block">{fmtKES(expVal)}</b>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}

            {/* KCB BUNI TILLS PERFORMANCE & IMAGE-2 M-PESA / KCB UNLINKED C2B QUEUE */}
            {(activeTab === 'overview' || activeTab === 'kcb') && (
                <div className="space-y-4">
                    <KcbTillsDashPanel allTenants={allTenants} onSummary={setKcbSummary} />
                    <C2BUnlinkedFeedCard
                        locationId={scopedLocationId}
                        onActionComplete={() => loadData(scopedLocationId, true)}
                    />
                </div>
            )}

            {/* REVENUE BAR CHART + PAYMENT CHANNEL MIX DONUT + OCCUPANCY RADIAL RING */}
            {(activeTab === 'overview' || activeTab === 'kcb') && (
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3.5">
                    <div className="lg:col-span-2 bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #2563eb, #06b6d4, #10b981)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-3 border-b border-slate-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 55%, #ecfdf5 100%)' }}
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0"
                                    style={{
                                        background: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #2563eb 52%, #1d4ed8 100%)',
                                        boxShadow: '0 6px 14px -3px rgba(37,99,235,0.45), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                                    }}
                                >
                                    <LuChartBar size={14} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-black tracking-tight text-slate-900 truncate">
                                        Rent Collected vs KCB / M-Pesa Digital
                                    </p>
                                    <p className="text-[10px] text-slate-500 font-medium truncate">
                                        Monthly settlements &amp; instant digital mix
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/dashboard/kcb-transactions"
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10.5px] font-black text-white shadow-sm shrink-0 hover:scale-[1.02] transition"
                                style={{ background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)' }}
                            >
                                <span>KCB Ledger</span>
                                <LuChevronRight size={11} />
                            </Link>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-2 mb-2 text-[10px] flex-wrap">
                                <div className="flex items-center gap-4">
                                    <span className="flex items-center gap-1.5 font-extrabold text-slate-700">
                                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> Total Collected
                                    </span>
                                    <span className="flex items-center gap-1.5 font-extrabold text-slate-700">
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> KCB / M-Pesa
                                    </span>
                                </div>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-black">
                                    {mpesaAdoptionRate}% Digital
                                </span>
                            </div>
                            <RevenueBreakdownBarChart data={trendPoints} />
                        </div>
                    </div>

                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col justify-between">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #10b981, #06b6d4, #3b82f6)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 55%, #eff6ff 100%)' }}
                        >
                            <div>
                                <p className="text-xs font-black tracking-tight text-slate-900">Channel Mix</p>
                                <p className="text-[10px] text-slate-500 font-medium">12-mo volume split</p>
                            </div>
                            <Link
                                href="/dashboard/analytics"
                                className="px-2.5 py-1 rounded-full text-[10px] font-black text-white shadow-sm inline-flex items-center gap-0.5 hover:scale-[1.02] transition"
                                style={{ background: 'linear-gradient(135deg, #059669 0%, #0ea5e9 100%)' }}
                            >
                                Details <LuChevronRight size={10} />
                            </Link>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between">
                            <ChannelDonutWidget
                                segments={[
                                    { label: 'KCB / M-Pesa', value: totalMpesa, color: '#10b981' },
                                    { label: 'Cash', value: totalCash, color: '#3b82f6' },
                                    { label: 'Other / Bank', value: totalOther, color: '#f59e0b' },
                                ]}
                                totalLabel={fmtShort(totalMpesa + totalCash + totalOther)}
                            />
                            <div className="grid grid-cols-3 gap-1.5 text-center pt-2.5 mt-2 border-t border-slate-100">
                                <div className="rounded-xl py-1.5 bg-emerald-50 border border-emerald-100">
                                    <p className="text-xs font-black text-emerald-700">{locations.length}</p>
                                    <p className="text-[9px] font-bold text-slate-500">Estates</p>
                                </div>
                                <div className="rounded-xl py-1.5 bg-blue-50 border border-blue-100">
                                    <p className="text-xs font-black text-blue-700">{totalUnitsCount}</p>
                                    <p className="text-[9px] font-bold text-slate-500">Units</p>
                                </div>
                                <div className="rounded-xl py-1.5 bg-amber-50 border border-amber-100">
                                    <p className="text-xs font-black text-amber-700">{activeTenantsCount}</p>
                                    <p className="text-[9px] font-bold text-slate-500">Tenants</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col justify-between">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #2563eb, #06b6d4, #10b981)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 55%, #ecfeff 100%)' }}
                        >
                            <div>
                                <p className="text-xs font-black tracking-tight text-slate-900">Unit Occupancy</p>
                                <p className="text-[10px] text-slate-500 font-medium">Portfolio capacity</p>
                            </div>
                            <Link
                                href="/dashboard/units"
                                className="px-2.5 py-1 rounded-full text-[10px] font-black text-white shadow-sm inline-flex items-center gap-0.5 hover:scale-[1.02] transition"
                                style={{ background: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)' }}
                            >
                                Units <LuChevronRight size={10} />
                            </Link>
                        </div>

                        <div className="p-4 flex-1 flex flex-col items-center justify-between gap-2">
                            <div className="relative w-28 h-28 flex items-center justify-center">
                                <svg viewBox="0 0 100 100" className="w-28 h-28 -rotate-90">
                                    <defs>
                                        <linearGradient id="occGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stopColor="#10b981" />
                                            <stop offset="100%" stopColor="#2563eb" />
                                        </linearGradient>
                                    </defs>
                                    <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" strokeWidth="10" />
                                    <circle
                                        cx="50"
                                        cy="50"
                                        r="40"
                                        fill="none"
                                        stroke="url(#occGrad)"
                                        strokeWidth="10"
                                        strokeDasharray={`${Math.round((occupancyRate / 100) * 251.2)} 251.2`}
                                        strokeLinecap="round"
                                    />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                                    <span className="text-xl font-black text-slate-900 leading-none">{occupancyRate}%</span>
                                    <span className="text-[9.5px] font-bold text-slate-400 uppercase mt-1">Occupied</span>
                                </div>
                            </div>

                            <div className="w-full space-y-1.5 text-[11px]">
                                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-emerald-50/80 border border-emerald-100">
                                    <span className="font-bold text-emerald-800">Active Occupied</span>
                                    <b className="font-black text-emerald-700">{activeTenantsCount} units</b>
                                </div>
                                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-rose-50/80 border border-rose-100">
                                    <span className="font-bold text-rose-800">Vacant Opportunity</span>
                                    <b className="font-black text-rose-700">{vacantUnitsCount} ({fmtShort(dailyVacancyLoss)}/d)</b>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* CHART.JS DEEP VISUAL ANALYTICS HUB */}
            {(activeTab === 'overview' || activeTab === 'finance') && (
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                    <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #3b82f6, #8b5cf6, #10b981)' }} />
                    <div
                        className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 flex-wrap gap-3"
                        style={{ background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 52%, #faf5ff 100%)' }}
                    >
                        <div className="flex items-center gap-3">
                            <div
                                className="w-10 h-10 rounded-2xl text-white flex items-center justify-center shrink-0"
                                style={{
                                    background: 'radial-gradient(circle at 32% 28%, #a5b4fc 0%, #6366f1 52%, #4338ca 100%)',
                                    boxShadow: '0 8px 18px -4px rgba(79,70,229,0.48), inset 0 2px 3px rgba(255,255,255,0.7)',
                                }}
                            >
                                <LuChartLine size={19} />
                            </div>
                            <div>
                                <h2 className="text-sm font-black tracking-tight text-slate-900">
                                    12-Month Visual Analytical Trajectory
                                </h2>
                                <p className="text-[11px] text-slate-500 font-medium">
                                    Historical invoicing vs collections, payment channels, and 5-pillar portfolio radar
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 shadow-sm flex-wrap">
                            {[
                                { key: 'revenue', label: 'Invoiced vs Collected' },
                                { key: 'cashmpesa', label: 'Cash vs KCB STK' },
                                { key: 'rate', label: 'Rate % & Arrears' },
                                { key: 'radar', label: 'Health Radar' },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => setChartTab(tab.key as any)}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all ${
                                        chartTab === tab.key
                                            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* 4-KPI Trajectory Ribbon Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-5 pt-4">
                        <div className="rounded-2xl p-3 bg-gradient-to-br from-blue-50 to-indigo-50/70 border border-blue-200/80">
                            <p className="text-[10px] font-black uppercase tracking-wider text-blue-700">12-Mo Billed</p>
                            <p className="text-sm font-black font-mono text-slate-900 mt-0.5">{fmtKES(total12MoBilled)}</p>
                        </div>
                        <div className="rounded-2xl p-3 bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200/80">
                            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">12-Mo Collected</p>
                            <p className="text-sm font-black font-mono text-emerald-700 mt-0.5">{fmtKES(total12MoCollected)}</p>
                        </div>
                        <div className="rounded-2xl p-3 bg-gradient-to-br from-violet-50 to-purple-50/70 border border-violet-200/80">
                            <p className="text-[10px] font-black uppercase tracking-wider text-violet-700">Avg Recovery Rate</p>
                            <p className="text-sm font-black font-mono text-violet-700 mt-0.5">{avg12MoRate}% Monthly Avg</p>
                        </div>
                        <div className="rounded-2xl p-3 bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/80">
                            <p className="text-[10px] font-black uppercase tracking-wider text-amber-800">Peak Month</p>
                            <p className="text-sm font-black font-mono text-slate-900 mt-0.5 truncate">
                                {peak12Mo ? `${peak12Mo.label} · ${fmtShort(peak12Mo.collected)}` : '—'}
                            </p>
                        </div>
                    </div>

                    <div className="p-5">
                        <div className="rounded-2xl bg-[#f8fbff] border border-slate-200/70 p-4" style={{ height: 320 }}>
                            {chartTab === 'revenue' && (
                                <Line
                                    data={revenueLineData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: {
                                            legend: {
                                                position: 'top',
                                                labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11, weight: 'bold' as const } },
                                            },
                                            tooltip: commonTooltip,
                                        },
                                        scales: commonScales,
                                    }}
                                />
                            )}
                            {chartTab === 'cashmpesa' && (
                                <Bar
                                    data={cashMpesaData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: {
                                            legend: {
                                                position: 'top',
                                                labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11, weight: 'bold' as const } },
                                            },
                                            tooltip: commonTooltip,
                                        },
                                        scales: {
                                            ...commonScales,
                                            x: { ...commonScales.x, stacked: true },
                                            y: { ...commonScales.y, stacked: true },
                                        },
                                    }}
                                />
                            )}
                            {chartTab === 'rate' && (
                                <Line
                                    data={rateLineData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: {
                                            legend: {
                                                position: 'top',
                                                labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11, weight: 'bold' as const } },
                                            },
                                            tooltip: commonTooltip,
                                        },
                                        scales: {
                                            y: {
                                                beginAtZero: true,
                                                max: 100,
                                                grid: { color: 'rgba(148, 163, 184, 0.16)' },
                                                ticks: { callback: (v: any) => `${v}%`, font: { size: 11, weight: 'bold' as const }, color: '#64748b' },
                                            },
                                            y1: {
                                                position: 'right' as const,
                                                beginAtZero: true,
                                                grid: { display: false },
                                                ticks: { callback: (v: any) => `${(v / 1000).toFixed(0)}K`, font: { size: 11, weight: 'bold' as const }, color: '#64748b' },
                                            },
                                            x: { grid: { display: false }, ticks: { font: { size: 11, weight: 'bold' as const }, color: '#64748b' } },
                                        },
                                    }}
                                />
                            )}
                            {chartTab === 'radar' && (
                                <Radar
                                    data={radarData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: { legend: { display: false } },
                                        scales: { r: { beginAtZero: true, max: 100 } },
                                    }}
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* PROPERTY PORTFOLIO MATRIX (10 / PAGE PAGINATED) */}
            {(activeTab === 'overview' || activeTab === 'finance') && (
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                    <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #10b981, #0ea5e9, #3b82f6)' }} />
                    <div
                        className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 flex-wrap gap-2"
                        style={{ background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 55%, #eff6ff 100%)' }}
                    >
                        <div className="flex items-center gap-3">
                            <div
                                className="w-10 h-10 rounded-2xl text-white flex items-center justify-center shrink-0"
                                style={{
                                    background: 'radial-gradient(circle at 32% 28%, #86efac 0%, #10b981 50%, #059669 100%)',
                                    boxShadow: '0 8px 18px -4px rgba(16,185,129,0.48), inset 0 2px 3px rgba(255,255,255,0.7)',
                                }}
                            >
                                <LuMapPin size={17} />
                            </div>
                            <div>
                                <h3 className="text-sm font-black text-slate-900">Property Portfolio Performance Matrix</h3>
                                <p className="text-[11px] text-slate-500 font-medium">
                                    Live occupancy, current-month rent expectations, realized collections &amp; arrears ({estateSummaries.length} estates)
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => router.push('/dashboard/locations')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-black text-white shadow-sm hover:scale-[1.02] transition"
                            style={{ background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)' }}
                        >
                            <span>Configure Estates</span>
                            <LuChevronRight size={13} />
                        </button>
                    </div>

                    {estateSummaries.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8">No estates configured yet</p>
                    ) : (
                        <>
                            <div className="overflow-x-auto p-4">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider text-[10px] font-extrabold bg-[#f8faff]">
                                            <th className="text-center py-2.5 px-2.5 w-10">#</th>
                                            <th className="text-left py-2.5 px-3">Estate / Location</th>
                                            <th className="text-center py-2.5 px-3">Active Tenants</th>
                                            <th className="text-right py-2.5 px-3">Billed Rent</th>
                                            <th className="text-right py-2.5 px-3">Collected</th>
                                            <th className="text-right py-2.5 px-3">Arrears</th>
                                            <th className="text-center py-2.5 px-3">Rate</th>
                                            <th className="text-center py-2.5 px-3">Scope</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paginatedEstates.map((loc, idx) => {
                                            const isCurrentFilter = scopedLocationId === loc.location_id;
                                            const rowNum = (estatePage - 1) * PAGE_SIZE + idx + 1;
                                            return (
                                                <tr key={loc.location_id} className="hover:bg-blue-50/40 transition">
                                                    <td className="py-2.5 px-2.5 text-center">
                                                        <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-black text-[10px] items-center justify-center">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td className="py-2.5 px-3 font-extrabold text-slate-900">{loc.location_name}</td>
                                                    <td className="py-2.5 px-3 text-center font-semibold text-slate-600">
                                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10.5px]">
                                                            {loc.occupied} tenants
                                                        </span>
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                                                        {fmtKES(loc.expectedRent)}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-600">
                                                        {fmtKES(loc.collectedRent)}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-mono font-black text-rose-600">
                                                        {fmtKES(loc.overdueDebt)}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-center">
                                                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-black text-[10.5px]">
                                                            {loc.efficiency}%
                                                        </span>
                                                    </td>
                                                    <td className="py-2.5 px-3 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => scopeEstate(isCurrentFilter ? null : loc.location_id)}
                                                            className={`px-3 py-1 rounded-full text-[10.5px] font-black transition ${
                                                                isCurrentFilter
                                                                    ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm'
                                                                    : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white'
                                                            }`}
                                                        >
                                                            {isCurrentFilter ? '✓ Scoped' : 'Scope Estate'}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <AuroraPagination
                                page={estatePage}
                                totalPages={estateTotalPages}
                                totalItems={estateSummaries.length}
                                pageSize={PAGE_SIZE}
                                onPageChange={setEstatePage}
                            />
                        </>
                    )}
                </div>
            )}

            {/* ARREARS & STREAM SIDE-BY-SIDE CARDS (BOTH 10 / PAGE PAGINATED) */}
            {(activeTab === 'overview' || activeTab === 'arrears' || activeTab === 'kcb') && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {/* Live Inflow Stream */}
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #10b981, #06b6d4, #2563eb)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-3 border-b border-slate-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 55%, #eff6ff 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div
                                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0"
                                    style={{
                                        background: 'radial-gradient(circle at 32% 28%, #86efac 0%, #10b981 52%, #059669 100%)',
                                        boxShadow: '0 6px 14px -3px rgba(16,185,129,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                                    }}
                                >
                                    <LuActivity size={15} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                                            Live Inflow Activity Stream
                                        </h3>
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                    </div>
                                    <p className="text-[10px] text-slate-500 font-medium">
                                        {recentPayments.length} verified receipts · Page {streamPage}/{streamTotalPages}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/payments')}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black text-white shadow-sm hover:scale-[1.02] transition"
                                style={{ background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)' }}
                            >
                                <span>View All</span> <LuArrowRight size={10} />
                            </button>
                        </div>

                        <div className="divide-y divide-slate-100 flex-1">
                            {recentPayments.length === 0 ? (
                                <div className="px-5 py-12 text-center text-xs text-slate-400">
                                    No recent payments recorded yet
                                </div>
                            ) : (
                                paginatedStream.map((p: any, i: number) => {
                                    const isKcb = p.payment_method === 'KCB Buni' || p.payment_method?.startsWith('KCB');
                                    const isMpesa = p.payment_method === 'M-Pesa';
                                    const isToday = p.payment_date?.startsWith(todayStr);
                                    const rankNum = (streamPage - 1) * PAGE_SIZE + i + 1;
                                    return (
                                        <div
                                            key={p.payment_id || i}
                                            onClick={() => {
                                                if (isKcb) {
                                                    router.push(
                                                        `/dashboard/kcb-transactions?search=${encodeURIComponent(
                                                            p.mpesa_receipt || p.arms_tenants?.tenant_name || ''
                                                        )}`
                                                    );
                                                } else {
                                                    router.push('/dashboard/payments');
                                                }
                                            }}
                                            className="flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/45 transition cursor-pointer"
                                        >
                                            <span className="w-6 h-6 rounded-full bg-[#eef5fe] border border-blue-200 text-[10px] font-black text-blue-800 flex items-center justify-center shrink-0">
                                                {rankNum}
                                            </span>
                                            <div
                                                className={`w-8 h-8 rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-sm ${
                                                    isKcb ? 'bg-gradient-to-br from-teal-500 to-cyan-600' : isMpesa ? 'bg-gradient-to-br from-emerald-500 to-green-600' : 'bg-gradient-to-br from-blue-500 to-indigo-600'
                                                }`}
                                            >
                                                {isKcb ? <LuCreditCard size={14} /> : isMpesa ? <LuSmartphone size={14} /> : <LuWallet size={14} />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-extrabold text-slate-900 truncate">
                                                    {p.arms_tenants?.tenant_name || 'Tenant Payment'}
                                                </p>
                                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 truncate">
                                                    <span className="truncate">{p.arms_locations?.location_name || 'Estate'} · {p.payment_method}</span>
                                                    {p.mpesa_receipt && (
                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-mono font-bold text-[9px] border border-emerald-200/80">
                                                            {p.mpesa_receipt}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="text-right flex-shrink-0">
                                                <p className="text-xs font-black text-emerald-600 font-mono">
                                                    {fmtKES(p.amount)}
                                                </p>
                                                <p className="text-[10px] text-slate-400 inline-flex items-center gap-1 justify-end">
                                                    <LuClock size={9} /> {timeAgo(p.payment_date)}
                                                </p>
                                            </div>
                                            {isToday && (
                                                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 flex-shrink-0">
                                                    TODAY
                                                </span>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                        <AuroraPagination
                            page={streamPage}
                            totalPages={streamTotalPages}
                            totalItems={recentPayments.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setStreamPage}
                        />
                    </div>

                    {/* High-Exposure Debt Watchlist */}
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #e11d48, #f97316, #f59e0b)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-3 border-b border-rose-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #fff1f2 55%, #fff7ed 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div
                                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0"
                                    style={{
                                        background: 'radial-gradient(circle at 32% 28%, #fda4af 0%, #f43f5e 52%, #e11d48 100%)',
                                        boxShadow: '0 6px 14px -3px rgba(225,29,72,0.48), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                                    }}
                                >
                                    <LuTriangleAlert size={15} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                                            High-Exposure Debt Watchlist
                                        </h3>
                                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-rose-100 border border-rose-200 text-rose-700">
                                            {filteredOverdue.length} Debtors
                                        </span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 font-medium">
                                        Sorted highest exposure first · Page {overduePage}/{overdueTotalPages}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/unpaid')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-black bg-white/15 hover:bg-white/25 text-white border border-white/20 transition"
                            >
                                <span>Unpaid Console</span> <LuArrowRight size={11} />
                            </button>
                        </div>

                        <div className="divide-y divide-slate-100 flex-1">
                            {filteredOverdue.length === 0 ? (
                                <div className="px-5 py-12 text-center text-xs text-slate-400">
                                    🏆 No overdue balances found in this scope!
                                </div>
                            ) : (
                                paginatedOverdue.map((t: any, i: number) => {
                                    const months = t.monthsOwed || 0;
                                    const urg = urgencyStyle(months);
                                    const rankNum = (overduePage - 1) * PAGE_SIZE + i + 1;
                                    return (
                                        <div key={t.tenant_id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-rose-50/30 transition">
                                            <div
                                                className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black text-white flex-shrink-0 shadow-sm"
                                                style={{
                                                    background: rankNum <= 3 ? '#e11d48' : rankNum <= 7 ? '#ea580c' : '#d97706',
                                                }}
                                            >
                                                {rankNum}
                                            </div>
                                            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${urg.dot}`} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-extrabold text-slate-900 truncate">{t.tenant_name}</p>
                                                <p className="text-[10px] text-slate-400 truncate">
                                                    {t.arms_units?.unit_name || '-'} · {t.arms_locations?.location_name || '-'}
                                                </p>
                                            </div>
                                            <div className="text-right flex-shrink-0">
                                                <p className="text-xs font-black text-rose-600 font-mono">{fmtKES(t.totalOwed)}</p>
                                                <span
                                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold border ${urg.badge}`}
                                                >
                                                    {urg.label}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                                {t.phone && (
                                                    <a
                                                        href={`tel:${t.phone}`}
                                                        className="w-7 h-7 rounded-full flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 transition"
                                                        title={`Call ${t.tenant_name}`}
                                                    >
                                                        <LuPhone size={11} />
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => router.push('/dashboard/sms')}
                                                    className="w-7 h-7 rounded-full flex items-center justify-center bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 transition"
                                                    title={`Send SMS to ${t.tenant_name}`}
                                                >
                                                    <LuMessageSquare size={11} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                        <AuroraPagination
                            page={overduePage}
                            totalPages={overdueTotalPages}
                            totalItems={filteredOverdue.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setOverduePage}
                        />
                    </div>
                </div>
            )}

            {/* ARREARS BRACKETS HISTOGRAM + INSTANT BALANCE VERIFICATION TERMINAL (10 / PAGE) */}
            {(activeTab === 'overview' || activeTab === 'arrears') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #e11d48, #f97316, #2563eb)' }} />
                        <div
                            className="flex items-center justify-between px-4 py-3 border-b border-rose-100"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #fff1f2 55%, #eff6ff 100%)' }}
                        >
                            <div className="flex items-center gap-2">
                                <span
                                    className="w-7 h-7 rounded-xl text-white flex items-center justify-center shrink-0"
                                    style={{
                                        background: 'radial-gradient(circle at 32% 28%, #fda4af 0%, #f43f5e 52%, #e11d48 100%)',
                                        boxShadow: '0 6px 14px -3px rgba(225,29,72,0.45), inset 0 1.5px 2px rgba(255,255,255,0.7)',
                                    }}
                                >
                                    <LuChartPie size={13} />
                                </span>
                                <span className="text-xs font-black uppercase tracking-wider text-slate-900">Arrears Brackets</span>
                            </div>
                            <span className="text-[9.5px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-700">
                                {filteredOverdue.length} Debtors
                            </span>
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div className="rounded-2xl bg-[#f8fbff] border border-slate-200/70 p-3" style={{ height: 210 }}>
                                <Bar
                                    data={arrearsHistData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: { legend: { display: false } },
                                        scales: {
                                            y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.16)' }, ticks: { stepSize: 1, font: { size: 10, weight: 'bold' as const } } },
                                            x: { grid: { display: false }, ticks: { font: { size: 10, weight: 'bold' as const } } },
                                        },
                                    }}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                {arrearsBrackets.map((br, bi) => (
                                    <div key={br.label} className="rounded-xl px-2.5 py-1.5 bg-[#f8faff] border border-slate-200/80 flex items-center justify-between">
                                        <span className="font-bold text-slate-600">{br.label}</span>
                                        <span className={`font-black px-1.5 py-0.5 rounded-full text-[10px] ${
                                            bi === 0 ? 'bg-emerald-50 text-emerald-700' : bi === 1 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                                        }`}>
                                            {br.count}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-2 bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #f59e0b, #3b82f6, #10b981)' }} />
                        <div
                            className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 flex-wrap gap-2"
                            style={{ background: 'linear-gradient(135deg, #ffffff 0%, #fffbeb 48%, #eff6ff 100%)' }}
                        >
                            <div className="flex items-center gap-2.5">
                                <span
                                    className="w-9 h-9 rounded-2xl text-white flex items-center justify-center shrink-0"
                                    style={{
                                        background: 'radial-gradient(circle at 32% 28%, #fde047 0%, #f59e0b 50%, #d97706 100%)',
                                        boxShadow: '0 6px 16px -4px rgba(245,158,11,0.48), inset 0 2px 3px rgba(255,255,255,0.7)',
                                    }}
                                >
                                    <LuZap size={15} />
                                </span>
                                <div>
                                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                                        Instant Balance Verification Terminal
                                    </h3>
                                    <p className="text-[10px] text-slate-500 font-medium">
                                        {miniResults.length} matching tenant folio{miniResults.length === 1 ? '' : 's'} · 10 per page
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1 bg-white p-1 rounded-full border border-slate-200 shadow-sm">
                                {[
                                    { key: 'all', label: 'All Active' },
                                    { key: 'debt', label: 'Due Balance' },
                                    { key: 'paid', label: 'Paid Up' },
                                ].map((f) => (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => setMiniFilter(f.key as 'all' | 'debt' | 'paid')}
                                        className={`px-3 py-1 rounded-full text-[10.5px] font-black transition ${
                                            miniFilter === f.key
                                                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                                                : 'text-slate-600 hover:bg-slate-100'
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div className="relative">
                                <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-500" size={14} />
                                <input
                                    type="text"
                                    value={miniSearch}
                                    onChange={(e) => setMiniSearch(e.target.value)}
                                    placeholder="Type tenant name, phone number, unit, or estate for instant verification..."
                                    className="w-full pl-9 pr-8 py-2.5 bg-[#f8faff] border border-blue-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                                {miniSearch && (
                                    <button
                                        type="button"
                                        onClick={() => setMiniSearch('')}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                    >
                                        <LuX size={13} />
                                    </button>
                                )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                                {paginatedMiniResults.length === 0 ? (
                                    <p className="col-span-full text-xs text-slate-400 text-center py-8">
                                        No matching tenants found in this filter
                                    </p>
                                ) : (
                                    paginatedMiniResults.map((t: any, idx: number) => {
                                        const bal = t.balance || 0;
                                        const rankNum = (miniPage - 1) * PAGE_SIZE + idx + 1;
                                        return (
                                            <div
                                                key={t.tenant_id}
                                                onClick={() => router.push('/dashboard/tenants')}
                                                className="relative overflow-hidden flex items-center gap-2.5 p-2.5 pl-3.5 rounded-2xl bg-white border border-emerald-200/80 hover:border-blue-400 hover:shadow-md transition cursor-pointer"
                                            >
                                                <div
                                                    className="absolute left-0 top-0 bottom-0 w-1"
                                                    style={{
                                                        background: bal > 0
                                                            ? 'linear-gradient(180deg, #e11d48 0%, #f59e0b 100%)'
                                                            : 'linear-gradient(180deg, #10b981 0%, #2563eb 100%)',
                                                    }}
                                                />
                                                <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-black text-slate-700 flex items-center justify-center shrink-0">
                                                    {rankNum}
                                                </span>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-extrabold text-slate-900 truncate">{t.tenant_name}</p>
                                                    <p className="text-[10px] text-slate-400 truncate">
                                                        {t.arms_units?.unit_name || '-'} · {t.arms_locations?.location_name || t.phone || 'Verified'}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`px-2.5 py-1 rounded-full text-[11px] font-black font-mono shrink-0 ${
                                                        bal > 0
                                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    }`}
                                                >
                                                    {bal > 0 ? fmtKES(bal) : 'Paid Up'}
                                                </span>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        <AuroraPagination
                            page={miniPage}
                            totalPages={miniTotalPages}
                            totalItems={miniResults.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setMiniPage}
                        />
                    </div>
                </div>
            )}

            {/* MASTER BILLING LEDGER (10 / PAGE PAGINATED) */}
            {(activeTab === 'overview' || activeTab === 'billing') && (
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                    <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #2563eb, #06b6d4, #10b981)' }} />
                    <div
                        className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 flex-wrap gap-3"
                        style={{ background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 55%, #ecfdf5 100%)' }}
                    >
                        <div className="flex items-center gap-3">
                            <div
                                className="w-10 h-10 rounded-2xl text-white flex items-center justify-center shrink-0"
                                style={{
                                    background: 'radial-gradient(circle at 32% 28%, #93c5fd 0%, #2563eb 52%, #1d4ed8 100%)',
                                    boxShadow: '0 8px 18px -4px rgba(37,99,235,0.48), inset 0 2px 3px rgba(255,255,255,0.7)',
                                }}
                            >
                                <LuCalendar size={17} />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-900">
                                    {now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} — Master Billing Ledger
                                </h2>
                                <p className="text-[11px] text-slate-500 font-medium">
                                    {filteredGridItems.length} billing folios in scope · 10 rows per page
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 shadow-sm">
                            {[
                                {
                                    key: 'all',
                                    label: `All (${(monthGrid?.paid?.length || 0) + (monthGrid?.unpaid?.length || 0)})`,
                                },
                                { key: 'unpaid', label: `Unpaid (${monthGrid?.unpaid?.length || 0})` },
                                { key: 'paid', label: `Paid (${monthGrid?.paid?.length || 0})` },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => {
                                        setGridTab(tab.key as any);
                                        setGridPage(1);
                                    }}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all ${
                                        gridTab === tab.key
                                            ? tab.key === 'paid'
                                                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm'
                                                : tab.key === 'unpaid'
                                                  ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-sm'
                                                  : 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="p-4 overflow-x-auto">
                        {filteredGridItems.length === 0 ? (
                            <div className="text-center py-12">
                                <p className="text-sm font-black text-slate-700">
                                    {gridTab === 'paid' ? 'No paid bills match active filters' : 'No unpaid bills in this view!'}
                                </p>
                            </div>
                        ) : (
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-slate-100 bg-[#f8faff] text-slate-400 uppercase tracking-wider text-[10px] font-extrabold">
                                        <th className="text-center py-2.5 px-2.5 w-10">#</th>
                                        <th className="text-left py-2.5 px-3">Tenant Folio</th>
                                        <th className="text-left py-2.5 px-3">Unit</th>
                                        <th className="text-left py-2.5 px-3">Estate</th>
                                        <th className="text-right py-2.5 px-3">Monthly Rent</th>
                                        <th className="text-right py-2.5 px-3">Paid</th>
                                        <th className="text-right py-2.5 px-3">Balance Due</th>
                                        <th className="text-center py-2.5 px-3">Status</th>
                                        <th className="text-center py-2.5 px-3">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {paginatedGridItems.map((b: any, idx: number) => {
                                        const isPaid = b.status === 'Paid';
                                        const isPartial = b.status === 'Partial';
                                        const rowNum = (gridPage - 1) * PAGE_SIZE + idx + 1;
                                        return (
                                            <tr key={b.billing_id} className="hover:bg-blue-50/40 transition group">
                                                <td className="py-2.5 px-2.5 text-center">
                                                    <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-black text-[10px] items-center justify-center">
                                                        {rowNum}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-3 font-semibold text-slate-800">
                                                    <div className="flex items-center gap-2.5">
                                                        <div
                                                            className="w-7 h-7 rounded-xl flex items-center justify-center text-[10px] font-black text-white flex-shrink-0"
                                                            style={{ background: 'linear-gradient(135deg, #2563eb 0%, #059669 100%)' }}
                                                        >
                                                            {b.arms_tenants?.tenant_name?.charAt(0)?.toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <p className="font-extrabold text-slate-900">
                                                                {b.arms_tenants?.tenant_name || 'Tenant'}
                                                            </p>
                                                            <p className="text-[10px] text-slate-400 font-mono">
                                                                {b.arms_tenants?.phone || 'No phone'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="py-2.5 px-3 font-bold text-slate-700">
                                                    {b.arms_units?.unit_name || '-'}
                                                </td>
                                                <td className="py-2.5 px-3 text-slate-500">
                                                    {b.arms_locations?.location_name || '-'}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                                                    {fmtKES(b.rent_amount)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                                                    {fmtKES(b.amount_paid)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-black text-rose-600">
                                                    {fmtKES(b.balance)}
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                    <span
                                                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                                            isPaid
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : isPartial
                                                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                                                        }`}
                                                    >
                                                        {b.status}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        {b.arms_tenants?.phone && (
                                                            <a
                                                                href={`tel:${b.arms_tenants?.phone}`}
                                                                className="w-7 h-7 rounded-full flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200"
                                                                title="Call Tenant"
                                                            >
                                                                <LuPhone size={11} />
                                                            </a>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => router.push('/dashboard/billing')}
                                                            className="w-7 h-7 rounded-full flex items-center justify-center bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200"
                                                            title="Open Billing Folio"
                                                        >
                                                            <LuEye size={11} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>

                    <AuroraPagination
                        page={gridPage}
                        totalPages={totalPages}
                        totalItems={filteredGridItems.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setGridPage}
                        summaryLeft={
                            <div className="flex items-center gap-3">
                                <span>
                                    Due: <b className="text-rose-600 font-mono">{fmtKES(totalGridDue)}</b>
                                </span>
                                <span>·</span>
                                <span>
                                    Paid: <b className="text-emerald-600 font-mono">{fmtKES(totalGridPaid)}</b>
                                </span>
                            </div>
                        }
                        rightAction={
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/billing')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-black bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white transition"
                            >
                                <span>Full Billing Ledger</span>
                                <LuArrowRight size={11} />
                            </button>
                        }
                    />
                </div>
            )}

            {/* HISTORICAL ARREARS RECOVERY AUDIT TRAIL (10 / PAGE PAGINATED) */}
            {(activeTab === 'overview' || activeTab === 'arrears') && arrearsPaymentsDetail.length > 0 && (
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setShowArrearsGrid((g) => !g)}
                        className="w-full flex items-center justify-between px-5 py-4 text-white transition"
                        style={{ background: 'linear-gradient(115deg, #065f46 0%, #0f172a 65%, #1d4ed8 100%)' }}
                    >
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                                <LuCircleCheck size={15} />
                            </div>
                            <h3 className="text-xs font-black uppercase tracking-wider text-white">
                                Historical Arrears Recovery Ledger
                            </h3>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-white/15 border border-white/25 text-emerald-200">
                                {arrearsPaymentsDetail.length} Cleared Records
                            </span>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-black text-white border border-white/20">
                            {showArrearsGrid ? '▲ Hide Details' : '▼ View Recovered Arrears'}
                        </span>
                    </button>

                    {showArrearsGrid && (
                        <>
                            <div className="p-4 overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-[#f8faff] text-slate-400 uppercase tracking-wider text-[10px] font-extrabold">
                                            <th className="text-center py-2.5 px-2.5 w-10">#</th>
                                            <th className="text-left py-2.5 px-4">Tenant Name</th>
                                            <th className="text-left py-2.5 px-4">Date</th>
                                            <th className="text-right py-2.5 px-4">Total Paid</th>
                                            <th className="text-right py-2.5 px-4">Arrears Cleared</th>
                                            <th className="text-center py-2.5 px-4">Channel</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paginatedRecovery.map((p: any, idx: number) => {
                                            const rowNum = (recoveryPage - 1) * PAGE_SIZE + idx + 1;
                                            return (
                                                <tr key={p.payment_id} className="hover:bg-blue-50/40 transition">
                                                    <td className="py-2.5 px-2.5 text-center">
                                                        <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-black text-[10px] items-center justify-center">
                                                            {rowNum}
                                                        </span>
                                                    </td>
                                                    <td className="py-2.5 px-4 font-extrabold text-slate-800">
                                                        {p.arms_tenants?.tenant_name || '-'}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-slate-500 font-mono">
                                                        {p.payment_date?.split('T')[0] || '-'}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-700">
                                                        {fmtKES(p.amount)}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right font-mono font-black text-emerald-600">
                                                        {fmtKES(p.arrears_paid)}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-center">
                                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                                            {p.payment_method}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <AuroraPagination
                                page={recoveryPage}
                                totalPages={recoveryTotalPages}
                                totalItems={arrearsPaymentsDetail.length}
                                pageSize={PAGE_SIZE}
                                onPageChange={setRecoveryPage}
                            />
                        </>
                    )}
                </div>
            )}

            {/* ── 7. 12-MODULE EXECUTIVE COMMAND MATRIX ── */}
            {(activeTab === 'overview' || activeTab === 'finance') && <UltraModuleMatrix data={moduleMatrixData} />}
        </div>
    );
}
