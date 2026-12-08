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
import { Bar, Line, Doughnut, Radar } from 'react-chartjs-2';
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
import { UltraModuleMatrix, type ArmsModuleMatrixData } from '@/components/dashboard/UltraModuleMatrix';
import {
    LuActivity,
    LuArrowRight,
    LuBuilding2,
    LuCalendar,
    LuChartColumn,
    LuChartPie,
    LuChevronLeft,
    LuChevronRight,
    LuCircleCheck,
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
    const [gridPage, setGridPage] = useState(1);
    const pageSize = 15;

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
        if (!miniSearch.trim()) {
            setMiniResults([]);
            return;
        }
        const q = miniSearch.toLowerCase().trim();
        setMiniResults(
            (allTenants || [])
                .filter(
                    (t: any) =>
                        t.tenant_name?.toLowerCase().includes(q) ||
                        t.phone?.includes(q) ||
                        t.arms_units?.unit_name?.toLowerCase().includes(q)
                )
                .slice(0, 6)
        );
    }, [miniSearch, allTenants]);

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

    const scopeEstate = (locId: number | null) => {
        setScopedLocationId(locId);
        setFilterLocation(locId ? String(locId) : '');
        setGridPage(1);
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
    const todayStr = new Date().toISOString().split('T')[0];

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

    const top5Overdue = filteredOverdue.slice(0, 5);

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
    const totalPages = Math.ceil(filteredGridItems.length / pageSize) || 1;
    const paginatedGridItems = filteredGridItems.slice((gridPage - 1) * pageSize, gridPage * pageSize);

    const clearFilters = () => {
        setSearchQuery('');
        setFilterLocation('');
        setFilterStatusLevel('all');
        setFilterDateFrom('');
        setFilterDateTo('');
        setFilterArrears('');
        setGridPage(1);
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

    // Chart.js configurations (styled cleanly for deep-dive Chart Hub tab)
    const labels = analytics.map((a) => a.label);
    const commonTooltip = {
        backgroundColor: '#0f172a',
        padding: 12,
        cornerRadius: 12,
        borderColor: '#334155',
        borderWidth: 1,
        callbacks: {
            label: (c: any) => ` ${c.dataset.label}: KES ${(c.parsed.y ?? c.parsed)?.toLocaleString()}`,
        },
    };
    const commonScales = {
        y: {
            beginAtZero: true,
            grid: { color: 'rgba(226, 232, 240, 0.7)' },
            ticks: { callback: (v: any) => `${(v / 1000).toFixed(0)}K`, font: { size: 11 }, color: '#64748b' },
            border: { display: false },
        },
        x: { grid: { display: false }, ticks: { font: { size: 11 }, color: '#64748b' }, border: { display: false } },
    };

    const revenueLineData = {
        labels,
        datasets: [
            {
                label: 'Invoiced / Billed',
                data: analytics.map((a) => a.billed),
                borderColor: '#2563eb',
                backgroundColor: 'rgba(37, 99, 235, 0.12)',
                borderWidth: 2.5,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#2563eb',
                pointRadius: 4,
            },
            {
                label: 'Rent Collected',
                data: analytics.map((a) => a.collected),
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                borderWidth: 2.5,
                tension: 0.42,
                fill: true,
                pointBackgroundColor: '#10b981',
                pointRadius: 4,
            },
        ],
    };

    const cashMpesaData = {
        labels,
        datasets: [
            {
                label: 'Cash Inflow',
                data: analytics.map((a) => a.cashCollected),
                backgroundColor: 'rgba(59, 130, 246, 0.85)',
                borderRadius: 8,
                barPercentage: 0.62,
            },
            {
                label: 'KCB STK / M-Pesa',
                data: analytics.map((a) => a.mpesaCollected),
                backgroundColor: 'rgba(16, 185, 129, 0.85)',
                borderRadius: 8,
                barPercentage: 0.62,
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
                backgroundColor: 'rgba(37, 99, 235, 0.08)',
                borderWidth: 2.5,
                tension: 0.4,
                fill: true,
                yAxisID: 'y',
            },
            {
                label: 'Unpaid Exposure (KES)',
                data: analytics.map((a) => a.unpaid),
                borderColor: '#ef4444',
                backgroundColor: 'rgba(239, 68, 68, 0.08)',
                borderWidth: 2.5,
                tension: 0.4,
                fill: true,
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
                backgroundColor: 'rgba(16, 185, 129, 0.2)',
                borderColor: '#059669',
                borderWidth: 2.5,
                pointBackgroundColor: '#059669',
                pointBorderColor: '#ffffff',
                pointRadius: 4,
            },
        ],
    };

    const arrearsHistData = {
        labels: arrearsBrackets.map((b) => b.label),
        datasets: [
            {
                label: 'Tenants',
                data: arrearsBrackets.map((b) => b.count),
                backgroundColor: [
                    'rgba(16, 185, 129, 0.85)',
                    'rgba(245, 158, 11, 0.85)',
                    'rgba(239, 68, 68, 0.85)',
                    'rgba(185, 28, 28, 0.85)',
                ],
                borderRadius: 8,
                barPercentage: 0.6,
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
                            className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-md"
                            style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                        >
                            <LuSparkles size={20} className="text-emerald-300" />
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
                                                ? 'border-emerald-400 bg-gradient-to-r from-emerald-50/90 to-teal-50/70 shadow-sm ring-1 ring-emerald-400/40'
                                                : 'border-blue-400 bg-gradient-to-r from-blue-50/90 to-indigo-50/70 shadow-sm ring-1 ring-blue-400/40'
                                            : 'border-slate-200/80 bg-[#f8faff] hover:bg-blue-50/40'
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

                {/* Expandable Omni-Search & Granular Telemetry Filter Deck */}
                {(showFiltersDeck || hasActiveFilters) && (
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                        <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
                            <div className="relative flex-1 min-w-[220px]" ref={searchRef}>
                                <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onKeyDown={handleSearchKeyDown}
                                    onFocus={() => {
                                        if (searchQuery.trim() && searchResults.length > 0) setShowSearchDropdown(true);
                                    }}
                                    placeholder="Search tenant name, unit number, phone, estate..."
                                    className="w-full pl-9 pr-8 py-2 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchQuery('');
                                            setShowSearchDropdown(false);
                                        }}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                    >
                                        <LuX size={14} />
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
                                    </div>
                                )}
                            </div>

                            <select
                                value={filterLocation}
                                onChange={(e) => {
                                    setFilterLocation(e.target.value);
                                    setGridPage(1);
                                }}
                                className="px-3 py-2 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
                            >
                                <option value="">All Estates ({locations.length})</option>
                                {locations.map((l) => (
                                    <option key={l.location_id} value={String(l.location_id)}>
                                        {l.location_name}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={filterStatusLevel}
                                onChange={(e) => {
                                    setFilterStatusLevel(e.target.value);
                                    setGridPage(1);
                                }}
                                className="px-3 py-2 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
                            >
                                <option value="all">All Folio Statuses</option>
                                <option value="unpaid">⚠️ Unpaid / Overdue</option>
                                <option value="paid">✅ Fully Paid</option>
                                <option value="partial">⏳ Partial Settlement</option>
                            </select>

                            <button
                                type="button"
                                onClick={() => setShowAdvancedFilters((f) => !f)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#f8faff] border border-slate-200 text-slate-700 hover:border-blue-400"
                            >
                                <LuSlidersHorizontal size={13} /> Dates/Debt
                            </button>

                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100"
                                >
                                    <LuX size={12} /> Reset
                                </button>
                            )}
                        </div>

                        {showAdvancedFilters && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                                <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        Billed From
                                    </label>
                                    <input
                                        type="date"
                                        value={filterDateFrom}
                                        onChange={(e) => {
                                            setFilterDateFrom(e.target.value);
                                            setGridPage(1);
                                        }}
                                        className="w-full px-3 py-1.5 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        Billed To
                                    </label>
                                    <input
                                        type="date"
                                        value={filterDateTo}
                                        onChange={(e) => {
                                            setFilterDateTo(e.target.value);
                                            setGridPage(1);
                                        }}
                                        className="w-full px-3 py-1.5 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        Debt Bracket
                                    </label>
                                    <select
                                        value={filterArrears}
                                        onChange={(e) => {
                                            setFilterArrears(e.target.value);
                                            setGridPage(1);
                                        }}
                                        className="w-full px-3 py-1.5 bg-[#f8faff] border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
                                    >
                                        <option value="">All Debt Amounts</option>
                                        <option value="below5k">Under KES 5,000</option>
                                        <option value="5kto10k">KES 5,000 – 10,000</option>
                                        <option value="above10k">Over KES 10,000</option>
                                    </select>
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

            {/* ── 4. QUICK COMMAND LAUNCHPAD (14 SOLID SQUIRCLE TILES) ── */}
            <div className="bg-white/90 backdrop-blur-xl border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06),0_1px_3px_rgba(0,0,0,0.03)] rounded-[22px] px-5 py-3.5">
                <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                        <LuZap size={16} className="text-blue-600" />
                        <h2 className="text-xs font-black text-slate-800 tracking-tight">
                            Quick Command Launchpad (14 Modules)
                        </h2>
                    </div>
                    <Link
                        href="/dashboard/reports"
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                    >
                        <span>Financial Reports</span> <LuArrowRight size={12} />
                    </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                    {[
                        { label: 'Payments', href: '/dashboard/payments', icon: LuWallet, color: '#059669', bg: 'linear-gradient(180deg, #f0fdf4 0%, #dcfce7 100%)', border: '#86efac' },
                        { label: 'Tenants', href: '/dashboard/tenants', icon: LuUsers, color: '#1d4ed8', bg: 'linear-gradient(180deg, #f0f7ff 0%, #e0efff 100%)', border: '#bfdbfe' },
                        { label: 'Billing', href: '/dashboard/billing', icon: LuFileText, color: '#4338ca', bg: 'linear-gradient(180deg, #eef2ff 0%, #e0e7ff 100%)', border: '#c7d2fe' },
                        { label: 'Units', href: '/dashboard/units', icon: LuHouse, color: '#0284c7', bg: 'linear-gradient(180deg, #f0f9ff 0%, #e0f2fe 100%)', border: '#bae6fd' },
                        { label: 'Estates', href: '/dashboard/locations', icon: LuBuilding2, color: '#0f766e', bg: 'linear-gradient(180deg, #f0fdfa 0%, #ccfbf1 100%)', border: '#99f6e4' },
                        { label: 'KCB Tills', href: '/dashboard/kcb-transactions', icon: LuCreditCard, color: '#0891b2', bg: 'linear-gradient(180deg, #ecfeff 0%, #cffafe 100%)', border: '#a5f3fc' },
                        { label: 'M-Pesa Txns', href: '/dashboard/mpesa-transactions', icon: LuSmartphone, color: '#10b981', bg: 'linear-gradient(180deg, #f0fdf4 0%, #bbf7d0 100%)', border: '#86efac' },
                        { label: 'Unpaid Rent', href: '/dashboard/unpaid', icon: LuTriangleAlert, color: '#e11d48', bg: 'linear-gradient(180deg, #fff1f2 0%, #ffe4e6 100%)', border: '#fecdd3' },
                        { label: 'Penalties', href: '/dashboard/penalties', icon: LuZap, color: '#d97706', bg: 'linear-gradient(180deg, #fffbeb 0%, #fef3c7 100%)', border: '#fde68a' },
                        { label: 'Prepayments', href: '/dashboard/prepayments', icon: LuCalendar, color: '#7c3aed', bg: 'linear-gradient(180deg, #faf5ff 0%, #ede9fe 100%)', border: '#ddd6fe' },
                        { label: 'Utilities', href: '/dashboard/utilities', icon: LuDroplet, color: '#0284c7', bg: 'linear-gradient(180deg, #f0f9ff 0%, #dbeafe 100%)', border: '#93c5fd' },
                        { label: 'Tenant Chat', href: '/dashboard/chats', icon: LuMessageSquare, color: '#4f46e5', bg: 'linear-gradient(180deg, #eef2ff 0%, #e0e7ff 100%)', border: '#c7d2fe' },
                        { label: 'SMS Hub', href: '/dashboard/sms', icon: LuSend, color: '#ea580c', bg: 'linear-gradient(180deg, #fff7ed 0%, #ffedd5 100%)', border: '#fed7aa' },
                        { label: 'Analytics', href: '/dashboard/analytics', icon: LuChartColumn, color: '#2563eb', bg: 'linear-gradient(180deg, #f0f7ff 0%, #dbeafe 100%)', border: '#93c5fd' },
                    ].map((btn) => {
                        const Icon = btn.icon;
                        return (
                            <Link
                                key={btn.href}
                                href={btn.href}
                                className="group/btn flex flex-col items-center justify-center p-3 rounded-[16px] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md text-center"
                                style={{
                                    background: btn.bg,
                                    border: `1px solid ${btn.border}`,
                                    boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.9)',
                                }}
                            >
                                <div
                                    className="w-9 h-9 rounded-xl flex items-center justify-center mb-1 group-hover/btn:scale-105 transition-transform"
                                    style={{ color: btn.color }}
                                >
                                    <Icon size={20} />
                                </div>
                                <span className="text-[10px] font-black text-slate-700 leading-tight whitespace-nowrap group-hover/btn:text-blue-700">
                                    {btn.label}
                                </span>
                            </Link>
                        );
                    })}
                </div>
            </div>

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

                    {/* Net Revenue Horizons Strip (P&L) */}
                    <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4 sm:p-5">
                        <div className="flex items-center justify-between mb-3.5 flex-wrap gap-2">
                            <div>
                                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                    <span>💹</span> Net Operating Inflow Ledger (Collected Rent − Expenses)
                                </h2>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Real-time net yields across four operational horizons · Pace {fmtKES(dailyCollectionPace)}/day
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/reports')}
                                className="text-xs font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                            >
                                Detailed Statement <LuChevronRight size={13} />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {[
                                { period: 'Today', emoji: '📅', data: netRevenue?.today, bg: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)', border: '#86efac' },
                                { period: 'This Week', emoji: '🗓️', data: netRevenue?.week, bg: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)', border: '#93c5fd' },
                                { period: 'This Month', emoji: '📆', data: netRevenue?.month, bg: 'linear-gradient(135deg, #faf5ff 0%, #f3e8ff 100%)', border: '#d8b4fe' },
                                { period: 'This Year (YTD)', emoji: '🏆', data: netRevenue?.year, bg: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)', border: '#fed7aa' },
                            ].map((item, i) => {
                                const netVal = item.data?.net || 0;
                                const collVal = item.data?.collected || 0;
                                const expVal = item.data?.expenses || 0;
                                return (
                                    <div
                                        key={i}
                                        className="rounded-2xl p-3.5 border transition-all duration-200"
                                        style={{ background: item.bg, borderColor: item.border }}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                                {item.emoji} {item.period}
                                            </span>
                                            <span
                                                className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                                                    netVal >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                                }`}
                                            >
                                                {netVal >= 0 ? '▲ Surplus' : '▼ Deficit'}
                                            </span>
                                        </div>
                                        <p className={`text-lg font-black font-mono ${netVal >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                                            {fmtKES(netVal)}
                                        </p>
                                        <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-0.5 text-[11px]">
                                            <div className="flex justify-between text-slate-600">
                                                <span>Inflow:</span>
                                                <b className="text-emerald-700 font-mono">{fmtKES(collVal)}</b>
                                            </div>
                                            <div className="flex justify-between text-slate-600">
                                                <span>Expenses:</span>
                                                <b className="text-rose-600 font-mono">{fmtKES(expVal)}</b>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}

            {/* KCB BUNI TILLS PANEL */}
            {(activeTab === 'overview' || activeTab === 'kcb') && (
                <KcbTillsDashPanel allTenants={allTenants} onSummary={setKcbSummary} />
            )}

            {/* REVENUE BAR CHART & CHANNEL MIX DONUT */}
            {(activeTab === 'overview' || activeTab === 'kcb') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <div className="lg:col-span-2 bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4">
                        <div className="flex items-center justify-between mb-2">
                            <div>
                                <p className="text-xs font-black text-slate-800 tracking-tight">
                                    📊 Total Rent Collected vs KCB / M-Pesa Digital
                                </p>
                                <p className="text-[10px] text-slate-400 font-medium">
                                    Monthly collection trajectory compared with instant mobile settlements
                                </p>
                            </div>
                            <Link
                                href="/dashboard/kcb-transactions"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700"
                            >
                                <span>KCB Ledger</span>
                                <LuChevronRight size={11} />
                            </Link>
                        </div>
                        <div className="flex items-center gap-4 mb-1 text-[10px]">
                            <span className="flex items-center gap-1.5 font-bold text-slate-600">
                                <span className="w-2.5 h-2.5 rounded bg-blue-500 inline-block" /> Total Collected
                            </span>
                            <span className="flex items-center gap-1.5 font-bold text-slate-600">
                                <span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" /> KCB / M-Pesa Digital
                            </span>
                        </div>
                        <RevenueBreakdownBarChart data={trendPoints} />
                    </div>

                    <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4 flex flex-col justify-between">
                        <div className="flex items-center justify-between mb-2">
                            <div>
                                <p className="text-xs font-black text-slate-800 tracking-tight">💎 Payment Channel Mix</p>
                                <p className="text-[10px] text-slate-400 font-medium">12-month volume split</p>
                            </div>
                            <Link
                                href="/dashboard/analytics"
                                className="text-[11px] font-bold text-blue-600 inline-flex items-center gap-0.5"
                            >
                                Analytics <LuChevronRight size={11} />
                            </Link>
                        </div>
                        <ChannelDonutWidget
                            segments={[
                                { label: 'KCB STK / M-Pesa', value: totalMpesa, color: '#10b981' },
                                { label: 'Cash', value: totalCash, color: '#3b82f6' },
                                { label: 'Other / Bank', value: totalOther, color: '#f59e0b' },
                            ]}
                            totalLabel={fmtShort(totalMpesa + totalCash + totalOther)}
                        />
                        <div className="grid grid-cols-3 gap-1.5 text-center pt-2 mt-2 border-t border-slate-100">
                            <div className="rounded-xl py-1.5 bg-emerald-50">
                                <p className="text-xs font-black text-emerald-700">{locations.length}</p>
                                <p className="text-[9px] font-bold text-slate-500">Estates</p>
                            </div>
                            <div className="rounded-xl py-1.5 bg-blue-50">
                                <p className="text-xs font-black text-blue-700">{totalUnitsCount}</p>
                                <p className="text-[9px] font-bold text-slate-500">Units</p>
                            </div>
                            <div className="rounded-xl py-1.5 bg-amber-50">
                                <p className="text-xs font-black text-amber-700">{activeTenantsCount}</p>
                                <p className="text-[9px] font-bold text-slate-500">Tenants</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* CHART.JS DEEP VISUAL ANALYTICS HUB */}
            {(activeTab === 'overview' || activeTab === 'finance') && (
                <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] overflow-hidden">
                    <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 flex-wrap gap-3">
                        <div>
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                <LuChartPie size={16} className="text-blue-600" />
                                <span>12-Month Visual Analytical Trajectory</span>
                            </h2>
                            <p className="text-xs text-slate-400 mt-0.5">
                                Historical invoicing vs collections, payment channels, and 5-pillar portfolio radar
                            </p>
                        </div>

                        <div className="flex items-center gap-1.5 bg-[#f1f6fd] p-1 rounded-2xl border border-slate-200/80">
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
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        chartTab === tab.key
                                            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="p-5">
                        <div style={{ height: 300 }}>
                            {chartTab === 'revenue' && (
                                <Line
                                    data={revenueLineData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: { legend: { position: 'top' }, tooltip: commonTooltip },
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
                                        plugins: { legend: { position: 'top' }, tooltip: commonTooltip },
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
                                        plugins: { legend: { position: 'top' }, tooltip: commonTooltip },
                                        scales: {
                                            y: {
                                                beginAtZero: true,
                                                max: 100,
                                                ticks: { callback: (v: any) => `${v}%`, font: { size: 11 }, color: '#64748b' },
                                            },
                                            y1: {
                                                position: 'right' as const,
                                                beginAtZero: true,
                                                grid: { display: false },
                                                ticks: { callback: (v: any) => `${(v / 1000).toFixed(0)}K`, font: { size: 11 }, color: '#64748b' },
                                            },
                                            x: { grid: { display: false }, ticks: { font: { size: 11 }, color: '#64748b' } },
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

            {/* PROPERTY PORTFOLIO MATRIX */}
            {(activeTab === 'overview' || activeTab === 'finance') && (
                <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4 sm:p-5">
                    <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                <LuMapPin size={16} />
                            </div>
                            <div>
                                <h3 className="text-sm font-black text-slate-900">Property Portfolio Performance Matrix</h3>
                                <p className="text-xs text-slate-400">
                                    Live occupancy, current-month rent expectations, realized collections, and arrears per estate
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => router.push('/dashboard/locations')}
                            className="text-xs font-bold text-blue-600 hover:text-blue-800 transition"
                        >
                            Configure Estates →
                        </button>
                    </div>

                    {estateSummaries.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-6">No estates configured yet</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider text-[10px] font-extrabold bg-[#f8faff]">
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
                                    {estateSummaries.map((loc) => {
                                        const isCurrentFilter = scopedLocationId === loc.location_id;
                                        return (
                                            <tr key={loc.location_id} className="hover:bg-blue-50/40 transition">
                                                <td className="py-2.5 px-3 font-bold text-slate-800">{loc.location_name}</td>
                                                <td className="py-2.5 px-3 text-center font-semibold text-slate-600">
                                                    {loc.occupied} tenants
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                                                    {fmtKES(loc.expectedRent)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">
                                                    {fmtKES(loc.collectedRent)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                                                    {fmtKES(loc.overdueDebt)}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-black text-blue-700">
                                                    {loc.efficiency}%
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => scopeEstate(isCurrentFilter ? null : loc.location_id)}
                                                        className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition ${
                                                            isCurrentFilter
                                                                ? 'bg-emerald-600 text-white shadow-sm'
                                                                : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700'
                                                        }`}
                                                    >
                                                        {isCurrentFilter ? 'Scoped' : 'Filter Scope'}
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ARREARS & STREAM SIDE-BY-SIDE CARDS */}
            {(activeTab === 'overview' || activeTab === 'arrears' || activeTab === 'kcb') && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {/* Live Inflow Stream */}
                    <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] overflow-hidden">
                        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                    <LuActivity size={14} />
                                </div>
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                    Live Inflow Activity Stream
                                </h3>
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/payments')}
                                className="text-xs font-bold text-blue-600 hover:text-blue-800"
                            >
                                View All →
                            </button>
                        </div>

                        <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                            {recentPayments.length === 0 ? (
                                <div className="px-5 py-12 text-center text-xs text-slate-400">
                                    No recent payments recorded yet
                                </div>
                            ) : (
                                recentPayments.slice(0, 10).map((p: any, i: number) => {
                                    const isKcb = p.payment_method === 'KCB Buni' || p.payment_method?.startsWith('KCB');
                                    const isMpesa = p.payment_method === 'M-Pesa';
                                    const isToday = p.payment_date?.startsWith(todayStr);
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
                                            className="flex items-center gap-3 px-5 py-3 hover:bg-blue-50/40 transition cursor-pointer"
                                        >
                                            <div
                                                className={`w-9 h-9 rounded-2xl flex items-center justify-center text-xs font-black text-white flex-shrink-0 shadow-sm ${
                                                    isKcb ? 'bg-teal-500' : isMpesa ? 'bg-emerald-500' : 'bg-blue-500'
                                                }`}
                                            >
                                                {isKcb ? '💳' : isMpesa ? '📱' : '💵'}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-bold text-slate-900 truncate">
                                                    {p.arms_tenants?.tenant_name || 'Tenant Payment'}
                                                </p>
                                                <p className="text-[10px] text-slate-400 truncate">
                                                    {p.arms_locations?.location_name || 'Estate'} · {p.payment_method}
                                                </p>
                                            </div>
                                            <div className="text-right flex-shrink-0">
                                                <p className="text-xs font-black text-emerald-600 font-mono">
                                                    {fmtKES(p.amount)}
                                                </p>
                                                <p className="text-[10px] text-slate-400">{timeAgo(p.payment_date)}</p>
                                            </div>
                                            {isToday && (
                                                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 flex-shrink-0">
                                                    TODAY
                                                </span>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Top Overdue Watchlist */}
                    <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] overflow-hidden">
                        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                                    <LuTriangleAlert size={14} />
                                </div>
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                    High-Exposure Debt Watchlist
                                </h3>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                    Top {top5Overdue.length}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.push('/dashboard/unpaid')}
                                className="text-xs font-bold text-rose-600 hover:text-rose-800"
                            >
                                View All Unpaid →
                            </button>
                        </div>

                        <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                            {top5Overdue.length === 0 ? (
                                <div className="px-5 py-12 text-center text-xs text-slate-400">
                                    🏆 No overdue balances found in this scope!
                                </div>
                            ) : (
                                top5Overdue.map((t: any, i: number) => {
                                    const months = t.monthsOwed || 0;
                                    const urg = urgencyStyle(months);
                                    return (
                                        <div key={t.tenant_id} className="flex items-center gap-3 px-5 py-3 hover:bg-rose-50/30 transition">
                                            <div
                                                className="w-6 h-6 rounded-xl flex items-center justify-center text-[10px] font-black text-white flex-shrink-0 shadow-sm"
                                                style={{
                                                    background: i === 0 ? '#e11d48' : i === 1 ? '#ea580c' : '#f59e0b',
                                                }}
                                            >
                                                {i + 1}
                                            </div>
                                            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${urg.dot}`} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-bold text-slate-900 truncate">{t.tenant_name}</p>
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
                                                        className="w-7 h-7 rounded-xl flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 transition"
                                                        title={`Call ${t.tenant_name}`}
                                                    >
                                                        <LuPhone size={11} />
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => router.push('/dashboard/sms')}
                                                    className="w-7 h-7 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 transition"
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
                    </div>
                </div>
            )}

            {/* ARREARS BRACKETS HISTOGRAM + INSTANT BALANCE TERMINAL */}
            {(activeTab === 'overview' || activeTab === 'arrears') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4 sm:p-5">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                                Arrears Aging Brackets
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                {filteredOverdue.length} in Debt
                            </span>
                        </div>
                        <div style={{ height: 190 }}>
                            <Bar
                                data={arrearsHistData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: { legend: { display: false } },
                                    scales: {
                                        y: { beginAtZero: true, ticks: { stepSize: 1 } },
                                        x: { grid: { display: false } },
                                    },
                                }}
                            />
                        </div>
                    </div>

                    <div className="lg:col-span-2 bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] p-4 sm:p-5">
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                                <LuZap size={15} className="text-amber-500" />
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                    Instant Balance Verification Terminal
                                </h3>
                            </div>
                            <span className="text-[10px] font-bold text-slate-400">Live Lookup</span>
                        </div>

                        <div className="relative mb-3">
                            <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                            <input
                                type="text"
                                value={miniSearch}
                                onChange={(e) => setMiniSearch(e.target.value)}
                                placeholder="Type tenant name, phone, or room number for instant verification..."
                                className="w-full pl-9 pr-4 py-2.5 bg-[#f8faff] border border-slate-200 rounded-2xl text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[150px] overflow-y-auto">
                            {miniSearch.trim() === '' ? (
                                <p className="col-span-full text-[11px] text-slate-400 text-center py-6">
                                    Type any tenant name, unit, or phone number above
                                </p>
                            ) : miniResults.length === 0 ? (
                                <p className="col-span-full text-[11px] text-slate-400 text-center py-6">
                                    No matching tenants found
                                </p>
                            ) : (
                                miniResults.map((t: any) => (
                                    <div
                                        key={t.tenant_id}
                                        onClick={() => router.push('/dashboard/tenants')}
                                        className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#f8faff] hover:bg-amber-50/80 transition cursor-pointer border border-slate-200/70 hover:border-amber-300"
                                    >
                                        <div
                                            className="w-7 h-7 rounded-xl flex items-center justify-center text-[10px] font-black text-white flex-shrink-0"
                                            style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)' }}
                                        >
                                            {t.tenant_name?.charAt(0)?.toUpperCase()}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-bold text-slate-800 truncate">{t.tenant_name}</p>
                                            <p className="text-[10px] text-slate-400 truncate">
                                                {t.arms_units?.unit_name || '-'} · {t.phone || 'No phone'}
                                            </p>
                                        </div>
                                        <p
                                            className={`text-xs font-black font-mono shrink-0 ${
                                                (t.balance || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                                            }`}
                                        >
                                            {(t.balance || 0) > 0 ? fmtKES(t.balance) : '✅ Paid'}
                                        </p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MASTER BILLING LEDGER */}
            {(activeTab === 'overview' || activeTab === 'billing') && (
                <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] overflow-hidden">
                    <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                <LuCalendar size={16} />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-900">
                                    {now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} — Master Billing Ledger
                                </h2>
                                <p className="text-[11px] text-slate-400">
                                    Showing {filteredGridItems.length} billing folios in scope
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5 bg-[#f1f6fd] p-1 rounded-2xl border border-slate-200/80">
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
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        gridTab === tab.key
                                            ? tab.key === 'paid'
                                                ? 'bg-emerald-600 text-white shadow-sm'
                                                : tab.key === 'unpaid'
                                                  ? 'bg-rose-600 text-white shadow-sm'
                                                  : 'bg-blue-600 text-white shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900'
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
                                    <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider text-[10px] font-extrabold">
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
                                    {paginatedGridItems.map((b: any) => {
                                        const isPaid = b.status === 'Paid';
                                        const isPartial = b.status === 'Partial';
                                        return (
                                            <tr key={b.billing_id} className="hover:bg-blue-50/40 transition group">
                                                <td className="py-2.5 px-3 font-semibold text-slate-800">
                                                    <div className="flex items-center gap-2.5">
                                                        <div
                                                            className="w-7 h-7 rounded-xl flex items-center justify-center text-[10px] font-black text-white flex-shrink-0"
                                                            style={{ background: 'linear-gradient(135deg, #2563eb 0%, #059669 100%)' }}
                                                        >
                                                            {b.arms_tenants?.tenant_name?.charAt(0)?.toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-slate-900">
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
                                                                className="w-7 h-7 rounded-xl flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200"
                                                                title="Call Tenant"
                                                            >
                                                                <LuPhone size={11} />
                                                            </a>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => router.push('/dashboard/billing')}
                                                            className="w-7 h-7 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200"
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

                    <div className="px-5 py-3 bg-[#f8faff] border-t border-slate-100 flex items-center justify-between flex-wrap gap-3 text-xs">
                        <div className="flex items-center gap-4 text-slate-600">
                            <span>
                                Due: <b className="text-rose-600 font-mono">{fmtKES(totalGridDue)}</b>
                            </span>
                            <span>·</span>
                            <span>
                                Paid: <b className="text-emerald-600 font-mono">{fmtKES(totalGridPaid)}</b>
                            </span>
                        </div>
                        {totalPages > 1 && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={gridPage <= 1}
                                    onClick={() => setGridPage((p) => Math.max(p - 1, 1))}
                                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-40"
                                >
                                    <LuChevronLeft size={13} />
                                </button>
                                <span className="font-bold text-slate-700">
                                    Page {gridPage} / {totalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={gridPage >= totalPages}
                                    onClick={() => setGridPage((p) => Math.min(p + 1, totalPages))}
                                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-40"
                                >
                                    <LuChevronRight size={13} />
                                </button>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => router.push('/dashboard/billing')}
                            className="font-bold text-blue-600 hover:text-blue-800"
                        >
                            Full Billing Ledger →
                        </button>
                    </div>
                </div>
            )}

            {/* HISTORICAL ARREARS RECOVERY AUDIT TRAIL */}
            {(activeTab === 'overview' || activeTab === 'arrears') && arrearsPaymentsDetail.length > 0 && (
                <div className="bg-white/90 backdrop-blur-xl rounded-[22px] border border-white/95 shadow-[0_4px_24px_rgba(20,50,120,0.06)] overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setShowArrearsGrid((g) => !g)}
                        className="w-full flex items-center justify-between px-5 py-4 border-b border-slate-100 hover:bg-slate-50 transition"
                    >
                        <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                <LuCircleCheck size={14} />
                            </div>
                            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                Historical Arrears Recovery Ledger
                            </h3>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                {arrearsPaymentsDetail.length} Cleared Records
                            </span>
                        </div>
                        <span className="text-xs font-bold text-blue-600">
                            {showArrearsGrid ? '▲ Hide Details' : '▼ View Recovered Arrears'}
                        </span>
                    </button>

                    {showArrearsGrid && (
                        <div className="p-4 overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-slate-100 bg-[#f8faff] text-slate-400 uppercase tracking-wider text-[10px] font-extrabold">
                                        <th className="text-left py-2.5 px-4">Tenant Name</th>
                                        <th className="text-left py-2.5 px-4">Date</th>
                                        <th className="text-right py-2.5 px-4">Total Paid</th>
                                        <th className="text-right py-2.5 px-4">Arrears Cleared</th>
                                        <th className="text-center py-2.5 px-4">Channel</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {arrearsPaymentsDetail.slice(0, 20).map((p: any) => (
                                        <tr key={p.payment_id} className="hover:bg-slate-50 transition">
                                            <td className="py-2.5 px-4 font-bold text-slate-800">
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
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                                    {p.payment_method}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ── 7. 12-MODULE EXECUTIVE COMMAND MATRIX ── */}
            {(activeTab === 'overview' || activeTab === 'finance') && <UltraModuleMatrix data={moduleMatrixData} />}
        </div>
    );
}
