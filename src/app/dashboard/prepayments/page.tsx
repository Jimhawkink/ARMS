'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    getPrepayments,
    getLocations,
    getUnits,
    getTenants,
    getSettings,
    supabase,
} from '@/lib/supabase';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import RentReceipt from '@/components/RentReceipt';
import PaymentModal from '@/components/PaymentModal';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraPrepaymentsDataGrid,
    type PrepaymentColumnConfig,
    type PrepaymentTabKey,
    type PrepaymentSortKey,
} from '@/components/prepayments/UltraPrepaymentsDataGrid';
import {
    exportPrepaymentsToExcel,
    exportPrepaymentsToPDF,
    type PrepaymentExportRow,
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
import {
    FiCheck,
    FiDownload,
    FiEye,
    FiEyeOff,
    FiPlus,
    FiPrinter,
    FiRotateCcw,
    FiShare2,
    FiSliders,
} from 'react-icons/fi';
import {
    LuBuilding2,
    LuCalendar,
    LuCreditCard,
    LuDollarSign,
    LuFileSpreadsheet,
    LuFileText,
    LuFilter,
    LuHouse,
    LuLayers,
    LuRefreshCw,
    LuSearch,
    LuShield,
    LuSparkles,
    LuTrendingUp,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

const fmt = (n: number) => `KES ${(n || 0).toLocaleString('en-KE')}`;

const DEFAULT_COLUMNS: PrepaymentColumnConfig[] = [
    { key: 'receipt', label: 'Receipt / Code', visible: true },
    { key: 'tenant', label: 'Student / Tenant', visible: true },
    { key: 'property', label: 'Room & Location', visible: true },
    { key: 'baseRent', label: 'Base Rent', visible: true },
    { key: 'advancePaid', label: 'Advance Paid', visible: true },
    { key: 'targetPeriod', label: 'Target Period & Coverage', visible: true },
    { key: 'status', label: 'Advance Status', visible: true },
    { key: 'currentDebt', label: 'Current Month Due', visible: true },
    { key: 'methodDate', label: 'Method & Date', visible: true },
    { key: 'actions', label: 'Quick Actions', visible: true },
];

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

function buildAdvanceWhatsAppLink(
    phone: string,
    tenantName: string,
    amount: number,
    month: string,
    unitName: string
) {
    const cleanPhone = phone.replace(/^0/, '254').replace(/[^0-9]/g, '');
    const monthLabel = /^\d{4}-\d{2}$/.test(month)
        ? new Date(`${month}-02`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
        : month;
    const msg = [
        `🏠 *ALPHA RENTAL MANAGEMENT SYSTEM (ARMS)*`,
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        `Dear *${tenantName}* (${unitName}),`,
        ``,
        `Your advance rent prepayment of *${fmt(amount)}* for *${monthLabel}* has been successfully recorded and verified.`,
        ``,
        `✨ *Status:* Rent Covered in Advance`,
        `Thank you for paying on time and planning ahead! 🙏`,
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        `Alpha Properties Management`,
    ].join('\n');
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
}

function PrepaymentsContent() {
    const searchParams = useSearchParams();
    const initialSearch = searchParams?.get('search') || '';

    const [records, setRecords] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [units, setUnits] = useState<any[]>([]);
    const [tenants, setTenants] = useState<any[]>([]);
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [exporting, setExporting] = useState(false);

    // Modals
    const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<any | null>(null);
    const [selectedTenantDetail, setSelectedTenantDetail] = useState<any | null>(null);
    const [showPayModal, setShowPayModal] = useState(false);

    // Table density, selection & custom column config
    const [compact, setCompact] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [columns, setColumns] = useState<PrepaymentColumnConfig[]>(() => {
        if (typeof window !== 'undefined') {
            try {
                const saved = localStorage.getItem('arms_prepayments_columns');
                if (saved) return JSON.parse(saved);
            } catch {
                /* ignore */
            }
        }
        return DEFAULT_COLUMNS;
    });
    const [showColumnPicker, setShowColumnPicker] = useState(false);
    const columnPickerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (columnPickerRef.current && !columnPickerRef.current.contains(event.target as Node)) {
                setShowColumnPicker(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const toggleColumn = (key: string) => {
        setColumns((prev) => {
            const next = prev.map((c) => (c.key === key ? { ...c, visible: !c.visible } : c));
            try {
                localStorage.setItem('arms_prepayments_columns', JSON.stringify(next));
            } catch {
                /* ignore */
            }
            return next;
        });
    };

    const resetColumns = () => {
        setColumns(DEFAULT_COLUMNS);
        try {
            localStorage.removeItem('arms_prepayments_columns');
        } catch {
            /* ignore */
        }
        toast.success('Table columns reset to default');
    };

    // Filters
    const [search, setSearch] = useState(initialSearch);
    const [locationFilter, setLocationFilter] = useState<string>('all');
    const [unitFilter, setUnitFilter] = useState<string>('all');
    const [monthFilter, setMonthFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<PrepaymentTabKey>('all');
    const [methodFilter, setMethodFilter] = useState<string>('all');
    const [quickDateKey, setQuickDateKey] = useState<
        'all' | 'today' | 'yesterday' | 'this_week' | 'this_month'
    >('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [sortBy, setSortBy] = useState<PrepaymentSortKey>('amount_desc');

    // Pagination (default 10 per page)
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    const loadData = useCallback(
        async (silent = false) => {
            if (silent) setSyncing(true);
            else setLoading(true);
            topProgress.start();

            try {
                const [prepData, locList, unitList, tenList, settingsRows] = await Promise.all([
                    getPrepayments(locationFilter !== 'all' ? Number(locationFilter) : null),
                    getLocations(),
                    getUnits(),
                    getTenants(),
                    getSettings().catch(() => []),
                ]);

                setRecords(prepData.records || []);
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
            } catch (err: any) {
                toast.error(`Failed to load prepayments ledger: ${err.message}`);
            } finally {
                topProgress.done();
                setLoading(false);
                setSyncing(false);
            }
        },
        [locationFilter]
    );

    // Initial load + global estate switcher sync
    useEffect(() => {
        const savedLoc = localStorage.getItem('arms_location');
        if (savedLoc && savedLoc !== 'all') {
            setLocationFilter(savedLoc);
        }

        const handleLocChange = (e: any) => {
            const nextLoc = e.detail ? String(e.detail) : 'all';
            setLocationFilter(nextLoc);
            setUnitFilter('all');
            setPage(1);
        };
        window.addEventListener('arms-location-change', handleLocChange);
        return () => window.removeEventListener('arms-location-change', handleLocChange);
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // Real-time stream on billing/payment inserts or updates
    useEffect(() => {
        const channel = supabase
            .channel('prepayments-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'arms_billing' }, () => {
                loadData(true);
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'arms_payments' }, () => {
                loadData(true);
            })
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
            const todayStr = toLocalYmd(now);
            setDateFrom(todayStr);
            setDateTo(todayStr);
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
    };

    const hasActiveFilters = Boolean(
        search ||
            locationFilter !== 'all' ||
            unitFilter !== 'all' ||
            monthFilter !== 'all' ||
            statusFilter !== 'all' ||
            methodFilter !== 'all' ||
            dateFrom ||
            dateTo ||
            minAmount ||
            maxAmount
    );

    const handleClearAllFilters = () => {
        setSearch('');
        setLocationFilter('all');
        setUnitFilter('all');
        setMonthFilter('all');
        setStatusFilter('all');
        setMethodFilter('all');
        setQuickDateKey('all');
        setDateFrom('');
        setDateTo('');
        setMinAmount('');
        setMaxAmount('');
        setSortBy('amount_desc');
        setSelectedIds(new Set());
        setPage(1);
        toast.success('All filters reset');
    };

    const copyText = (txt: string) => {
        if (!txt || txt === '-') return;
        navigator.clipboard?.writeText(txt);
        toast.success(`Copied: ${txt}`);
    };

    // Dynamic options for AuroraSelect controls
    const availableMonths = useMemo(() => {
        const set = new Set<string>();
        records.forEach((r) => {
            if (r.target_month) set.add(r.target_month);
        });
        return Array.from(set).sort();
    }, [records]);

    const availableMethods = useMemo(() => {
        const set = new Set<string>();
        records.forEach((r) => {
            if (r.payment_method) set.add(r.payment_method);
        });
        return Array.from(set).sort();
    }, [records]);

    const locationOptions = useMemo<AuroraSelectOption[]>(() => {
        return [
            { value: 'all', label: 'All Properties & Estates', badge: `${locations.length}`, badgeTone: 'blue' },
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

    const monthOptions = useMemo<AuroraSelectOption[]>(() => {
        return [
            { value: 'all', label: `All Advance Periods (${availableMonths.length})` },
            ...availableMonths.map((m) => ({
                value: m,
                label: /^\d{4}-\d{2}$/.test(m)
                    ? new Date(`${m}-02`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                    : m,
                badge: /^\d{4}-\d{2}$/.test(m) ? 'Future' : 'Credit',
                badgeTone: (/^\d{4}-\d{2}$/.test(m) ? 'emerald' : 'purple') as 'emerald' | 'purple',
            })),
        ];
    }, [availableMonths]);

    const statusOptions: AuroraSelectOption[] = [
        { value: 'all', label: 'All Prepayment Statuses' },
        { value: 'Paid', label: 'Fully Paid Future Month', badge: '100%', badgeTone: 'emerald' },
        { value: 'Partial', label: 'Partial Advance Deposit', badge: 'Partial', badgeTone: 'amber' },
        { value: 'Credit', label: 'Active Overpayment Credit', badge: 'Credit', badgeTone: 'purple' },
    ];

    const methodOptions = useMemo<AuroraSelectOption[]>(() => {
        return [
            { value: 'all', label: 'All Payment Channels' },
            ...availableMethods.map((m) => ({
                value: m,
                label: m,
            })),
        ];
    }, [availableMethods]);

    const sortOptions: AuroraSelectOption[] = [
        { value: 'amount_desc', label: 'Highest Advance First (KES)' },
        { value: 'amount_asc', label: 'Lowest Advance First (KES)' },
        { value: 'date_desc', label: 'Latest Payment Date' },
        { value: 'date_asc', label: 'Oldest Payment Date' },
        { value: 'name_asc', label: 'Tenant Name (A → Z)' },
    ];

    // Tab counts unaffected by activeStatusTab
    const baseFiltered = useMemo(() => {
        let list = [...records];

        if (search.trim()) {
            const q = search.toLowerCase().trim();
            list = list.filter((r) => {
                const name = (r.tenant_name || '').toLowerCase();
                const phone = (r.phone || '').toLowerCase();
                const unit = (r.unit_name || '').toLowerCase();
                const loc = (r.location_name || '').toLowerCase();
                const receipt = (r.receipt_code || '').toLowerCase();
                const month = (r.target_month || '').toLowerCase();
                const notes = (r.notes || '').toLowerCase();
                return (
                    name.includes(q) ||
                    phone.includes(q) ||
                    unit.includes(q) ||
                    loc.includes(q) ||
                    receipt.includes(q) ||
                    month.includes(q) ||
                    notes.includes(q)
                );
            });
        }

        if (locationFilter !== 'all') {
            const locId = Number(locationFilter);
            list = list.filter((r) => r.location_id === locId);
        }

        if (unitFilter !== 'all') {
            list = list.filter((r) => r.unit_name === unitFilter);
        }

        if (monthFilter !== 'all') {
            list = list.filter((r) => r.target_month === monthFilter);
        }

        if (methodFilter !== 'all') {
            list = list.filter((r) => r.payment_method === methodFilter);
        }

        if (dateFrom) list = list.filter((r) => toLocalYmd(r.payment_date) >= dateFrom);
        if (dateTo) list = list.filter((r) => toLocalYmd(r.payment_date) <= dateTo);

        if (minAmount && !isNaN(parseFloat(minAmount))) {
            const min = parseFloat(minAmount);
            list = list.filter((r) => (r.advance_paid || 0) >= min);
        }
        if (maxAmount && !isNaN(parseFloat(maxAmount))) {
            const max = parseFloat(maxAmount);
            list = list.filter((r) => (r.advance_paid || 0) <= max);
        }

        return list;
    }, [
        records,
        search,
        locationFilter,
        unitFilter,
        monthFilter,
        methodFilter,
        dateFrom,
        dateTo,
        minAmount,
        maxAmount,
    ]);

    const tabCounts = useMemo<Record<PrepaymentTabKey, number>>(() => {
        return {
            all: baseFiltered.length,
            Paid: baseFiltered.filter((r) => r.status === 'Paid').length,
            Partial: baseFiltered.filter((r) => r.status === 'Partial').length,
            Credit: baseFiltered.filter((r) => r.status === 'Credit').length,
        };
    }, [baseFiltered]);

    const filteredRecords = useMemo(() => {
        let list =
            statusFilter === 'all'
                ? [...baseFiltered]
                : baseFiltered.filter((r) => r.status === statusFilter);

        list.sort((a, b) => {
            if (sortBy === 'amount_desc') return (b.advance_paid || 0) - (a.advance_paid || 0);
            if (sortBy === 'amount_asc') return (a.advance_paid || 0) - (b.advance_paid || 0);
            if (sortBy === 'date_desc')
                return new Date(b.payment_date || 0).getTime() - new Date(a.payment_date || 0).getTime();
            if (sortBy === 'date_asc')
                return new Date(a.payment_date || 0).getTime() - new Date(b.payment_date || 0).getTime();
            return (a.tenant_name || '').localeCompare(b.tenant_name || '');
        });

        return list;
    }, [baseFiltered, statusFilter, sortBy]);

    // Computed Metrics & Charts Data
    const computedMetrics = useMemo(() => {
        const totalAdvance = filteredRecords.reduce((s, r) => s + (r.advance_paid || 0), 0);
        const totalRemaining = filteredRecords.reduce(
            (s, r) => s + (r.advance_balance_remaining || 0),
            0
        );
        const uniqueTenants = new Set(filteredRecords.map((r) => r.tenant_id)).size;
        const fullyPaidCount = filteredRecords.filter((r) => r.status === 'Paid').length;
        const partialCount = filteredRecords.filter((r) => r.status === 'Partial').length;
        const creditCount = filteredRecords.filter((r) => r.status === 'Credit').length;

        const paidSum = filteredRecords
            .filter((r) => r.status === 'Paid')
            .reduce((s, r) => s + (r.advance_paid || 0), 0);
        const partialSum = filteredRecords
            .filter((r) => r.status === 'Partial')
            .reduce((s, r) => s + (r.advance_paid || 0), 0);
        const creditSum = filteredRecords
            .filter((r) => r.status === 'Credit')
            .reduce((s, r) => s + (r.advance_paid || 0), 0);

        const nowL = new Date();
        const curM = `${nowL.getFullYear()}-${String(nowL.getMonth() + 1).padStart(2, '0')}`;
        const [cy, cm] = curM.split('-').map(Number);
        const ny = cm === 12 ? cy + 1 : cy;
        const nm = cm === 12 ? 1 : cm + 1;
        const nextMonthStr = `${ny}-${String(nm).padStart(2, '0')}`;
        const nextMonthShort = new Date(`${nextMonthStr}-02`).toLocaleDateString('en-US', {
            month: 'short',
            year: 'numeric',
        });
        const nextMonthLong = new Date(`${nextMonthStr}-02`).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
        });

        const nextRecords = filteredRecords.filter((r) => r.target_month === nextMonthStr);
        const nextSum = nextRecords.reduce((s, r) => s + (r.advance_paid || 0), 0);
        const nextCount = nextRecords.length;

        return {
            totalAdvance,
            totalRemaining,
            uniqueTenants,
            fullyPaidCount,
            partialCount,
            creditCount,
            paidSum,
            partialSum,
            creditSum,
            nextMonthStr,
            nextMonthShort,
            nextMonthLong,
            nextSum,
            nextCount,
        };
    }, [filteredRecords]);

    // Horizon Bar Chart grouped by future month
    const horizonChart = useMemo(() => {
        const monthTotals: Record<string, number> = {};
        filteredRecords.forEach((r) => {
            const key = /^\d{4}-\d{2}$/.test(String(r.target_month || ''))
                ? r.target_month
                : 'Active Credit';
            monthTotals[key] = (monthTotals[key] || 0) + (Number(r.advance_paid) || 0);
        });

        const sortedKeys = Object.keys(monthTotals).sort((a, b) => {
            if (a === 'Active Credit') return 1;
            if (b === 'Active Credit') return -1;
            return a.localeCompare(b);
        });

        const labels = sortedKeys.map((k) =>
            /^\d{4}-\d{2}$/.test(k)
                ? new Date(`${k}-02`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                : 'Overpay Credits'
        );
        const values = sortedKeys.map((k) => monthTotals[k]);
        return { labels, values };
    }, [filteredRecords]);

    const horizonBarData = {
        labels: horizonChart.labels.length > 0 ? horizonChart.labels : ['No Future Data'],
        datasets: [
            {
                label: 'Advance Prepayment (KES)',
                data: horizonChart.values.length > 0 ? horizonChart.values : [0],
                backgroundColor: (ctx: any) => {
                    const chart = ctx.chart;
                    const { ctx: c, chartArea } = chart;
                    if (!chartArea) return '#059669';
                    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                    g.addColorStop(0, '#059669');
                    g.addColorStop(0.55, '#0d9488');
                    g.addColorStop(1, '#4f46e5');
                    return g;
                },
                borderRadius: 10,
                barPercentage: 0.56,
            },
        ],
    };

    const horizonBarOpts: any = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: '#071b45',
                padding: 10,
                cornerRadius: 12,
                callbacks: { label: (c: any) => ` Ahead: ${fmt(c.parsed.y || 0)}` },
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
                ticks: { font: { size: 10, family: 'Inter, sans-serif', weight: '700' }, color: '#334155' },
                border: { display: false },
            },
        },
    };

    const donutData = {
        labels: ['Fully Paid Months', 'Partial Deposits', 'Active Credits'],
        datasets: [
            {
                data: [
                    computedMetrics.paidSum > 0
                        ? computedMetrics.paidSum
                        : computedMetrics.partialSum === 0 && computedMetrics.creditSum === 0
                        ? 1
                        : 0,
                    computedMetrics.partialSum,
                    computedMetrics.creditSum,
                ],
                backgroundColor: ['#059669', '#f59e0b', '#7c3aed'],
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
                callbacks: { label: (c: any) => ` ${c.label}: ${fmt(c.parsed || 0)}` },
            },
        },
    };

    // Pagination slice
    const paginatedRecords = useMemo(() => {
        const start = (page - 1) * pageSize;
        return filteredRecords.slice(start, start + pageSize);
    }, [filteredRecords, page, pageSize]);

    // Multi-row Selection Helpers
    const toggleSelectRow = (recordId: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(recordId)) next.delete(recordId);
            else next.add(recordId);
            return next;
        });
    };

    const toggleSelectAllVisible = () => {
        setSelectedIds((prev) => {
            const allSelected =
                paginatedRecords.length > 0 &&
                paginatedRecords.every((r) => prev.has(String(r.record_id)));
            const next = new Set(prev);
            paginatedRecords.forEach((r) => {
                const id = String(r.record_id);
                if (allSelected) next.delete(id);
                else next.add(id);
            });
            return next;
        });
    };

    const selectedItems = useMemo(
        () => filteredRecords.filter((r) => selectedIds.has(String(r.record_id))),
        [filteredRecords, selectedIds]
    );

    // Org-Branded Excel, PDF & CSV Exports
    const mapToExportRows = useCallback(
        (list: any[]): PrepaymentExportRow[] =>
            list.map((r, idx) => ({
                no: idx + 1,
                receiptCode: r.receipt_code || '—',
                tenantName: r.tenant_name || '—',
                phone: r.phone || '—',
                locationName: r.location_name || '—',
                unitName: r.unit_name || '—',
                monthlyRent: Number(r.monthly_rent) || 0,
                advancePaid: Number(r.advance_paid) || 0,
                advanceRemaining: Number(r.advance_balance_remaining) || 0,
                targetPeriod: /^\d{4}-\d{2}$/.test(String(r.target_month || ''))
                    ? new Date(`${r.target_month}-02`).toLocaleDateString('en-US', {
                          month: 'short',
                          year: 'numeric',
                      })
                    : r.target_month || 'Active Credit',
                status: r.status || 'Advance',
                currentDebt: Number(r.current_tenant_balance) || 0,
                methodLabel: r.payment_method || 'Advance',
                paymentDateLabel: formatDateTime(r.payment_date).full,
                typeLabel: r.type === 'advance_bill' ? 'Future Month Bill' : 'Overpayment Credit',
            })),
        []
    );

    const handleExportExcel = async (subset?: any[]) => {
        const list = subset || filteredRecords;
        if (!list.length) {
            toast.error('No prepayment records to export');
            return;
        }
        setExporting(true);
        try {
            const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
            const rows = mapToExportRows(list);
            await exportPrepaymentsToExcel(
                rows,
                subset
                    ? `Selected Advance Prepayments Schedule (${rows.length})`
                    : 'Prepayments & Advance Rent Audit Ledger',
                user.name || 'ARMS Admin',
                orgProfile
            );
            toast.success(`Exported ${rows.length} prepayment rows to Executive Excel!`);
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed');
        } finally {
            setExporting(false);
        }
    };

    const handleExportPDF = (subset?: any[]) => {
        const list = subset || filteredRecords;
        if (!list.length) {
            toast.error('No prepayment records to export');
            return;
        }
        const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
        const rows = mapToExportRows(list);
        exportPrepaymentsToPDF(
            rows,
            subset
                ? `Selected Advance Prepayments Schedule (${rows.length})`
                : 'Prepayments & Advance Rent Audit Ledger',
            user.name || 'ARMS Admin',
            orgProfile
        );
    };

    const handleExportCSV = () => {
        if (!filteredRecords.length) {
            toast.error('No prepayment records to export');
            return;
        }
        const headers = [
            'Receipt Code',
            'Tenant Name',
            'Phone',
            'Room / Unit',
            'Location',
            'Monthly Base Rent (KES)',
            'Prepayment / Advance Paid (KES)',
            'Advance Remainder (KES)',
            'Target Month / Period',
            'Status',
            'Current Tenant Arrears (KES)',
            'Payment Method',
            'Payment Date & Time',
            'Prepayment Type',
            'Notes',
        ];
        const rows = filteredRecords.map((r) => [
            `"${r.receipt_code || ''}"`,
            `"${r.tenant_name || ''}"`,
            `"${r.phone || ''}"`,
            `"${r.unit_name || ''}"`,
            `"${r.location_name || ''}"`,
            r.monthly_rent || 0,
            r.advance_paid || 0,
            r.advance_balance_remaining || 0,
            `"${r.target_month || ''}"`,
            `"${r.status || ''}"`,
            r.current_tenant_balance || 0,
            `"${r.payment_method || ''}"`,
            `"${formatDateTime(r.payment_date).full}"`,
            `"${r.type === 'advance_bill' ? 'Advance Month Bill' : 'Overpayment Credit'}"`,
            `"${(r.notes || '').replace(/"/g, '""')}"`,
        ]);
        const csvContent =
            'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
        const link = document.createElement('a');
        link.setAttribute('href', encodeURI(csvContent));
        link.setAttribute('download', `ARMS_Prepayments_AdvanceRent_${toLocalYmd(new Date())}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(`Exported ${filteredRecords.length} prepayment records to CSV!`);
    };

    // Multi-month breakdown for Tenant Folio Modal
    const tenantFolioMonths = useMemo(() => {
        if (!selectedTenantDetail) return [];
        return records.filter((r) => r.tenant_id === selectedTenantDetail.tenant_id);
    }, [records, selectedTenantDetail]);

    const visibleColumnCount = columns.filter((c) => c.visible).length;

    if (loading) {
        return (
            <div className="min-h-[480px] flex flex-col items-center justify-center gap-4">
                <div className="relative">
                    <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl animate-pulse"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #059669 100%)' }}
                    >
                        <LuWallet size={28} />
                    </div>
                    <div className="absolute -inset-2.5 rounded-full border-2 border-emerald-300 animate-ping opacity-35" />
                </div>
                <div className="text-center">
                    <p className="text-base font-black text-slate-800 tracking-tight">
                        Synchronizing Advance Prepayment Vault
                    </p>
                    <p className="text-xs text-slate-400 mt-1 font-medium">
                        Reconciling strictly future billing months and active unallocated credits…
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-5 pb-16 font-sans text-slate-800">
            {/* ── Print Header ── */}
            <div className="hidden print:block mb-6 border-b pb-4">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">
                            {orgProfile.companyName || 'Alpha Rental Management System (ARMS)'}
                        </h1>
                        <p className="text-sm font-bold text-slate-600">
                            Official Prepayments &amp; Advance Rent Ledger
                        </p>
                    </div>
                    <div className="text-right text-xs text-slate-500">
                        <p>
                            Printed:{' '}
                            {new Date().toLocaleDateString('en-KE', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                            })}
                        </p>
                        <p>
                            Total Ahead: {fmt(computedMetrics.totalAdvance)} · {computedMetrics.uniqueTenants} Tenants
                        </p>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                1. EXECUTIVE PEARL-AURORA COMMAND HEADER
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #059669 55%, #4f46e5 100%)' }}
                    >
                        <LuSparkles size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
                                Prepayments &amp; Advance Rent Ledger
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {computedMetrics.nextMonthShort.toUpperCase()}+ HORIZON
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            Strictly future months ({computedMetrics.nextMonthLong}+) &amp; unconsumed overpayment credits ·{' '}
                            <b className="text-emerald-700">{fmt(computedMetrics.totalAdvance)}</b> across{' '}
                            <b className="text-slate-800">{computedMetrics.uniqueTenants}</b> tenants
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(true)}
                        disabled={syncing}
                        title="Synchronize prepayments ledger"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs disabled:opacity-60"
                    >
                        <LuRefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
                    </button>

                    {/* Columns Visibility Picker */}
                    <div className="relative" ref={columnPickerRef}>
                        <button
                            type="button"
                            onClick={() => setShowColumnPicker(!showColumnPicker)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black border border-slate-200 transition"
                            title="Show or hide table columns"
                        >
                            <FiSliders size={13} />
                            <span>
                                Columns ({visibleColumnCount}/{columns.length})
                            </span>
                        </button>

                        {showColumnPicker && (
                            <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50 text-slate-800">
                                <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
                                    <span className="text-xs font-black uppercase text-slate-700 tracking-wider flex items-center gap-1">
                                        <FiEye size={12} className="text-blue-600" />
                                        <span>Toggle Columns</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={resetColumns}
                                        className="text-[10px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                                    >
                                        <FiRotateCcw size={10} />
                                        <span>Reset</span>
                                    </button>
                                </div>
                                <div className="space-y-1 max-h-64 overflow-y-auto">
                                    {columns.map((col) => (
                                        <label
                                            key={col.key}
                                            className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs font-semibold text-slate-700 transition"
                                        >
                                            <span className="flex items-center gap-2">
                                                <input
                                                    type="checkbox"
                                                    checked={col.visible}
                                                    onChange={() => toggleColumn(col.key)}
                                                    className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                                                />
                                                <span>{col.label}</span>
                                            </span>
                                            {col.visible ? (
                                                <FiEye size={12} className="text-emerald-600" />
                                            ) : (
                                                <FiEyeOff size={12} className="text-slate-300" />
                                            )}
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => handleExportExcel()}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.02] transition disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                    >
                        <LuFileSpreadsheet size={14} />
                        <span>{exporting ? 'Exporting…' : `Excel (${filteredRecords.length})`}</span>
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
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                    >
                        <FiDownload size={13} />
                        <span>CSV</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-black text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition"
                    >
                        <FiPrinter size={13} />
                        <span>Print</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowPayModal(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.35)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        <FiPlus size={14} />
                        <span>Record Advance Rent</span>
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
                    value={fmt(computedMetrics.totalAdvance)}
                    label="Total Advance Rent"
                    sublabel={`${computedMetrics.uniqueTenants} tenant${computedMetrics.uniqueTenants === 1 ? '' : 's'} paid ahead`}
                    badge="Future Ledger"
                    trendSeries={horizonChart.values}
                    onClick={() => {
                        setStatusFilter('all');
                        setMonthFilter('all');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuZap size={20} />}
                    value={fmt(computedMetrics.nextSum)}
                    label={`${computedMetrics.nextMonthShort} Inflow`}
                    sublabel={`${computedMetrics.nextCount} ahead for ${computedMetrics.nextMonthLong}`}
                    badge={computedMetrics.nextCount > 0 ? 'Next Month' : 'Empty'}
                    pulse={computedMetrics.nextCount > 0}
                    trendSeries={horizonChart.values}
                    onClick={() => {
                        setMonthFilter(
                            monthFilter === computedMetrics.nextMonthStr ? 'all' : computedMetrics.nextMonthStr
                        );
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuShield size={20} />}
                    value={String(computedMetrics.fullyPaidCount)}
                    label="Fully Paid Months"
                    sublabel={`${fmt(computedMetrics.paidSum)} 100% covered`}
                    badge="Cleared"
                    onClick={() => {
                        setStatusFilter(statusFilter === 'Paid' ? 'all' : 'Paid');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuLayers size={20} />}
                    value={String(computedMetrics.partialCount)}
                    label="Partial Deposits"
                    sublabel={`${fmt(computedMetrics.partialSum)} partial advance`}
                    badge="In Progress"
                    pulse={computedMetrics.partialCount > 0}
                    onClick={() => {
                        setStatusFilter(statusFilter === 'Partial' ? 'all' : 'Partial');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuSparkles size={20} />}
                    value={fmt(computedMetrics.creditSum)}
                    label="Overpayment Credits"
                    sublabel={`${computedMetrics.creditCount} active carried-forward credits`}
                    badge="Credit Balance"
                    onClick={() => {
                        setStatusFilter(statusFilter === 'Credit' ? 'all' : 'Credit');
                        setPage(1);
                    }}
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                3. ADVANCE CASHFLOW TELEMETRY BENTO STRIP
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)]">
                    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
                                <LuTrendingUp size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    Future Months Prepayment Horizon
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    Advance rent inflows bucketed by strict future period ({computedMetrics.nextMonthShort}+)
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-black text-emerald-700">
                            {horizonChart.labels.length} Buckets
                        </span>
                    </div>
                    <div className="h-[190px]">
                        <Bar data={horizonBarData} options={horizonBarOpts} />
                    </div>
                </div>

                <div className="lg:col-span-5 bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
                                <LuSparkles size={15} />
                            </span>
                            <div>
                                <h2 className="text-xs sm:text-sm font-black text-slate-900">
                                    Prepayment Composition Mix
                                </h2>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    {computedMetrics.uniqueTenants} ahead · Remainder due: {fmt(computedMetrics.totalRemaining)}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="h-[160px]">
                        <Doughnut data={donutData} options={donutOpts} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-emerald-700">100% Covered</p>
                            <p className="text-xs font-black text-emerald-900">{computedMetrics.fullyPaidCount}</p>
                        </div>
                        <div className="rounded-xl bg-amber-50/80 border border-amber-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-amber-700">Partial</p>
                            <p className="text-xs font-black text-amber-900">{computedMetrics.partialCount}</p>
                        </div>
                        <div className="rounded-xl bg-purple-50/80 border border-purple-200/70 py-1.5 px-2">
                            <p className="text-[9px] font-black uppercase text-purple-700">Credit</p>
                            <p className="text-xs font-black text-purple-900">{computedMetrics.creditCount}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                4. PEARL-AURORA PRECISION FILTER DECK (USING AuroraSelect)
            ══════════════════════════════════════════════════════════════════ */}
            <div className="no-print bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_26px_rgba(15,40,90,0.08)] space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
                            <LuFilter size={13} />
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-slate-800">
                            Advance Ledger Precision Filters
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black">
                            {filteredRecords.length} matching
                        </span>
                    </div>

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
                                onClick={handleClearAllFilters}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition"
                            >
                                <LuX size={11} />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Primary 4 Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuSearch size={11} className="text-emerald-600" />
                            <span>Search Tenant / Phone / Room / Receipt</span>
                        </label>
                        <div className="relative">
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                placeholder={`Search tenant, Room 1, ${computedMetrics.nextMonthShort}…`}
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
                            }}
                            options={unitOptions}
                            accentColor="purple"
                            icon={<LuHouse size={13} />}
                            iconBgClass="bg-purple-100 text-purple-700"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCalendar size={11} className="text-emerald-600" />
                            <span>Target Future Month</span>
                        </label>
                        <AuroraSelect
                            value={monthFilter}
                            onChange={(val) => {
                                setMonthFilter(val);
                                setPage(1);
                            }}
                            options={monthOptions}
                            accentColor="emerald"
                            icon={<LuCalendar size={13} />}
                            iconBgClass="bg-emerald-100 text-emerald-700"
                        />
                    </div>
                </div>

                {/* Secondary 5 Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuShield size={11} className="text-blue-600" />
                            <span>Coverage Status</span>
                        </label>
                        <AuroraSelect
                            value={statusFilter}
                            onChange={(val) => {
                                setStatusFilter(val as PrepaymentTabKey);
                                setPage(1);
                            }}
                            options={statusOptions}
                            accentColor="blue"
                            searchable={false}
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCreditCard size={11} className="text-indigo-600" />
                            <span>Payment Channel</span>
                        </label>
                        <AuroraSelect
                            value={methodFilter}
                            onChange={(val) => {
                                setMethodFilter(val);
                                setPage(1);
                            }}
                            options={methodOptions}
                            accentColor="indigo"
                            searchable={false}
                        />
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuCalendar size={11} className="text-slate-400" />
                            <span>Recorded Date Range</span>
                        </label>
                        <div className="flex items-center gap-1">
                            <input
                                type="date"
                                value={dateFrom}
                                onChange={(e) => {
                                    setDateFrom(e.target.value);
                                    setQuickDateKey('all');
                                    setPage(1);
                                }}
                                className="w-1/2 px-2 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-[11px] font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                            />
                            <input
                                type="date"
                                value={dateTo}
                                onChange={(e) => {
                                    setDateTo(e.target.value);
                                    setQuickDateKey('all');
                                    setPage(1);
                                }}
                                className="w-1/2 px-2 py-2 bg-[#f4f8ff] border border-slate-200/80 rounded-2xl text-[11px] font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <LuDollarSign size={11} className="text-slate-400" />
                            <span>Advance Range (KES)</span>
                        </label>
                        <div className="flex items-center gap-1">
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
                            onChange={(val) => setSortBy(val as PrepaymentSortKey)}
                            options={sortOptions}
                            accentColor="indigo"
                            searchable={false}
                        />
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                5. EXECUTIVE MULTI-BAND PREPAYMENTS DATA GRID
            ══════════════════════════════════════════════════════════════════ */}
            <UltraPrepaymentsDataGrid
                records={paginatedRecords}
                totalCount={baseFiltered.length}
                filteredCount={filteredRecords.length}
                tabCounts={tabCounts}
                activeStatusTab={statusFilter}
                onStatusTabChange={(t) => {
                    setStatusFilter(t);
                    setPage(1);
                }}
                columns={columns}
                compact={compact}
                onToggleCompact={() => setCompact((c) => !c)}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                }}
                sortBy={sortBy}
                onSortChange={setSortBy}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelectRow}
                onToggleSelectAllVisible={toggleSelectAllVisible}
                onClearSelection={() => setSelectedIds(new Set())}
                onExportSelectedExcel={() => handleExportExcel(selectedItems)}
                onExportSelectedPDF={() => handleExportPDF(selectedItems)}
                onCopyText={copyText}
                onViewReceipt={(r) =>
                    setSelectedReceiptPayment({
                        tenant_name: r.tenant_name,
                        phone: r.phone,
                        unit_name: r.unit_name,
                        location_name: r.location_name,
                        monthly_rent: r.monthly_rent,
                        amount: r.advance_paid,
                        payment_method: r.payment_method,
                        mpesa_receipt: r.receipt_code,
                        payment_date: r.payment_date,
                        payment_month: r.target_month,
                        balance_before: r.advance_balance_remaining + r.advance_paid,
                        balance_after: r.advance_balance_remaining,
                        recorded_by: 'ARMS Advance Manager',
                        arrears_paid: 0,
                        current_rent_paid: r.advance_paid,
                    })
                }
                onViewFolio={(r) => setSelectedTenantDetail(r)}
                buildWhatsAppLink={buildAdvanceWhatsAppLink}
                formatDateTime={formatDateTime}
                timeAgo={timeAgo}
                scopeTotals={{
                    totalAdvance: computedMetrics.totalAdvance,
                    totalRemaining: computedMetrics.totalRemaining,
                    creditSum: computedMetrics.creditSum,
                }}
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

            {/* ── Executive Tenant Multi-Month Advance Folio Modal ── */}
            {selectedTenantDetail && (
                <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-[#071b45]/65 backdrop-blur-md animate-fadeIn">
                    <div className="bg-white rounded-[24px] shadow-2xl border border-indigo-100 max-w-xl w-full overflow-hidden flex flex-col font-sans animate-scaleUp">
                        <div
                            className="p-5 text-white flex items-center justify-between"
                            style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                                    <LuSparkles size={18} className="text-emerald-300" />
                                </div>
                                <div>
                                    <h3 className="text-base font-black text-white">
                                        Advance Prepayment Folio Breakdown
                                    </h3>
                                    <p className="text-xs text-blue-100 font-medium">
                                        {selectedTenantDetail.tenant_name} · {selectedTenantDetail.unit_name} (
                                        {selectedTenantDetail.location_name})
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedTenantDetail(null)}
                                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                            >
                                <LuX size={16} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                            {/* Summary Strip */}
                            <div className="grid grid-cols-3 gap-2.5 text-center">
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                                    <p className="text-[10px] font-black uppercase text-slate-400">Monthly Rent</p>
                                    <p className="text-xs font-black text-slate-800 mt-0.5 font-mono">
                                        {fmt(selectedTenantDetail.monthly_rent)}
                                    </p>
                                </div>
                                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                                    <p className="text-[10px] font-black uppercase text-emerald-700">
                                        Total Ahead ({tenantFolioMonths.length})
                                    </p>
                                    <p className="text-xs font-black text-emerald-700 mt-0.5 font-mono">
                                        {fmt(
                                            tenantFolioMonths.reduce(
                                                (s, x) => s + (Number(x.advance_paid) || 0),
                                                0
                                            )
                                        )}
                                    </p>
                                </div>
                                <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200">
                                    <p className="text-[10px] font-black uppercase text-indigo-700">Current Due</p>
                                    <p className="text-xs font-black text-indigo-800 mt-0.5 font-mono">
                                        {selectedTenantDetail.current_tenant_balance > 0
                                            ? fmt(selectedTenantDetail.current_tenant_balance)
                                            : '✓ Clear'}
                                    </p>
                                </div>
                            </div>

                            {/* All Future Months for this Tenant */}
                            {tenantFolioMonths.length > 0 && (
                                <div className="rounded-2xl border border-slate-200 overflow-hidden">
                                    <div className="px-3.5 py-2 bg-[#f8faff] border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-600">
                                        Scheduled Future Coverage ({tenantFolioMonths.length} entries)
                                    </div>
                                    <div className="divide-y divide-slate-100">
                                        {tenantFolioMonths.map((item) => (
                                            <div
                                                key={item.record_id}
                                                className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-2"
                                            >
                                                <div>
                                                    <span className="font-black text-slate-900">
                                                        {/^\d{4}-\d{2}$/.test(String(item.target_month || ''))
                                                            ? new Date(`${item.target_month}-02`).toLocaleDateString(
                                                                  'en-US',
                                                                  { month: 'long', year: 'numeric' }
                                                              )
                                                            : item.target_month}
                                                    </span>
                                                    <p className="text-[10px] text-slate-400 font-mono">
                                                        {item.receipt_code || '—'} · {item.payment_method}
                                                    </p>
                                                </div>
                                                <div className="text-right">
                                                    <span className="font-black font-mono text-emerald-700">
                                                        +{fmt(item.advance_paid)}
                                                    </span>
                                                    <p className="text-[10px] font-bold text-slate-500">
                                                        {item.status === 'Paid' ? '100% Covered' : item.status}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Details */}
                            <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2 text-xs">
                                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                    <span className="text-slate-500">Primary Receipt Code:</span>
                                    <span className="font-mono font-bold text-slate-800">
                                        {selectedTenantDetail.receipt_code || '—'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                    <span className="text-slate-500">Recorded On:</span>
                                    <span className="font-bold text-slate-800">
                                        {formatDateTime(selectedTenantDetail.payment_date).full}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between py-1">
                                    <span className="text-slate-500">Coverage Status:</span>
                                    <span className="font-black px-2.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                                        <FiCheck size={10} />
                                        <span>
                                            {selectedTenantDetail.status === 'Paid'
                                                ? 'Fully Cleared Ahead'
                                                : selectedTenantDetail.status}
                                        </span>
                                    </span>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                                {selectedTenantDetail.phone && selectedTenantDetail.phone !== '—' && (
                                    <a
                                        href={buildAdvanceWhatsAppLink(
                                            selectedTenantDetail.phone,
                                            selectedTenantDetail.tenant_name,
                                            selectedTenantDetail.advance_paid,
                                            selectedTenantDetail.target_month,
                                            selectedTenantDetail.unit_name
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex-1 py-2.5 px-4 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-xs transition hover:opacity-95 text-center flex items-center justify-center gap-1.5 shadow-sm"
                                    >
                                        <FiShare2 size={13} />
                                        <span>Send WhatsApp</span>
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedTenantDetail(null);
                                        setShowPayModal(true);
                                    }}
                                    className="py-2.5 px-4 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-black text-xs transition flex items-center gap-1.5"
                                >
                                    <FiPlus size={13} />
                                    <span>Record Another Month</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedTenantDetail(null)}
                                    className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs transition"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Record Advance Rent Modal ── */}
            {showPayModal && (
                <PaymentModal
                    isOpen={showPayModal}
                    onClose={() => setShowPayModal(false)}
                    tenants={tenants}
                    locationId={locationFilter !== 'all' ? Number(locationFilter) : null}
                    onPaymentRecorded={() => {
                        setShowPayModal(false);
                        loadData(true);
                    }}
                    initialMethod="Cash"
                />
            )}
        </div>
    );
}

export default function PrepaymentsPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-[400px] flex items-center justify-center text-xs text-slate-400 font-bold">
                    Loading Prepayments &amp; Advance Rent Ledger…
                </div>
            }
        >
            <PrepaymentsContent />
        </Suspense>
    );
}
