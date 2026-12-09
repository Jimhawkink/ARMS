'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
    getTenants, addTenant, updateTenant, deactivateTenant, deleteTenantPermanently, getUnits,
    getLocations, calculateUnpaidRent, generateMonthlyBills, getMoveInPayment,
    updateMoveInPayment, getAllTenantUnits, getTenantUnits, saveTenantUnits,
    getTenantMonthlyRentForMonth, parseComradesFromNotes,
    calculateMoveInProratedRent, getSettings
} from '@/lib/supabase';
import { hashPassword } from '@/lib/password';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import {
    FiArrowUpRight,
    FiDownload,
    FiFileText,
    FiLayers,
    FiPlus,
    FiPrinter,
    FiSave,
    FiTrash2,
    FiX,
} from 'react-icons/fi';
import {
    LuBuilding2,
    LuCalendar,
    LuChevronRight,
    LuFileSpreadsheet,
    LuFileText,
    LuHouse,
    LuKey,
    LuPhone,
    LuRefreshCw,
    LuSearch,
    LuShield,
    LuSlidersHorizontal,
    LuSparkles,
    LuTriangleAlert,
    LuUserPlus,
    LuUsers,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import {
    exportTenantsToExcel,
    exportTenantsToPDF,
    exportSingleTenantStatementPDF,
    type OrgProfileMeta,
} from '@/lib/exportTenantsExcel';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    UltraTenantsDataGrid,
    type TenantSortField,
    type TenantSubTab,
} from '@/components/tenants/UltraTenantsDataGrid';

const fmt = (n: number) => `KES ${(n || 0).toLocaleString()}`;
const today = new Date().toISOString().split('T')[0];
const currentMonth = new Date().toISOString().slice(0, 7);

// ── Avatar with gradient initials ─────────────────────────────────────────────
function TenantAvatar({ name, status, size = 36 }: { name: string; status: string; size?: number }) {
    const initials = (name || '?')
        .split(' ').slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || '?';
    const GRADIENTS = [
        'linear-gradient(135deg,#6366f1,#8b5cf6)',
        'linear-gradient(135deg,#0891b2,#06b6d4)',
        'linear-gradient(135deg,#059669,#10b981)',
        'linear-gradient(135deg,#d97706,#f59e0b)',
        'linear-gradient(135deg,#dc2626,#ef4444)',
        'linear-gradient(135deg,#7c3aed,#a855f7)',
        'linear-gradient(135deg,#0284c7,#38bdf8)',
        'linear-gradient(135deg,#15803d,#22c55e)',
    ];
    const idx = (name || '').charCodeAt(0) % GRADIENTS.length;
    const bg = status === 'Active' ? GRADIENTS[idx] : 'linear-gradient(135deg,#94a3b8,#64748b)';
    return (
        <div style={{
            width: size, height: size, borderRadius: '50%', background: bg,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontWeight: 900, fontSize: size * 0.35, letterSpacing: 0.5,
            flexShrink: 0, boxShadow: '0 2px 8px rgba(99,102,241,0.25)',
        }}>
            {initials}
        </div>
    );
}

// ── Months behind badge ────────────────────────────────────────────────────────
function MonthsBehindBadge({ moveInDate, arrears }: { moveInDate: string; arrears: number }) {
    if (arrears <= 0) return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            ✓ Up to Date
        </span>
    );
    const moveIn = moveInDate?.slice(0, 7) || '';
    let months = 0;
    if (moveIn && moveIn < currentMonth) {
        const s = new Date(moveIn + '-01');
        const e = new Date(currentMonth + '-01');
        months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
    }
    if (months <= 1) return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
            ⚠️ 1 mo overdue
        </span>
    );
    if (months === 2) return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
            🚨 2 mos overdue
        </span>
    );
    return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse whitespace-nowrap">
            ⚡ {months} mos critical
        </span>
    );
}

// ── Tenure helper ─────────────────────────────────────────────────────────────
function formatTenure(moveInDate: string): string {
    if (!moveInDate) return '—';
    const now = new Date();
    const moveIn = new Date(moveInDate);
    const diffMonths = (now.getFullYear() - moveIn.getFullYear()) * 12 + (now.getMonth() - moveIn.getMonth());
    if (diffMonths <= 0) return '🆕 This Month';
    if (diffMonths < 12) return `${diffMonths} mo${diffMonths > 1 ? 's' : ''}`;
    const years = (diffMonths / 12).toFixed(1);
    return `${years} yrs`;
}

export default function TenantsPage() {
    // ── Core Data State ──
    const [tenants, setTenants] = useState<any[]>([]);
    const [units, setUnits] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [tenantBalances, setTenantBalances] = useState<Record<number, number>>({});
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});

    // ── Interactive Sub-Tabs ──
    const [activeTab, setActiveTab] = useState<TenantSubTab>('directory');

    // ── Filter & Search State ──
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
    const [locationFilter, setLocationFilter] = useState<number | null>(null);
    const [arrearsFilter, setArrearsFilter] = useState<'all' | 'arrears' | 'clear' | 'critical'>('all');
    const [vacationOnly, setVacationOnly] = useState(false);
    const [multiRoomOnly, setMultiRoomOnly] = useState(false);
    const [sortBy, setSortBy] = useState<TenantSortField>('name');
    const [sortAsc, setSortAsc] = useState(true);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [subPage, setSubPage] = useState(1);
    useGlobalSearchSync((q) => { setSearch(q); setPage(1); setSubPage(1); });

    // ── Bulk Selection State ──
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

    // ── Modals State ──
    const [showModal, setShowModal] = useState(false);
    const [editItem, setEditItem] = useState<any>(null);
    const [modalStep, setModalStep] = useState<'identity' | 'units' | 'billing' | 'agreement'>('identity');
    const [saving, setSaving] = useState(false);
    const [globalLocationId, setGlobalLocationId] = useState<number | null>(null);
    const [expandedTenants, setExpandedTenants] = useState<Set<number>>(new Set());
    const [tenantDetails, setTenantDetails] = useState<Record<number, any>>({});
    const [tenantUnitsMap, setTenantUnitsMap] = useState<Record<number, any[]>>({});
    const [additionalUnits, setAdditionalUnits] = useState<Array<{ unit_id: number; rent: string }>>([])
    const [comradeEnabled, setComradeEnabled] = useState(false);
    const [comrades, setComrades] = useState<Array<{ name: string; phone: string; amount: string; start_month: string }>>([{ name: '', phone: '', amount: '1000', start_month: currentMonth }]);

    // Dossier Modal State
    const [dossierTenant, setDossierTenant] = useState<any | null>(null);

    // Add / Edit Form State
    const [form, setForm] = useState({
        tenant_name: '', phone: '', email: '', id_number: '',
        unit_id: 0, location_id: 0, monthly_rent: '', deposit_paid: '',
        move_in_date: today, billing_start_month: currentMonth,
        emergency_contact: '', emergency_phone: '', notes: '',
        password_hash: '',
        is_on_vacation: false, initial_payment: '',
    });

    // Agreement state
    const [agreementForm, setAgreementForm] = useState({
        issue: false,
        lease_start_date: today,
        lease_end_date: '',
        deposit_amount: '',
    });
    const [issuingAgreement, setIssuingAgreement] = useState(false);

    // ── Auto-derive PIN from last 6 digits of phone ──
    const derivePinFromPhone = (phone: string): string => {
        const digits = phone.replace(/\D/g, '');
        return digits.length >= 6 ? digits.slice(-6) : digits.slice(-digits.length) || '';
    };

    const toggleExpand = useCallback((tenantId: number) => {
        setExpandedTenants(prev => {
            const next = new Set(prev);
            if (next.has(tenantId)) next.delete(tenantId);
            else next.add(tenantId);
            return next;
        });
    }, []);

    const toggleSelectTenant = (id: number) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const loadData = useCallback(async (locId?: number | null) => {
        setLoading(true);
        topProgress.start();
        try {
            const [t, u, l, ur, settingsRows] = await Promise.all([
                getTenants(locId ?? undefined),
                getUnits(),
                getLocations(),
                calculateUnpaidRent(locId ?? undefined),
                getSettings().catch(() => []),
            ]);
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
            // Build real-balance map and detailed breakdown from calculateUnpaidRent
            const balMap: Record<number, number> = {};
            const detailsMap: Record<number, any> = {};
            (ur || []).forEach((item: any) => {
                balMap[item.tenant_id] = item.totalUnpaid || 0;
                detailsMap[item.tenant_id] = {
                    allMonths: item.allMonths || [],
                    unpaidMonths: item.unpaidMonths || [],
                    totalUnpaid: item.totalUnpaid || 0,
                    totalPaidAllTime: item.totalPaidAllTime || 0,
                    totalPenalty: item.totalPenalty || 0,
                    totalOwed: item.totalOwed || 0,
                };
            });
            setTenantBalances(balMap);
            setTenantDetails(detailsMap);
            setTenants(t || []);
            setUnits(u || []);
            setLocations(l || []);

            // Fetch multi-room assignments for display
            try {
                const tenantIds = (t || []).map((x: any) => x.tenant_id);
                const tu = tenantIds.length > 0 ? await getAllTenantUnits(tenantIds) : [];
                const tuMap: Record<number, any[]> = {};
                tu.forEach((item: any) => {
                    if (!tuMap[item.tenant_id]) tuMap[item.tenant_id] = [];
                    tuMap[item.tenant_id].push(item);
                });
                setTenantUnitsMap(tuMap);
            } catch { /* junction table graceful fallback */ }
        } catch { toast.error('Failed to load tenants'); } finally { topProgress.done(); }
        setLoading(false);
    }, []);

    useEffect(() => {
        const saved = localStorage.getItem('arms_location');
        const lid = saved ? parseInt(saved) : null;
        setGlobalLocationId(lid);
        loadData(lid);
        const handler = (e: any) => { setGlobalLocationId(e.detail); loadData(e.detail); };
        window.addEventListener('arms-location-change', handler);
        return () => window.removeEventListener('arms-location-change', handler);
    }, [loadData]);

    // ── Sync all tenant balances by generating missing bills ──
    const handleSyncBalances = async () => {
        setSyncing(true);
        topProgress.start();
        try {
            const result = await generateMonthlyBills(currentMonth, globalLocationId ?? undefined);
            toast.success(`✅ Synced! ${result.generated} bills generated, ${result.catchUpMonths || 0} catch-up months processed.`);
            loadData(globalLocationId);
        } catch (err: any) { toast.error(err.message || 'Sync failed'); } finally {
            topProgress.done();
        }
        setSyncing(false);
    };

    // ── Shared Tenant Export Mapper (Excel & PDF) ──
    const buildExportRows = (itemsToExport: any[]) => {
        const cm = new Date().toISOString().slice(0, 7);
        return itemsToExport.map((tenant, idx) => {
            const bal = tenantBalances[tenant.tenant_id] ?? tenant.balance ?? 0;
            const det = tenantDetails[tenant.tenant_id];
            const moveIn = tenant.move_in_date?.slice(0, 7) || '';
            let monthsBehind = 0;
            if (moveIn && moveIn < cm) {
                const s = new Date(moveIn + '-01');
                const e = new Date(cm + '-01');
                monthsBehind = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
            }
            const allUnits = tenantUnitsMap[tenant.tenant_id];
            const unitName =
                allUnits && allUnits.length > 0
                    ? allUnits.map((u: any) => u.arms_units?.unit_name || u.unit_name || '').filter(Boolean).join(' + ')
                    : tenant.arms_units?.unit_name || '';
            return {
                no: idx + 1,
                folioId: `TEN-${String(tenant.tenant_id).padStart(4, '0')}`,
                name: tenant.tenant_name || '',
                phone: tenant.phone || '',
                email: tenant.email || '',
                idNumber: tenant.id_number || '',
                unit: unitName,
                location: tenant.arms_locations?.location_name || '',
                moveInDate: tenant.move_in_date ? new Date(tenant.move_in_date).toLocaleDateString('en-KE') : '',
                status: tenant.status || '',
                monthlyRent: Number(tenant.monthly_rent) || 0,
                depositHeld: Number(tenant.deposit_paid) || 0,
                totalOwed: det?.totalOwed || 0,
                totalPaid: det?.totalPaidAllTime || 0,
                penalty: det?.totalPenalty || 0,
                outstandingBalance: bal,
                monthsBehind,
            };
        });
    };

    // ── Excel Export (Ultra-Premium Workbook) ──
    const handleExportExcel = async (exportSubset?: any[]) => {
        const itemsToExport = exportSubset || filtered;
        if (itemsToExport.length === 0) { toast.error('No tenants to export'); return; }
        setExporting(true);
        const t = toast.loading(`Generating Executive Excel for ${itemsToExport.length} tenants…`);
        try {
            const rows = buildExportRows(itemsToExport);
            const title = `Tenant Portfolio & Balance Schedule — ${new Date().toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}`;
            await exportTenantsToExcel(rows, title, 'ARMS Admin', orgProfile);
            toast.success(`Exported ${rows.length} tenants to Ultra Excel!`, { id: t });
        } catch (err: any) {
            toast.error(err.message || 'Export failed', { id: t });
        }
        setExporting(false);
    };

    // ── PDF Export (Executive Print-Ready Report) ──
    const handleExportPDF = (exportSubset?: any[]) => {
        const itemsToExport = exportSubset || filtered;
        if (itemsToExport.length === 0) { toast.error('No tenants to export'); return; }
        const rows = buildExportRows(itemsToExport);
        const title = `Tenant Portfolio & Balance Schedule — ${new Date().toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}`;
        exportTenantsToPDF(rows, title, 'ARMS Admin', orgProfile);
    };

    // ── Derived KPI Metrics ──
    const activeTenants = tenants.filter(t => t.status === 'Active');
    const inactiveTenants = tenants.filter(t => t.status !== 'Active');
    const todayTenants = tenants.filter(t => (t.move_in_date || '').startsWith(today));
    const withArrearsTenants = activeTenants.filter(t => (tenantBalances[t.tenant_id] ?? t.balance ?? 0) > 0);
    const criticalArrearsTenants = activeTenants.filter(t => {
        const bal = tenantBalances[t.tenant_id] ?? t.balance ?? 0;
        if (bal <= 0) return false;
        const moveIn = t.move_in_date?.slice(0, 7) || '';
        if (!moveIn) return false;
        const s = new Date(moveIn + '-01');
        const e = new Date(currentMonth + '-01');
        const months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
        return months >= 3;
    });
    const totalArrears = activeTenants.reduce((s, t) => s + (tenantBalances[t.tenant_id] ?? t.balance ?? 0), 0);
    const vacationTenants = activeTenants.filter(t => t.is_on_vacation);
    const totalDeposits = activeTenants.reduce((s, t) => s + (Number(t.deposit_paid) || 0), 0);
    const totalMonthlyRoll = activeTenants.reduce((s, t) => s + (Number(t.monthly_rent) || 0), 0);

    // Location property breakdown stats
    const locationStats = useMemo(() => {
        const map: Record<number, { id: number; name: string; count: number; arrears: number; totalRent: number }> = {};
        locations.forEach(l => { map[l.location_id] = { id: l.location_id, name: l.location_name, count: 0, arrears: 0, totalRent: 0 }; });
        activeTenants.forEach(t => {
            if (map[t.location_id]) {
                map[t.location_id].count++;
                map[t.location_id].arrears += tenantBalances[t.tenant_id] ?? t.balance ?? 0;
                map[t.location_id].totalRent += Number(t.monthly_rent) || 0;
            }
        });
        return Object.values(map).filter(l => l.count > 0);
    }, [activeTenants, locations, tenantBalances]);

    const handleSortColumn = (field: TenantSortField) => {
        if (sortBy === field) {
            setSortAsc((prev) => !prev);
        } else {
            setSortBy(field);
            setSortAsc(field === 'name' || field === 'location' || field === 'id');
        }
        setPage(1);
    };

    const clearAllFilters = () => {
        setSearch('');
        setStatusFilter('All');
        setLocationFilter(null);
        setArrearsFilter('all');
        setVacationOnly(false);
        setMultiRoomOnly(false);
        setPage(1);
        setSubPage(1);
    };

    const hasActiveFilters = Boolean(
        search.trim() ||
        statusFilter !== 'All' ||
        locationFilter !== null ||
        arrearsFilter !== 'all' ||
        vacationOnly ||
        multiRoomOnly
    );

    const clearTenantsCount = activeTenants.filter(
        (t) => (tenantBalances[t.tenant_id] ?? t.balance ?? 0) === 0
    ).length;

    const multiRoomCount = activeTenants.filter(
        (t) => (tenantUnitsMap[t.tenant_id]?.length || 0) > 1
    ).length;

    // ── Filtered, Sorted, Paginated Data ──
    const filtered = useMemo(() => {
        let items = [...tenants];
        if (statusFilter !== 'All') items = items.filter(t => t.status === statusFilter);
        if (locationFilter) items = items.filter(t => t.location_id === locationFilter);
        if (arrearsFilter === 'arrears') items = items.filter(t => (tenantBalances[t.tenant_id] ?? t.balance ?? 0) > 0);
        if (arrearsFilter === 'clear') items = items.filter(t => (tenantBalances[t.tenant_id] ?? t.balance ?? 0) === 0);
        if (arrearsFilter === 'critical') {
            items = items.filter(t => {
                const bal = tenantBalances[t.tenant_id] ?? t.balance ?? 0;
                if (bal <= 0) return false;
                const moveIn = t.move_in_date?.slice(0, 7) || '';
                if (!moveIn) return false;
                const s = new Date(moveIn + '-01');
                const e = new Date(currentMonth + '-01');
                return (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()) >= 3;
            });
        }
        if (vacationOnly) items = items.filter(t => t.is_on_vacation);
        if (multiRoomOnly) items = items.filter(t => (tenantUnitsMap[t.tenant_id]?.length || 0) > 1);

        if (search.trim()) {
            const s = search.toLowerCase().trim();
            items = items.filter(t =>
                t.tenant_name?.toLowerCase().includes(s) ||
                t.phone?.includes(s) ||
                t.id_number?.includes(s) ||
                t.email?.toLowerCase().includes(s) ||
                t.arms_units?.unit_name?.toLowerCase().includes(s) ||
                t.arms_locations?.location_name?.toLowerCase().includes(s) ||
                `ten-${String(t.tenant_id).padStart(4, '0')}`.includes(s)
            );
        }

        const dir = sortAsc ? 1 : -1;
        items.sort((a, b) => {
            if (sortBy === 'id') return (Number(a.tenant_id) - Number(b.tenant_id)) * dir;
            if (sortBy === 'balance') {
                return ((tenantBalances[a.tenant_id] ?? a.balance ?? 0) - (tenantBalances[b.tenant_id] ?? b.balance ?? 0)) * dir;
            }
            if (sortBy === 'rent') return ((Number(a.monthly_rent) || 0) - (Number(b.monthly_rent) || 0)) * dir;
            if (sortBy === 'movein') return (a.move_in_date || '').localeCompare(b.move_in_date || '') * dir;
            if (sortBy === 'location') {
                return (a.arms_locations?.location_name || '').localeCompare(b.arms_locations?.location_name || '') * dir;
            }
            if (sortBy === 'paid') {
                return ((tenantDetails[a.tenant_id]?.totalPaidAllTime || 0) - (tenantDetails[b.tenant_id]?.totalPaidAllTime || 0)) * dir;
            }
            if (sortBy === 'status') return (a.status || '').localeCompare(b.status || '') * dir;
            return (a.tenant_name || '').localeCompare(b.tenant_name || '') * dir;
        });

        return items;
    }, [tenants, statusFilter, locationFilter, arrearsFilter, vacationOnly, multiRoomOnly, search, sortBy, sortAsc, tenantBalances, tenantDetails, tenantUnitsMap]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    // ── Bulk Selection helpers ──
    const allPaginatedSelected = paginated.length > 0 && paginated.every(t => selectedIds.has(t.tenant_id));
    const toggleSelectAllPaginated = () => {
        if (allPaginatedSelected) {
            setSelectedIds(prev => {
                const next = new Set(prev);
                paginated.forEach(t => next.delete(t.tenant_id));
                return next;
            });
        } else {
            setSelectedIds(prev => {
                const next = new Set(prev);
                paginated.forEach(t => next.add(t.tenant_id));
                return next;
            });
        }
    };

    // ── Available Units for Modal ──
    const activeTenantIdSet = new Set(
        tenants.filter(t => t.status === 'Active').map(t => t.tenant_id)
    );
    const occupiedUnitIds = new Set(
        tenants.filter(t => t.status === 'Active' && t.unit_id).map(t => t.unit_id)
    );
    const allOccupiedUnitIds = new Set(occupiedUnitIds);
    Object.entries(tenantUnitsMap).forEach(([tenantId, tuList]) => {
        if (activeTenantIdSet.has(Number(tenantId))) {
            tuList.forEach(tu => allOccupiedUnitIds.add(tu.unit_id));
        }
    });
    const editTenantUnitIds = new Set(
        editItem ? (tenantUnitsMap[editItem.tenant_id] || []).map((tu: any) => tu.unit_id) : []
    );
    const selectedAdditionalIds = new Set(additionalUnits.map(au => au.unit_id).filter(Boolean));

    const availableUnits = units.filter(u =>
        u.location_id === form.location_id && (
            (!allOccupiedUnitIds.has(u.unit_id) && u.status !== 'Maintenance') ||
            u.unit_id === editItem?.unit_id ||
            editTenantUnitIds.has(u.unit_id)
        ) && !selectedAdditionalIds.has(u.unit_id)
    );

    const availableForAdditional = (excludeIdx: number) => units.filter(u =>
        u.location_id === form.location_id && (
            (!allOccupiedUnitIds.has(u.unit_id) && u.status !== 'Maintenance') ||
            editTenantUnitIds.has(u.unit_id)
        ) &&
        u.unit_id !== form.unit_id &&
        !additionalUnits.some((au, i) => i !== excludeIdx && au.unit_id === u.unit_id)
    );

    const toUnitSelectOptions = (unitList: any[]): AuroraSelectOption[] =>
        unitList.map((u) => {
            const isCurrent = u.unit_id === editItem?.unit_id || editTenantUnitIds.has(u.unit_id);
            return {
                value: u.unit_id,
                label: u.unit_name,
                subtitle: `${u.unit_type || 'Standard Room'}${u.floor_number ? ` · Floor ${u.floor_number}` : ''} · ${
                    isCurrent ? 'Current Assigned' : 'Vacant Ready'
                }`,
                badge: `${fmt(u.monthly_rent || 0)}/mo`,
                badgeTone: isCurrent ? 'purple' : 'emerald',
            };
        });

    const estateFilterOptions: AuroraSelectOption[] = useMemo(
        () => [
            {
                value: '',
                label: `All Estates (${locations.length})`,
                subtitle: `${activeTenants.length} active leases portfolio-wide`,
                badge: 'All',
                badgeTone: 'blue',
            },
            ...locations.map((l) => {
                const count = activeTenants.filter((t) => t.location_id === l.location_id).length;
                return {
                    value: l.location_id,
                    label: l.location_name,
                    subtitle: l.address || 'Rental Property Estate',
                    badge: `${count} active`,
                    badgeTone: (count > 0 ? 'emerald' : 'slate') as AuroraSelectOption['badgeTone'],
                };
            }),
        ],
        [locations, activeTenants]
    );

    const sortSelectOptions: AuroraSelectOption[] = [
        { value: 'name', label: 'Sort: Tenant Name', subtitle: 'Alphabetical A–Z order', badge: 'A–Z', badgeTone: 'purple' },
        { value: 'balance', label: 'Sort: FIFO Balance Due', subtitle: 'Highest debt exposure', badge: 'Debt', badgeTone: 'rose' },
        { value: 'rent', label: 'Sort: Monthly Rent', subtitle: 'Highest monthly rent first', badge: 'Rent', badgeTone: 'blue' },
        { value: 'paid', label: 'Sort: Paid All-Time', subtitle: 'Cumulative collections', badge: 'Paid', badgeTone: 'emerald' },
        { value: 'movein', label: 'Sort: Move-In Date', subtitle: 'Lease admission chronology', badge: 'Date', badgeTone: 'amber' },
        { value: 'location', label: 'Sort: Estate / Property', subtitle: 'Grouped by property', badge: 'Estate', badgeTone: 'blue' },
        { value: 'id', label: 'Sort: Folio ID', subtitle: 'TEN sequence order', badge: 'ID', badgeTone: 'slate' },
    ];

    const modalPropertyOptions: AuroraSelectOption[] = useMemo(
        () =>
            locations.map((l) => {
                const vacCount = units.filter(
                    (u) =>
                        u.location_id === l.location_id &&
                        ((!allOccupiedUnitIds.has(u.unit_id) && u.status !== 'Maintenance') ||
                            u.unit_id === editItem?.unit_id ||
                            editTenantUnitIds.has(u.unit_id))
                ).length;
                return {
                    value: l.location_id,
                    label: l.location_name,
                    subtitle: vacCount > 0 ? `${vacCount} unit${vacCount === 1 ? '' : 's'} available` : 'No vacant units',
                    badge: `${vacCount} open`,
                    badgeTone: (vacCount > 0 ? 'emerald' : 'amber') as AuroraSelectOption['badgeTone'],
                };
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [locations, units, tenants, tenantUnitsMap, editItem]
    );

    const openAdd = () => {
        setEditItem(null);
        setModalStep('identity');
        setAdditionalUnits([]);
        setComradeEnabled(false);
        setComrades([{ name: '', phone: '', amount: '1000', start_month: currentMonth }]);
        setForm({
            tenant_name: '', phone: '', email: '', id_number: '',
            unit_id: 0, location_id: globalLocationId || locations[0]?.location_id || 0,
            monthly_rent: '', deposit_paid: '', move_in_date: today, billing_start_month: currentMonth,
            emergency_contact: '', emergency_phone: '', notes: '',
            password_hash: '',
            is_on_vacation: false,
            initial_payment: '',
        });
        setAgreementForm({ issue: false, lease_start_date: today, lease_end_date: '', deposit_amount: '' });
        setShowModal(true);
    };

    const openEdit = async (t: any) => {
        setEditItem(t);
        setModalStep('identity');
        const moveInPmt = await getMoveInPayment(t.tenant_id);
        let loadedAdditional: Array<{ unit_id: number; rent: string }> = [];
        try {
            const tuList = await getTenantUnits(t.tenant_id);
            loadedAdditional = tuList
                .filter((tu: any) => !tu.is_primary && tu.unit_id !== t.unit_id)
                .map((tu: any) => ({ unit_id: tu.unit_id, rent: String(tu.custom_rent || 0) }));
        } catch { /* multi-room table check */ }
        setAdditionalUnits(loadedAdditional);

        // Parse comrades from notes if saved
        let loadedComrades: Array<{ name: string; phone: string; amount: string; start_month: string }> = [];
        let isComradeActive = false;
        const cleanNotes = (t.notes || '').replace(/\n?\[COMRADES:[\s\S]*?\]/, '').trim();
        const parsed = parseComradesFromNotes(t.notes);
        if (parsed.length > 0) {
            isComradeActive = true;
            loadedComrades = parsed.map(c => ({
                name: c.name || '',
                phone: c.phone || '',
                amount: String(c.amount || '1000'),
                start_month: c.start_month || currentMonth,
            }));
        }
        if (loadedComrades.length === 0) loadedComrades = [{ name: '', phone: '', amount: '1000', start_month: currentMonth }];
        setComradeEnabled(isComradeActive);
        setComrades(loadedComrades);

        const totalRent = t.monthly_rent || 0;
        const additionalRentSum = loadedAdditional.reduce((s, au) => s + (parseFloat(au.rent) || 0), 0);
        const comradeRentSum = isComradeActive ? loadedComrades.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0) : 0;
        const primaryRent = totalRent - additionalRentSum - comradeRentSum;

        setForm({
            tenant_name: t.tenant_name, phone: t.phone || '', email: t.email || '', id_number: t.id_number || '',
            unit_id: t.unit_id || 0, location_id: t.location_id || 0,
            monthly_rent: String(primaryRent > 0 ? primaryRent : totalRent),
            deposit_paid: String(t.deposit_paid || ''),
            move_in_date: t.move_in_date || '', billing_start_month: t.billing_start_month || t.move_in_date?.slice(0, 7) || '',
            emergency_contact: t.emergency_contact || '', emergency_phone: t.emergency_phone || '', notes: cleanNotes,
            password_hash: '',
            is_on_vacation: t.is_on_vacation || false,
            initial_payment: moveInPmt ? String(moveInPmt.amount) : '',
        });
        setShowModal(true);
    };

    const totalAdditionalRent = additionalUnits.reduce((s, au) => s + (parseFloat(au.rent) || 0), 0);
    const primaryRentNum = parseFloat(form.monthly_rent) || 0;
    const totalComradeAddedRent = comradeEnabled
        ? comrades.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0)
        : 0;
    const totalCombinedRent = primaryRentNum + totalAdditionalRent + totalComradeAddedRent;
    const totalRoomCount = 1 + additionalUnits.filter(au => au.unit_id > 0).length;

    // Real-time Move-In Admission Proration calculation
    const moveInProration = useMemo(() => {
        if (!form.move_in_date || totalCombinedRent <= 0) return null;
        const billingMonth = form.billing_start_month || form.move_in_date.slice(0, 7);
        return calculateMoveInProratedRent(totalCombinedRent, billingMonth, form.move_in_date);
    }, [form.move_in_date, form.billing_start_month, totalCombinedRent]);

    // ── Save Tenant Logic ──
    const handleSave = async () => {
        if (!form.tenant_name.trim()) { toast.error('Full legal name is required'); setModalStep('identity'); return; }
        if (!form.phone.trim()) { toast.error('Phone number is required'); setModalStep('identity'); return; }
        if (!form.location_id) { toast.error('Please select a property'); setModalStep('units'); return; }
        if (!form.unit_id) { toast.error('Please assign a primary unit'); setModalStep('units'); return; }
        if (!form.monthly_rent) { toast.error('Please enter primary room rent'); setModalStep('units'); return; }

        for (let i = 0; i < additionalUnits.length; i++) {
            const au = additionalUnits[i];
            if (!au.unit_id) { toast.error(`Please select room #${i + 2}`); setModalStep('units'); return; }
            if (!au.rent || isNaN(parseFloat(au.rent)) || parseFloat(au.rent) < 0) {
                toast.error(`Please enter valid rent for room #${i + 2}`); setModalStep('units'); return;
            }
        }

        const isEdit = Boolean(editItem);
        if (isEdit) setShowModal(false);
        setSaving(true);
        topProgress.start();

        try {
            const capturedAdditionalUnits = [...additionalUnits];
            const payload: any = {
                tenant_name: form.tenant_name.trim(),
                phone: form.phone.trim(),
                email: form.email.trim() || null,
                id_number: form.id_number.trim() || null,
                unit_id: form.unit_id,
                location_id: form.location_id,
                location_name: locations.find(l => l.location_id === form.location_id)?.location_name || '',
                monthly_rent: totalCombinedRent,
                deposit_paid: parseFloat(form.deposit_paid) || 0,
                move_in_date: form.move_in_date,
                emergency_contact: form.emergency_contact.trim() || null,
                emergency_phone: form.emergency_phone.trim() || null,
                notes: (() => {
                    let clean = (form.notes || '').replace(/\n?\[COMRADES:[\s\S]*?\]/, '').trim();
                    if (comradeEnabled && comrades.some(c => c.name.trim() || c.amount.trim())) {
                        const valid = comrades.filter(c => c.name.trim() || c.amount.trim());
                        const ci = valid.map((c, i) => {
                            const sm = c.start_month ? ` | From: ${c.start_month}` : ` | From: ${currentMonth}`;
                            return `Comrade ${i+1}: ${c.name.trim() || 'Unnamed'} | ${c.phone.trim() || 'N/A'} | +KES ${c.amount.trim() || '0'}${sm}`;
                        }).join(' | ');
                        clean = (clean ? clean + '\n' : '') + `[COMRADES: ${ci}]`;
                    }
                    return clean || null;
                })(),
                is_on_vacation: form.is_on_vacation,
            };

            const autoPin = derivePinFromPhone(form.phone);
            const pinValue = form.password_hash?.trim() || autoPin;

            if (!pinValue) {
                delete payload.password_hash;
                delete payload.mobile_pin;
            } else {
                const hashed = await hashPassword(pinValue);
                payload.password_hash = hashed;
                payload.mobile_pin = pinValue;
            }

            if (isEdit) {
                const { location_name: _ln, ...tenantDbPayload } = payload;
                await updateTenant(editItem.tenant_id, tenantDbPayload);
                if (form.initial_payment !== '') {
                    await updateMoveInPayment(
                        editItem.tenant_id,
                        parseFloat(form.initial_payment) || 0,
                        Number(form.location_id || editItem.location_id || 0)
                    );
                }
                const junctionUnits = [
                    { unit_id: form.unit_id, custom_rent: primaryRentNum + totalComradeAddedRent, is_primary: true },
                    ...capturedAdditionalUnits.map(au => ({
                        unit_id: au.unit_id, custom_rent: parseFloat(au.rent) || 0, is_primary: false,
                    })),
                ];
                await saveTenantUnits(editItem.tenant_id, junctionUnits);
                toast.success(`✅ Tenant updated! (${totalRoomCount} room${totalRoomCount > 1 ? 's' : ''})`);
            } else {
                const addPayload = {
                    ...payload,
                    billing_start_month: form.billing_start_month,
                    initial_payment: parseFloat(form.initial_payment || '0'),
                    additional_units: capturedAdditionalUnits.map(au => ({
                        unit_id: au.unit_id, rent: parseFloat(au.rent) || 0,
                    })),
                };
                const newTenant = await addTenant(addPayload);
                toast.success(`✅ Tenant registered with ${totalRoomCount} room${totalRoomCount > 1 ? 's' : ''}! Bills auto-generated.`);
                setShowModal(false);

                // Issue agreement if requested
                if (agreementForm.issue && newTenant?.tenant_id) {
                    setIssuingAgreement(true);
                    try {
                        const user = JSON.parse(localStorage.getItem('arms_user') || '{}');
                        const unitName = units.find((u: any) => u.unit_id === form.unit_id)?.unit_name || '';

                        let templateId = null;
                        let templateSnapshot = null;
                        try {
                            const tmplRes = await fetch('/api/agreements/template');
                            if (tmplRes.ok) {
                                const tmplData = await tmplRes.json();
                                const tmpl = tmplData.template || (tmplData.templates && tmplData.templates[0]);
                                if (tmpl) {
                                    templateId = tmpl.template_id;
                                    const filled = (tmpl.content || '').replace(/\{\{tenant_name\}\}/g, newTenant.tenant_name || '')
                                        .replace(/\{\{unit_name\}\}/g, unitName)
                                        .replace(/\{\{location_name\}\}/g, payload.location_name || '')
                                        .replace(/\{\{lease_start_date\}\}/g, agreementForm.lease_start_date || '')
                                        .replace(/\{\{lease_end_date\}\}/g, agreementForm.lease_end_date || '')
                                        .replace(/\{\{monthly_rent\}\}/g, `KES ${parseFloat(form.monthly_rent || '0').toLocaleString()}`)
                                        .replace(/\{\{deposit_amount\}\}/g, `KES ${parseFloat(agreementForm.deposit_amount || form.deposit_paid || '0').toLocaleString()}`)
                                        .replace(/\{\{admin_name\}\}/g, tmpl.admin_name || user.name || 'Admin');
                                    templateSnapshot = {
                                        content:    filled,
                                        title:      tmpl.title,
                                        admin_name: tmpl.admin_name || user.name || 'Admin',
                                        admin_title: tmpl.admin_title || 'Property Manager',
                                        admin_signature_url: tmpl.admin_signature_url || null,
                                        version:    tmpl.version,
                                    };
                                }
                            }
                        } catch { /* template fallback */ }

                        await fetch('/api/agreements/sign', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                tenant_id:        newTenant.tenant_id,
                                template_id:      templateId,
                                location_id:      payload.location_id,
                                lease_start_date: agreementForm.lease_start_date,
                                lease_end_date:   agreementForm.lease_end_date || null,
                                monthly_rent:     parseFloat(form.monthly_rent || '0'),
                                deposit_amount:   parseFloat(agreementForm.deposit_amount || form.deposit_paid || '0'),
                                unit_name:        unitName,
                                issued_by:        user.name || 'Admin',
                                agreement_snapshot: templateSnapshot,
                            }),
                        });
                        toast.success('📋 Agreement issued — tenant will sign on mobile app');
                    } catch { toast.error('Agreement issue failed — try from Agreements page'); }
                    setIssuingAgreement(false);
                }
            }
            setSaving(false);
            topProgress.done();
            loadData(globalLocationId);
        } catch (err: any) {
            toast.error(err.message || 'Save failed');
            if (isEdit) setShowModal(true);
            setSaving(false);
            topProgress.done();
        }
    };

    const handleDeactivate = async (id: number, name: string) => {
        const roomCount = tenantUnitsMap[id]?.length || 1;
        const roomText = roomCount > 1 ? `${roomCount} rooms` : 'their unit';
        if (!confirm(`Move out ${name}?\n\nThis will:\n• Mark ${roomText} as vacant\n• Block their mobile app access\n\nIf they return later, re-register them to restore access.`)) return;
        try {
            await deactivateTenant(id);
            toast.success(`${name} moved out. Mobile app access blocked.`);
            loadData(globalLocationId);
        } catch (err: any) {
            toast.error(err?.message || err?.error_description || 'Move-out failed');
        }
    };

    const handleDeletePermanently = async (id: number, name: string) => {
        if (!confirm(`⚠️ PERMANENTLY DELETE ${name}?\n\nThis will:\n• Remove them from the system entirely\n• Vacate all assigned rooms\n\nThis CANNOT be undone. Are you sure?`)) return;
        try {
            await deleteTenantPermanently(id);
            toast.success(`${name} permanently deleted.`);
            loadData(globalLocationId);
        } catch (err: any) {
            toast.error(err?.message || err?.error_description || 'Delete failed');
        }
    };

    if (loading) return (
        <div className="flex flex-col items-center justify-center min-h-[420px] gap-3">
            <div className="relative">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-lg" style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                    👥
                </div>
                <div className="absolute -inset-2.5 rounded-3xl border-2 border-indigo-300 animate-ping opacity-30" />
            </div>
            <p className="text-sm font-black text-slate-700 tracking-tight mt-2">Loading Tenant Portfolio…</p>
            <p className="text-xs text-slate-400">Synchronizing balances, FIFO ledgers & multi-room units</p>
        </div>
    );

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 pb-16 font-sans text-slate-800">
            {/* ══════════════════════════════════════════════════════════════════════
                1. EXECUTIVE AURORA COMMAND HEADER
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md flex-shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                    >
                        <LuUsers size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                                Tenant Portfolio &amp; Identity Master
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                LIVE FIFO LEDGER
                            </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 font-medium mt-1">
                            <span>
                                <b className="text-slate-800">{activeTenants.length}</b> active leases ·{' '}
                                <b className="text-slate-700">{inactiveTenants.length}</b> archived
                            </span>
                            {withArrearsTenants.length > 0 && (
                                <span className="font-black text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200 text-[11px]">
                                    {withArrearsTenants.length} in debt ({fmt(totalArrears)})
                                </span>
                            )}
                            {todayTenants.length > 0 && (
                                <span className="font-black text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 text-[11px]">
                                    {todayTenants.length} moved in today
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => loadData(globalLocationId)}
                        title="Reload latest data"
                        className="w-10 h-10 rounded-full bg-[#f1f6fd] border border-blue-200/80 text-blue-700 hover:bg-blue-600 hover:text-white flex items-center justify-center transition shadow-xs"
                    >
                        <LuRefreshCw size={15} />
                    </button>

                    <button
                        type="button"
                        onClick={handleSyncBalances}
                        disabled={syncing}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-amber-800 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 hover:border-amber-400 transition shadow-xs disabled:opacity-60"
                    >
                        <LuSparkles size={13} className="text-amber-600" />
                        <span>{syncing ? 'Syncing…' : 'Sync FIFO Balances'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExportExcel()}
                        disabled={exporting}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] hover:scale-[1.02] transition disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #059669 0%, #10b981 100%)' }}
                    >
                        <LuFileSpreadsheet size={14} />
                        <span>{exporting ? 'Exporting…' : `Excel (${filtered.length})`}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleExportPDF()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-black text-white shadow-[0_6px_16px_rgba(225,29,72,0.28)] hover:scale-[1.02] transition"
                        style={{ background: 'linear-gradient(95deg, #be123c 0%, #e11d48 55%, #7c3aed 100%)' }}
                    >
                        <LuFileText size={14} />
                        <span>Export PDF</span>
                    </button>

                    <button
                        type="button"
                        onClick={openAdd}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.38)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #7c3aed 100%)' }}
                    >
                        <FiPlus size={15} />
                        <span>Register Tenant</span>
                    </button>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                2. 8 SYMMETRIC ULTRA 3D-ORB PEARL HERO CARDS
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuUsers size={20} />}
                    value={String(tenants.length)}
                    label="Total Tenant Portfolio"
                    sublabel={`${activeTenants.length} active leases · ${inactiveTenants.length} archived`}
                    badge="All Folios"
                    trendSeries={locationStats.map((l) => l.count)}
                    onClick={() => {
                        setStatusFilter('All');
                        setArrearsFilter('all');
                        setActiveTab('directory');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuHouse size={20} />}
                    value={String(activeTenants.length)}
                    label="Active Occupied Units"
                    sublabel={`${units.length} total configured units`}
                    badge={`${Math.round((activeTenants.length / Math.max(1, units.length)) * 100)}% Occupied`}
                    trendSeries={locationStats.map((l) => l.totalRent)}
                    onClick={() => {
                        setStatusFilter('Active');
                        setArrearsFilter('all');
                        setActiveTab('directory');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuWallet size={20} />}
                    value={fmt(totalMonthlyRoll)}
                    label="Recurring Monthly Roll"
                    sublabel={`${multiRoomCount} multi-room tenant${multiRoomCount === 1 ? '' : 's'}`}
                    badge="Per Month"
                    trendSeries={locationStats.map((l) => l.totalRent)}
                    onClick={() => setActiveTab('clusters')}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuUserPlus size={20} />}
                    value={String(todayTenants.length)}
                    label="Moved In Today"
                    sublabel={`Admission date ${today}`}
                    badge={todayTenants.length > 0 ? 'Live Today' : 'Quiet'}
                    pulse={todayTenants.length > 0}
                    onClick={() => {
                        setSearch(today);
                        setActiveTab('directory');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuTriangleAlert size={20} />}
                    value={String(withArrearsTenants.length)}
                    label="Tenants in Arrears"
                    sublabel={`${criticalArrearsTenants.length} critical (3+ months behind)`}
                    badge={`${Math.round((withArrearsTenants.length / Math.max(1, activeTenants.length)) * 100)}% Due`}
                    pulse={withArrearsTenants.length > 0}
                    trendSeries={locationStats.map((l) => l.arrears)}
                    onClick={() => {
                        setArrearsFilter('arrears');
                        setActiveTab('arrears');
                        setPage(1);
                        setSubPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuWallet size={20} />}
                    value={fmt(totalArrears)}
                    label="Cumulative Arrears"
                    sublabel={`Cleared rate: ${clearTenantsCount}/${activeTenants.length} settled`}
                    badge="FIFO Owed"
                    trendSeries={locationStats.map((l) => l.arrears)}
                    onClick={() => {
                        setArrearsFilter('arrears');
                        setActiveTab('arrears');
                        setPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuCalendar size={20} />}
                    value={String(vacationTenants.length)}
                    label="Students on Vacation"
                    sublabel="May–Aug 50% seasonal rate"
                    badge="50% Rate"
                    onClick={() => {
                        setActiveTab('vacation');
                        setSubPage(1);
                    }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuShield size={20} />}
                    value={fmt(totalDeposits)}
                    label="Security Deposits Held"
                    sublabel="Protected reserve fund"
                    badge="Escrow"
                    onClick={() => setActiveTab('analytics')}
                />
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                3. EXECUTIVE AURORA OMNI-SEARCH & CONTROL DECK
            ══════════════════════════════════════════════════════════════════════ */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_28px_rgba(15,40,90,0.07)] space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                    {/* Icon-Badged Omni Search */}
                    <div className="relative flex-1 min-w-[240px]">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg bg-gradient-to-br from-[#071b45] to-indigo-600 text-white flex items-center justify-center shadow-xs pointer-events-none">
                            <LuSearch size={12} />
                        </span>
                        <input
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Search name, TEN-0001 folio, phone, national ID, unit, estate…"
                            className="w-full pl-10 pr-8 py-2.5 bg-[#f8faff] border border-blue-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 transition-all"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    setPage(1);
                                }}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200/80 text-slate-600 hover:text-slate-900 flex items-center justify-center"
                            >
                                <LuX size={11} />
                            </button>
                        )}
                    </div>

                    {/* Custom Aurora Searchable Estate Dropdown */}
                    <div className="w-full sm:w-64">
                        <AuroraSelect
                            value={locationFilter ?? ''}
                            onChange={(val) => {
                                setLocationFilter(val ? Number(val) : null);
                                setPage(1);
                            }}
                            options={estateFilterOptions}
                            placeholder={`All Estates (${locations.length})`}
                            searchPlaceholder="Search estate / property…"
                            icon={<LuBuilding2 size={14} />}
                            iconBgClass="bg-emerald-100 text-emerald-700"
                            accentColor="emerald"
                        />
                    </div>

                    {/* Custom Aurora Sort Selector */}
                    <div className="w-full sm:w-60">
                        <AuroraSelect
                            value={sortBy}
                            onChange={(val) => {
                                const nextField = val as TenantSortField;
                                setSortBy(nextField);
                                setSortAsc(nextField === 'name' || nextField === 'location' || nextField === 'id');
                                setPage(1);
                            }}
                            options={sortSelectOptions}
                            searchable={false}
                            icon={<LuSlidersHorizontal size={14} />}
                            iconBgClass="bg-purple-100 text-purple-700"
                            accentColor="purple"
                        />
                    </div>

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={clearAllFilters}
                            className="inline-flex items-center gap-1 px-3 py-2.5 rounded-2xl text-xs font-black text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
                        >
                            <LuX size={12} /> Reset Filters
                        </button>
                    )}
                </div>

                {/* Second Controls Row: Segmented Pills for Lease Status, Arrears Bracket & Feature Flags */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex gap-1 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/70">
                            {(['All', 'Active', 'Inactive'] as const).map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    onClick={() => {
                                        setStatusFilter(s);
                                        setPage(1);
                                    }}
                                    className={`px-3 py-1 rounded-xl text-[11px] font-black transition-all ${
                                        statusFilter === s
                                            ? 'bg-gradient-to-r from-[#071b45] to-indigo-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {s === 'Inactive' ? 'Archived' : s}
                                </button>
                            ))}
                        </div>

                        <div className="flex gap-1 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/70">
                            {[
                                { k: 'all', l: 'All Balances' },
                                { k: 'arrears', l: 'Owes Rent' },
                                { k: 'critical', l: '3+ Mos Critical' },
                                { k: 'clear', l: 'Up-to-Date' },
                            ].map((f) => (
                                <button
                                    key={f.k}
                                    type="button"
                                    onClick={() => {
                                        setArrearsFilter(f.k as any);
                                        setPage(1);
                                    }}
                                    className={`px-3 py-1 rounded-xl text-[11px] font-black transition-all ${
                                        arrearsFilter === f.k
                                            ? f.k === 'clear'
                                                ? 'bg-emerald-600 text-white shadow-xs'
                                                : f.k === 'critical' || f.k === 'arrears'
                                                  ? 'bg-rose-600 text-white shadow-xs'
                                                  : 'bg-purple-700 text-white shadow-xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {f.l}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                setVacationOnly((v) => !v);
                                setPage(1);
                            }}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-black border transition-all ${
                                vacationOnly
                                    ? 'bg-purple-700 text-white border-purple-700 shadow-sm'
                                    : 'bg-[#f8faff] text-slate-700 border-slate-200 hover:border-purple-300'
                            }`}
                        >
                            Vacation 50%
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setMultiRoomOnly((m) => !m);
                                setPage(1);
                            }}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-black border transition-all ${
                                multiRoomOnly
                                    ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                                    : 'bg-[#f8faff] text-slate-700 border-slate-200 hover:border-blue-300'
                            }`}
                        >
                            Multi-Room ({multiRoomCount})
                        </button>
                    </div>
                </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                4. DOMAIN INTELLIGENCE PANELS (WHEN NON-DIRECTORY TAB ACTIVE)
            ══════════════════════════════════════════════════════════════════════ */}
            {activeTab === 'clusters' && (() => {
                const clusterPages = Math.max(1, Math.ceil(locationStats.length / 10));
                const safeClusterPage = Math.min(subPage, clusterPages);
                const pagedClusters = locationStats.slice((safeClusterPage - 1) * 10, safeClusterPage * 10);
                return (
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                        <div
                            className="px-5 py-3.5 text-white flex items-center justify-between flex-wrap gap-2"
                            style={{ background: 'linear-gradient(115deg, #071b45 0%, #1d4ed8 60%, #059669 100%)' }}
                        >
                            <div>
                                <h3 className="text-sm font-black">Property Occupancy &amp; Revenue Density Clusters</h3>
                                <p className="text-[11px] text-blue-100/85">Click any estate card to filter the master tenant ledger below</p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-black">
                                {locationStats.length} Estates
                            </span>
                        </div>

                        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                            {pagedClusters.map((loc) => (
                                <button
                                    type="button"
                                    key={loc.id}
                                    onClick={() => {
                                        setLocationFilter(loc.id);
                                        setActiveTab('directory');
                                        setPage(1);
                                    }}
                                    className="text-left p-4 rounded-2xl border border-slate-200/90 hover:border-purple-400 bg-[#f8fbff] hover:bg-purple-50/30 transition-all group"
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                                                <LuBuilding2 size={16} />
                                            </div>
                                            <div>
                                                <p className="text-xs font-black text-slate-900 group-hover:text-purple-700 transition">
                                                    {loc.name}
                                                </p>
                                                <p className="text-[11px] text-slate-500 font-semibold">{loc.count} active tenants</p>
                                            </div>
                                        </div>
                                        <FiArrowUpRight size={16} className="text-slate-400 group-hover:text-purple-700 transition" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase">Monthly Rent</p>
                                            <p className="text-xs font-black font-mono text-slate-800">{fmt(loc.totalRent)}</p>
                                        </div>
                                        <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase">Arrears</p>
                                            <p className={`text-xs font-black font-mono ${loc.arrears > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                {loc.arrears > 0 ? fmt(loc.arrears) : 'Clear'}
                                            </p>
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                        <AuroraPagination
                            page={safeClusterPage}
                            totalPages={clusterPages}
                            totalItems={locationStats.length}
                            pageSize={10}
                            onPageChange={setSubPage}
                        />
                    </div>
                );
            })()}

            {activeTab === 'vacation' && (() => {
                const vacPages = Math.max(1, Math.ceil(vacationTenants.length / 10));
                const safeVacPage = Math.min(subPage, vacPages);
                const pagedVac = vacationTenants.slice((safeVacPage - 1) * 10, safeVacPage * 10);
                return (
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_8px_32px_rgba(15,40,90,0.08)] overflow-hidden">
                        <div
                            className="px-5 py-3.5 text-white flex items-center justify-between flex-wrap gap-2"
                            style={{ background: 'linear-gradient(115deg, #4c1d95 0%, #7c3aed 65%, #1d4ed8 100%)' }}
                        >
                            <div>
                                <h3 className="text-sm font-black">University Student Vacation Roster (50% Seasonal Rate)</h3>
                                <p className="text-[11px] text-purple-100">Automated 50% rent reduction across May, June, July, and August</p>
                            </div>
                            <span className="px-3 py-1 rounded-full bg-white/15 border border-white/25 text-xs font-black">
                                {vacationTenants.length} On Vacation
                            </span>
                        </div>

                        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {pagedVac.map((t) => (
                                <div key={t.tenant_id} className="p-4 rounded-2xl border border-purple-200 bg-purple-50/35 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <TenantAvatar name={t.tenant_name} status={t.status} size={40} />
                                        <div className="min-w-0">
                                            <p className="text-xs font-black text-slate-900 truncate">{t.tenant_name}</p>
                                            <p className="text-[11px] font-bold text-purple-700 truncate">
                                                {t.arms_units?.unit_name || 'Unit'} · Base {fmt(getTenantMonthlyRentForMonth(t.monthly_rent || 0, t.notes, currentMonth))}
                                            </p>
                                            <p className="text-[10px] text-slate-500 font-semibold">
                                                Vacation Rate: {fmt(Math.round(getTenantMonthlyRentForMonth(t.monthly_rent || 0, t.notes, currentMonth) * 0.5))}/mo
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openEdit(t)}
                                        className="px-3 py-1.5 rounded-full bg-white border border-purple-200 text-purple-700 hover:bg-purple-600 hover:text-white text-[11px] font-black transition shrink-0"
                                    >
                                        Edit
                                    </button>
                                </div>
                            ))}
                        </div>
                        <AuroraPagination
                            page={safeVacPage}
                            totalPages={vacPages}
                            totalItems={vacationTenants.length}
                            pageSize={10}
                            onPageChange={setSubPage}
                        />
                    </div>
                );
            })()}

            {activeTab === 'analytics' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-5 border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] space-y-3">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-blue-700">Occupancy &amp; Roll Capacity</span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-black text-slate-900">
                                {Math.round((activeTenants.length / Math.max(1, units.length)) * 100)}%
                            </span>
                            <span className="text-xs text-slate-500 font-bold">of units occupied</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                            <div
                                className="h-2.5 rounded-full"
                                style={{
                                    width: `${Math.min(100, Math.round((activeTenants.length / Math.max(1, units.length)) * 100))}%`,
                                    background: 'linear-gradient(90deg, #1d4ed8 0%, #10b981 100%)',
                                }}
                            />
                        </div>
                        <p className="text-[11px] text-slate-500">
                            {activeTenants.length} active leases across {units.length} configured units.
                        </p>
                    </div>

                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-5 border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] space-y-3">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-emerald-700">Security Deposit Coverage</span>
                        <p className="text-3xl font-black font-mono text-emerald-600">{fmt(totalDeposits)}</p>
                        <p className="text-xs text-slate-500 font-medium">
                            Deposits cover <b className="text-slate-800">{totalArrears > 0 ? Math.round((totalDeposits / totalArrears) * 100) : 100}%</b> of outstanding arrears exposure.
                        </p>
                    </div>

                    <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-5 border border-white shadow-[0_8px_28px_rgba(15,40,90,0.07)] space-y-3">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-rose-700">Critical 3+ Month Debt Risk</span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-black text-rose-600">{criticalArrearsTenants.length}</span>
                            <span className="text-xs text-slate-500 font-bold">critical tenant accounts</span>
                        </div>
                        <p className="text-[11px] text-slate-500">Prioritize demand notices or payment plans for 3+ months overdue accounts.</p>
                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                5. ULTRA GROUPED COLORFUL TENANT DATAGRID (ALL VISIBLE COLUMNS)
            ══════════════════════════════════════════════════════════════════════ */}
            <UltraTenantsDataGrid
                tenants={tenants}
                filteredTenants={filtered}
                paginatedTenants={paginated}
                tenantBalances={tenantBalances}
                tenantDetails={tenantDetails}
                tenantUnitsMap={tenantUnitsMap}
                activeCount={activeTenants.length}
                arrearsCount={withArrearsTenants.length}
                clearCount={clearTenantsCount}
                clustersCount={locationStats.length}
                vacationCount={vacationTenants.length}
                activeTab={activeTab}
                onTabChange={(t) => {
                    setActiveTab(t);
                    setSubPage(1);
                }}
                arrearsFilter={arrearsFilter}
                onArrearsFilterChange={(val) => {
                    setArrearsFilter(val);
                    setPage(1);
                }}
                statusFilter={statusFilter}
                onStatusFilterChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                }}
                sortBy={sortBy}
                sortAsc={sortAsc}
                onSortChange={handleSortColumn}
                page={safePage}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={setPage}
                onPageSizeChange={(next) => {
                    setPageSize(next);
                    setPage(1);
                }}
                selectedIds={selectedIds}
                allPaginatedSelected={allPaginatedSelected}
                onToggleSelectAll={toggleSelectAllPaginated}
                onToggleSelectOne={toggleSelectTenant}
                expandedTenants={expandedTenants}
                onToggleExpand={toggleExpand}
                onOpenDossier={(t) => setDossierTenant(t)}
                onOpenEdit={(t) => openEdit(t)}
                onDeactivate={handleDeactivate}
                onDeletePermanently={handleDeletePermanently}
                renderAvatar={(name, status, size) => <TenantAvatar name={name} status={status} size={size} />}
                renderMonthsBehindBadge={(moveInDate, arrears) => (
                    <MonthsBehindBadge moveInDate={moveInDate} arrears={arrears} />
                )}
                formatTenure={formatTenure}
                currentMonth={currentMonth}
                today={today}
            />

            {/* ══════════════════════════════════════════════════════════════════════
                10. FLOATING BULK SELECTION DOCK (WHEN ROWS ARE SELECTED)
            ══════════════════════════════════════════════════════════════════════ */}
            {selectedIds.size > 0 && (
                <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 bg-[#071b45]/95 text-white backdrop-blur-xl px-5 py-3 rounded-full shadow-[0_14px_40px_rgba(7,27,69,0.45)] border border-cyan-400/35 flex items-center gap-3 animate-fadeIn">
                    <span className="text-xs font-black text-emerald-300">
                        {selectedIds.size} tenant{selectedIds.size > 1 ? 's' : ''} selected
                    </span>

                    <div className="h-4 w-px bg-white/20" />

                    <button
                        type="button"
                        onClick={() => {
                            const subset = tenants.filter(t => selectedIds.has(t.tenant_id));
                            handleExportExcel(subset);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-xs font-black transition shadow-sm"
                    >
                        <LuFileSpreadsheet size={13} /> Excel Selected
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            const subset = tenants.filter(t => selectedIds.has(t.tenant_id));
                            handleExportPDF(subset);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-xs font-black transition shadow-sm"
                    >
                        <LuFileText size={13} /> PDF Selected
                    </button>

                    <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className="text-xs text-slate-300 hover:text-white transition font-bold px-2"
                    >
                        Clear
                    </button>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                11. BRIGHT VIBRANT EXECUTIVE AURORA ADD / EDIT TENANT MODAL
            ══════════════════════════════════════════════════════════════════════ */}
            {showModal && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4 animate-fadeIn"
                    onClick={() => setShowModal(false)}
                >
                    <div
                        className="bg-white rounded-[28px] shadow-[0_28px_80px_rgba(7,27,69,0.42)] border border-white/80 w-full max-w-3xl overflow-hidden max-h-[92vh] flex flex-col font-sans"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Vibrant Multi-Stop Aurora Modal Header */}
                        <div
                            className="px-6 py-5 flex items-center justify-between text-white relative overflow-hidden"
                            style={{
                                background: editItem
                                    ? 'linear-gradient(125deg, #4f46e5 0%, #7c3aed 48%, #06b6d4 100%)'
                                    : 'linear-gradient(125deg, #06b6d4 0%, #2563eb 38%, #7c3aed 72%, #10b981 100%)',
                            }}
                        >
                            <div className="absolute -right-8 -top-10 w-44 h-44 rounded-full bg-white/15 blur-xl pointer-events-none" />
                            <div className="absolute left-1/3 -bottom-10 w-32 h-32 rounded-full bg-emerald-300/20 blur-xl pointer-events-none" />

                            <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                                <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md border border-white/35 flex items-center justify-center shadow-lg shrink-0">
                                    {editItem ? <LuSparkles size={22} className="text-amber-200" /> : <LuUserPlus size={22} className="text-emerald-200" />}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="px-2.5 py-0.5 rounded-full bg-white/25 border border-white/30 text-[10px] font-black uppercase tracking-wider">
                                            {editItem ? `FOLIO TEN-${String(editItem.tenant_id).padStart(4, '0')}` : 'NEW LEASE ADMISSION'}
                                        </span>
                                        <h2 className="text-lg sm:text-xl font-black tracking-tight truncate">
                                            {editItem ? 'Update Tenant Profile & Units' : 'Register New Tenant'}
                                        </h2>
                                    </div>
                                    <p className="text-white/90 text-xs mt-0.5 font-medium truncate">
                                        {editItem
                                            ? 'Update profile details, rooms, comrades, move-in ledger & mobile app PIN'
                                            : 'Complete onboarding workflow with live room allocation & automated FIFO billing'}
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 text-white flex items-center justify-center transition relative z-10 shrink-0"
                            >
                                <FiX size={18} />
                            </button>
                        </div>

                        {/* Unclipped 4-Column Vibrant Aurora Stepper Tabs */}
                        <div className="px-5 py-3 bg-gradient-to-r from-sky-50/90 via-purple-50/80 to-emerald-50/90 border-b border-indigo-100 grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                                {
                                    id: 'identity',
                                    stepNum: '1',
                                    label: 'Identity & PIN',
                                    activeGrad: 'linear-gradient(95deg, #0284c7 0%, #4f46e5 100%)',
                                    badgeClass: 'bg-sky-100 text-sky-700',
                                },
                                {
                                    id: 'units',
                                    stepNum: '2',
                                    label: 'Units & Rent',
                                    activeGrad: 'linear-gradient(95deg, #059669 0%, #0d9488 100%)',
                                    badgeClass: 'bg-emerald-100 text-emerald-700',
                                },
                                {
                                    id: 'billing',
                                    stepNum: '3',
                                    label: 'Billing & Dates',
                                    activeGrad: 'linear-gradient(95deg, #7c3aed 0%, #c026d3 100%)',
                                    badgeClass: 'bg-purple-100 text-purple-700',
                                },
                                {
                                    id: 'agreement',
                                    stepNum: '4',
                                    label: 'Lease & Notes',
                                    activeGrad: 'linear-gradient(95deg, #d97706 0%, #e11d48 100%)',
                                    badgeClass: 'bg-amber-100 text-amber-800',
                                },
                            ].map((step) => {
                                const isActive = modalStep === step.id;
                                return (
                                    <button
                                        key={step.id}
                                        type="button"
                                        onClick={() => setModalStep(step.id as any)}
                                        className={`px-3 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
                                            isActive
                                                ? 'text-white shadow-md scale-[1.01]'
                                                : 'bg-white/90 text-slate-700 border border-slate-200/80 hover:border-indigo-300'
                                        }`}
                                        style={isActive ? { background: step.activeGrad } : undefined}
                                    >
                                        <span
                                            className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                                                isActive ? 'bg-white/25 text-white' : step.badgeClass
                                            }`}
                                        >
                                            {step.stepNum}
                                        </span>
                                        <span className="truncate">{step.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Live Preview Summary Bar */}
                        <div className="px-6 py-2 bg-[#f8fbff] border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-slate-800 truncate max-w-[180px]">
                                    {form.tenant_name.trim() || 'New Tenant'}
                                </span>
                                <span className="text-slate-300">·</span>
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-extrabold">
                                    {locations.find((l) => l.location_id === form.location_id)?.location_name || 'Select Estate'}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-extrabold">
                                    {units.find((u) => u.unit_id === form.unit_id)?.unit_name || 'No Unit Yet'}
                                    {totalRoomCount > 1 ? ` (+${totalRoomCount - 1})` : ''}
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-black">
                                    Total Rent: {fmt(totalCombinedRent)}/mo
                                </span>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 bg-gradient-to-b from-white via-[#fcfdff] to-[#f8faff]">

                            {/* Step 1: Bright Personal Identity & App PIN */}
                            {modalStep === 'identity' && (
                                <div className="space-y-4">
                                    <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/70 border border-sky-200/80 shadow-xs space-y-3.5">
                                        <div>
                                            <label className="text-xs font-black text-sky-900 mb-1.5 flex items-center gap-1.5">
                                                <LuUsers size={13} className="text-sky-600" /> Full Legal Name *
                                            </label>
                                            <input
                                                value={form.tenant_name}
                                                onChange={e => setForm({ ...form, tenant_name: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-sky-200/80 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition"
                                                placeholder="e.g. John Kamau Mwangi"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div>
                                                <label className="text-xs font-black text-sky-900 mb-1.5 flex items-center gap-1.5">
                                                    <LuPhone size={13} className="text-emerald-600" /> Primary Mobile Phone *
                                                </label>
                                                <input
                                                    value={form.phone}
                                                    onChange={e => {
                                                        const phone = e.target.value;
                                                        const autoPin = derivePinFromPhone(phone);
                                                        setForm(prev => ({
                                                            ...prev,
                                                            phone,
                                                            password_hash: !editItem && (prev.password_hash === '' || prev.password_hash === derivePinFromPhone(prev.phone))
                                                                ? autoPin
                                                                : prev.password_hash,
                                                        }));
                                                    }}
                                                    className="w-full px-4 py-2.5 bg-white border-2 border-emerald-200/80 rounded-2xl text-xs sm:text-sm font-mono font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                                                    placeholder="07XXXXXXXX"
                                                />
                                            </div>

                                            <div>
                                                <label className="text-xs font-black text-sky-900 mb-1.5 block">National ID / Passport</label>
                                                <input
                                                    value={form.id_number}
                                                    onChange={e => setForm({ ...form, id_number: e.target.value })}
                                                    className="w-full px-4 py-2.5 bg-white border-2 border-purple-200/80 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 transition"
                                                    placeholder="National ID Number"
                                                />
                                            </div>

                                            <div>
                                                <label className="text-xs font-black text-indigo-900 mb-1.5 flex items-center gap-1.5">
                                                    <LuKey size={13} className="text-indigo-600" />
                                                    <span>Mobile App PIN {editItem ? '(blank = keep)' : '*'}</span>
                                                </label>
                                                <div className="relative">
                                                    <input
                                                        type="text"
                                                        value={form.password_hash}
                                                        onChange={e => setForm({ ...form, password_hash: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                                                        className="w-full px-4 py-2.5 pr-24 bg-white border-2 border-indigo-200/80 rounded-2xl text-xs sm:text-sm font-mono font-black text-indigo-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition"
                                                        placeholder={editItem ? 'Keep current' : 'Auto 6 digits'}
                                                        maxLength={6}
                                                        inputMode="numeric"
                                                    />
                                                    {!editItem && form.phone && (
                                                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-black text-white bg-gradient-to-r from-indigo-600 to-purple-600 px-2.5 py-0.5 rounded-full shadow-xs">
                                                            AUTO PIN
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[10.5px] text-slate-500 font-medium mt-1">
                                                    Auto-derived from last 6 digits of phone for mobile app login.
                                                </p>
                                            </div>

                                            <div>
                                                <label className="text-xs font-black text-sky-900 mb-1.5 block">Email Address (Optional)</label>
                                                <input
                                                    value={form.email}
                                                    onChange={e => setForm({ ...form, email: e.target.value })}
                                                    className="w-full px-4 py-2.5 bg-white border-2 border-cyan-200/80 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-500 transition"
                                                    placeholder="tenant@domain.com"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Step 2: Property & Custom Aurora Searchable Unit Allocation */}
                            {modalStep === 'units' && (
                                <div className="space-y-4">
                                    <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/75 via-white to-cyan-50/80 border border-emerald-200 shadow-xs space-y-3.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div>
                                                <label className="text-xs font-black text-emerald-950 mb-1.5 block">Property / Estate *</label>
                                                <AuroraSelect
                                                    value={form.location_id || ''}
                                                    onChange={(val) => setForm({ ...form, location_id: parseInt(val || '0', 10) || 0, unit_id: 0 })}
                                                    options={modalPropertyOptions}
                                                    placeholder="Select property estate…"
                                                    searchPlaceholder="Search property estate…"
                                                    icon={<LuBuilding2 size={14} />}
                                                    iconBgClass="bg-emerald-100 text-emerald-700"
                                                    accentColor="emerald"
                                                />
                                            </div>

                                            <div>
                                                <label className="text-xs font-black text-emerald-950 mb-1.5 block">Primary Unit / Room *</label>
                                                <AuroraSelect
                                                    value={form.unit_id || ''}
                                                    onChange={(val) => {
                                                        const uid = parseInt(val || '0', 10) || 0;
                                                        const unit = units.find(u => u.unit_id === uid);
                                                        setForm({
                                                            ...form,
                                                            unit_id: uid,
                                                            monthly_rent: unit ? String(unit.monthly_rent) : form.monthly_rent,
                                                        });
                                                    }}
                                                    options={toUnitSelectOptions(availableUnits)}
                                                    placeholder={availableUnits.length === 0 ? 'No vacant units in estate' : 'Select primary unit…'}
                                                    searchPlaceholder="Search room number or type…"
                                                    icon={<LuHouse size={14} />}
                                                    iconBgClass="bg-cyan-100 text-cyan-700"
                                                    accentColor="blue"
                                                    emptyText="No vacant rooms in this property"
                                                />
                                            </div>
                                        </div>

                                        {/* Selected Unit Highlight Strip */}
                                        {form.unit_id > 0 && (() => {
                                            const selUnit = units.find((u) => u.unit_id === form.unit_id);
                                            if (!selUnit) return null;
                                            return (
                                                <div className="p-3 rounded-2xl bg-gradient-to-r from-[#071b45] via-indigo-700 to-emerald-700 text-white flex flex-wrap items-center justify-between gap-2 shadow-sm">
                                                    <div className="flex items-center gap-2.5">
                                                        <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-black text-xs">
                                                            <LuHouse size={15} />
                                                        </span>
                                                        <div>
                                                            <p className="text-xs font-black">{selUnit.unit_name}</p>
                                                            <p className="text-[10px] text-cyan-200 font-semibold">
                                                                {selUnit.unit_type || 'Standard Unit'}
                                                                {selUnit.floor_number ? ` · Floor ${selUnit.floor_number}` : ''} · {selUnit.arms_locations?.location_name || 'Estate'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right font-mono">
                                                        <p className="text-xs font-black text-emerald-300">Default Rate: {fmt(selUnit.monthly_rent || 0)}</p>
                                                        {selUnit.deposit_amount > 0 && (
                                                            <p className="text-[10px] text-white/80">Std Dep: {fmt(selUnit.deposit_amount)}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div>
                                                <label className="text-xs font-black text-emerald-950 mb-1.5 block">Primary Room Rent (KES) *</label>
                                                <input
                                                    type="number"
                                                    value={form.monthly_rent}
                                                    onChange={e => setForm({ ...form, monthly_rent: e.target.value })}
                                                    className="w-full px-4 py-2.5 bg-white border-2 border-emerald-200/80 rounded-2xl text-xs sm:text-sm font-mono font-black text-slate-900 focus:outline-none focus:border-emerald-500 transition"
                                                    placeholder="0"
                                                />
                                            </div>

                                            <div>
                                                <label className="text-xs font-black text-emerald-950 mb-1.5 block">Security Deposit Held (KES)</label>
                                                <input
                                                    type="number"
                                                    value={form.deposit_paid}
                                                    onChange={e => setForm({ ...form, deposit_paid: e.target.value })}
                                                    className="w-full px-4 py-2.5 bg-white border-2 border-cyan-200/80 rounded-2xl text-xs sm:text-sm font-mono font-black text-slate-900 focus:outline-none focus:border-cyan-500 transition"
                                                    placeholder="0"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Multi-Room Management Deck */}
                                    <div className="rounded-2xl border-2 border-purple-200 overflow-hidden bg-white shadow-xs">
                                        <div className="px-4 py-2.5 bg-gradient-to-r from-purple-100/80 to-indigo-100/70 border-b border-purple-200/80 flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <FiLayers size={14} className="text-purple-700" />
                                                <span className="text-xs font-black text-purple-950 uppercase tracking-wider">
                                                    Additional Rooms &amp; Stores
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setAdditionalUnits(prev => [...prev, { unit_id: 0, rent: '' }])}
                                                className="px-3 py-1 rounded-full text-xs font-black text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-95 transition flex items-center gap-1 shadow-xs"
                                            >
                                                <FiPlus size={12} /> Add Room
                                            </button>
                                        </div>

                                        {additionalUnits.length > 0 ? (
                                            <div className="p-4 space-y-2.5">
                                                {additionalUnits.map((au, idx) => (
                                                    <div key={idx} className="flex items-center gap-3 p-3 rounded-2xl bg-purple-50/50 border border-purple-200/80">
                                                        <span className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 text-white font-black text-xs flex items-center justify-center flex-shrink-0">
                                                            {idx + 2}
                                                        </span>
                                                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            <div>
                                                                <label className="text-[10px] font-black text-purple-800 uppercase block mb-1">Room / Store</label>
                                                                <AuroraSelect
                                                                    value={au.unit_id || ''}
                                                                    onChange={(val) => {
                                                                        const uid = parseInt(val || '0', 10) || 0;
                                                                        const unit = units.find(u => u.unit_id === uid);
                                                                        setAdditionalUnits(prev => prev.map((item, i) => i === idx
                                                                            ? { ...item, unit_id: uid, rent: unit ? String(unit.monthly_rent) : item.rent }
                                                                            : item
                                                                        ));
                                                                    }}
                                                                    options={toUnitSelectOptions(availableForAdditional(idx))}
                                                                    placeholder="Select room…"
                                                                    searchPlaceholder="Search unit…"
                                                                    accentColor="purple"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="text-[10px] font-black text-purple-800 uppercase block mb-1">Room Rent (KES)</label>
                                                                <input
                                                                    type="number"
                                                                    value={au.rent}
                                                                    onChange={e => {
                                                                        setAdditionalUnits(prev => prev.map((item, i) => i === idx
                                                                            ? { ...item, rent: e.target.value }
                                                                            : item
                                                                        ));
                                                                    }}
                                                                    className="w-full px-3 py-2 bg-white border border-purple-200 rounded-2xl text-xs font-mono font-black text-slate-900"
                                                                    placeholder="Rent amount"
                                                                />
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setAdditionalUnits(prev => prev.filter((_, i) => i !== idx))}
                                                            className="p-2 rounded-full text-rose-600 hover:bg-rose-100 border border-rose-200 transition"
                                                        >
                                                            <FiTrash2 size={13} />
                                                        </button>
                                                    </div>
                                                ))}

                                                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-100 to-indigo-100 border border-purple-200 flex items-center justify-between">
                                                    <div>
                                                        <p className="text-xs font-black text-purple-950">Total Combined Portfolio Rent</p>
                                                        <p className="text-[10px] text-purple-700 font-bold">{totalRoomCount} rooms combined</p>
                                                    </div>
                                                    <p className="text-lg font-black font-mono text-purple-950">{fmt(totalCombinedRent)}</p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="p-3 text-center text-xs text-slate-400 font-medium">
                                                Single room tenancy. Click &quot;Add Room&quot; to attach additional rooms or stores.
                                            </div>
                                        )}
                                    </div>

                                    {/* Bright Comrade / Room-Sharing Section */}
                                    <div className="rounded-2xl border-2 border-amber-300/80 overflow-hidden bg-white shadow-xs transition-all">
                                        <div className="px-4 py-3 bg-gradient-to-r from-amber-100/80 to-orange-100/70 border-b border-amber-200 flex items-center justify-between">
                                            <label className="flex items-center gap-3 cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    checked={comradeEnabled}
                                                    onChange={e => {
                                                        const checked = e.target.checked;
                                                        setComradeEnabled(checked);
                                                        if (checked && comrades.length === 0) {
                                                            setComrades([{ name: '', phone: '', amount: '1000', start_month: currentMonth }]);
                                                        }
                                                    }}
                                                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer"
                                                />
                                                <div>
                                                    <span className="text-xs font-black text-amber-950 uppercase tracking-wider block">
                                                        Room Sharing / Comrade Surcharges
                                                    </span>
                                                    <span className="text-[10px] text-amber-800 font-medium">
                                                        Enable if extra students share this unit with monthly surcharge
                                                    </span>
                                                </div>
                                            </label>

                                            {comradeEnabled && (
                                                <button
                                                    type="button"
                                                    onClick={() => setComrades(prev => [...prev, { name: '', phone: '', amount: '1000', start_month: currentMonth }])}
                                                    className="px-3 py-1 rounded-full text-xs font-black text-white bg-amber-600 hover:bg-amber-700 transition flex items-center gap-1 shadow-xs"
                                                >
                                                    <FiPlus size={12} /> Add Comrade
                                                </button>
                                            )}
                                        </div>

                                        {comradeEnabled ? (
                                            <div className="p-4 space-y-3 bg-amber-50/25">
                                                <div className="p-3 rounded-xl bg-amber-100/80 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-950">
                                                    <span>
                                                        Base: <strong>KES {(parseFloat(form.monthly_rent) || 0).toLocaleString()}</strong> + Surcharge:{' '}
                                                        <strong className="text-emerald-700">+{fmt(totalComradeAddedRent)}</strong>
                                                    </span>
                                                    <div className="px-3 py-1 bg-amber-600 text-white rounded-full text-xs font-black shadow-xs">
                                                        Total Room Rent: {fmt((parseFloat(form.monthly_rent) || 0) + totalComradeAddedRent)}
                                                    </div>
                                                </div>

                                                {comrades.map((comrade, idx) => (
                                                    <div key={idx} className="p-3 rounded-2xl bg-white border border-amber-200 shadow-xs">
                                                        <div className="flex items-center justify-between mb-2">
                                                            <span className="text-[10px] font-black text-amber-800 uppercase tracking-wider">
                                                                Comrade #{idx + 1}
                                                            </span>
                                                            {comrades.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setComrades(prev => prev.filter((_, i) => i !== idx))}
                                                                    className="p-1 rounded-full text-rose-500 hover:bg-rose-50 border border-rose-200 transition"
                                                                >
                                                                    <FiTrash2 size={11} />
                                                                </button>
                                                            )}
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                                            <div>
                                                                <label className="text-[9px] font-black text-amber-900 uppercase block mb-1">Full Name</label>
                                                                <input
                                                                    type="text"
                                                                    value={comrade.name}
                                                                    onChange={e => setComrades(prev => prev.map((item, i) => i === idx ? { ...item, name: e.target.value } : item))}
                                                                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 transition"
                                                                    placeholder="Brian Kiprop"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="text-[9px] font-black text-amber-900 uppercase block mb-1">Phone</label>
                                                                <input
                                                                    type="text"
                                                                    value={comrade.phone}
                                                                    onChange={e => setComrades(prev => prev.map((item, i) => i === idx ? { ...item, phone: e.target.value } : item))}
                                                                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 transition"
                                                                    placeholder="07XXXXXXXX"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="text-[9px] font-black text-amber-900 uppercase block mb-1">Surcharge (KES)</label>
                                                                <input
                                                                    type="number"
                                                                    value={comrade.amount}
                                                                    onChange={e => setComrades(prev => prev.map((item, i) => i === idx ? { ...item, amount: e.target.value } : item))}
                                                                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 transition"
                                                                    placeholder="1000"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="text-[9px] font-black text-amber-900 uppercase block mb-1">Start Month *</label>
                                                                <input
                                                                    type="month"
                                                                    value={comrade.start_month || currentMonth}
                                                                    onChange={e => setComrades(prev => prev.map((item, i) => i === idx ? { ...item, start_month: e.target.value } : item))}
                                                                    className="w-full px-2.5 py-2 bg-amber-50 border border-amber-300 rounded-xl text-xs font-black text-amber-950 focus:bg-white transition cursor-pointer"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="p-3 text-center text-xs text-slate-400 font-medium">
                                                Single occupancy ({fmt(parseFloat(form.monthly_rent) || 0)}/mo). Tick checkbox if shared.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Step 3: Billing & Arrears Anchor */}
                            {modalStep === 'billing' && (
                                <div className="space-y-4">
                                    <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-50/80 via-white to-fuchsia-50/70 border border-purple-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div>
                                            <label className="text-xs font-black text-purple-950 mb-1.5 block">Move-In Date *</label>
                                            <input
                                                type="date"
                                                value={form.move_in_date}
                                                onChange={e => setForm({ ...form, move_in_date: e.target.value, billing_start_month: e.target.value.slice(0, 7) })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-purple-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-purple-500 transition"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-xs font-black text-purple-950 mb-1.5 block">Billing Start Month *</label>
                                            <input
                                                type="month"
                                                value={form.billing_start_month}
                                                onChange={e => setForm({ ...form, billing_start_month: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-fuchsia-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-fuchsia-500 transition"
                                            />
                                        </div>
                                    </div>

                                    {form.move_in_date && form.move_in_date < today && (
                                        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 font-bold">
                                            Backdated Move-In: ARMS will generate all monthly bills from {form.billing_start_month} through {currentMonth}.
                                        </div>
                                    )}

                                    {moveInProration && moveInProration.isProrated ? (
                                        <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-300 text-xs space-y-2 shadow-xs">
                                            <div className="flex items-center justify-between">
                                                <span className="font-black text-emerald-950 text-xs sm:text-sm">
                                                    Admission Prorated Rent (Day {moveInProration.moveInDay} Onwards)
                                                </span>
                                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white uppercase">
                                                    Prorated + Penalty Exempt
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 pt-1">
                                                <div className="bg-white/95 p-2.5 rounded-xl border border-emerald-200">
                                                    <span className="text-[10px] text-slate-500 block font-bold">Days Staying</span>
                                                    <span className="font-black text-slate-900">{moveInProration.daysStaying} / {moveInProration.daysInMonth} days</span>
                                                </div>
                                                <div className="bg-white/95 p-2.5 rounded-xl border border-emerald-200">
                                                    <span className="text-[10px] text-slate-500 block font-bold">Daily Rate</span>
                                                    <span className="font-black font-mono text-slate-900">KES {Math.round(moveInProration.dailyRate).toLocaleString()}/d</span>
                                                </div>
                                                <div className="bg-white/95 p-2.5 rounded-xl border border-emerald-200">
                                                    <span className="text-[10px] text-slate-500 block font-bold">1st Month Rent</span>
                                                    <span className="font-black font-mono text-emerald-700 text-sm">KES {moveInProration.rentAmount.toLocaleString()}</span>
                                                </div>
                                            </div>
                                        </div>
                                    ) : moveInProration ? (
                                        <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 font-bold flex items-center justify-between">
                                            <span>Standard Monthly Billing (KES {totalCombinedRent.toLocaleString()}/mo)</span>
                                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white text-blue-700 border border-blue-200">1st–5th Admission</span>
                                        </div>
                                    ) : null}

                                    <div className="p-4 rounded-2xl border-2 border-violet-200 bg-gradient-to-r from-violet-50/80 to-indigo-50/70 flex items-center justify-between">
                                        <div>
                                            <p className="text-xs font-black text-violet-950">Student Vacation Mode (50% Half-Rent)</p>
                                            <p className="text-[10.5px] text-violet-700 font-medium">Applies 50% rate across May, June, July &amp; August</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setForm({ ...form, is_on_vacation: !form.is_on_vacation })}
                                            className={`w-12 h-6 rounded-full transition-all flex items-center px-0.5 ${
                                                form.is_on_vacation ? 'bg-violet-600 justify-end' : 'bg-slate-300 justify-start'
                                            }`}
                                        >
                                            <div className="w-5 h-5 rounded-full bg-white shadow-sm" />
                                        </button>
                                    </div>

                                    <div className="p-4 rounded-2xl bg-white border-2 border-emerald-200/80">
                                        <label className="text-xs font-black text-emerald-950 mb-1.5 block">
                                            {editItem ? 'Move-In Payment Amount (KES)' : 'Initial Move-In Payment Received (KES)'}
                                        </label>
                                        <input
                                            type="number"
                                            value={form.initial_payment}
                                            onChange={e => setForm({ ...form, initial_payment: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-emerald-50/40 border border-emerald-200 rounded-2xl text-xs sm:text-sm font-mono font-black text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
                                            placeholder="Amount paid on move-in (optional)"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Step 4: Agreement, Emergency & Notes */}
                            {modalStep === 'agreement' && (
                                <div className="space-y-4">
                                    {!editItem && (
                                        <div className="p-4 rounded-2xl border-2 border-indigo-200 bg-gradient-to-r from-indigo-50/80 to-sky-50/80 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <p className="text-xs font-black text-indigo-950">Issue Digital Tenancy Agreement</p>
                                                    <p className="text-[10.5px] text-indigo-700 font-medium">Tenant receives &amp; signs agreement inside the ARMS Mobile App</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setAgreementForm(f => ({ ...f, issue: !f.issue }))}
                                                    className={`w-12 h-6 rounded-full transition-all flex items-center px-0.5 ${
                                                        agreementForm.issue ? 'bg-indigo-600 justify-end' : 'bg-slate-300 justify-start'
                                                    }`}
                                                >
                                                    <div className="w-5 h-5 rounded-full bg-white shadow-sm" />
                                                </button>
                                            </div>

                                            {agreementForm.issue && (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                                    <div>
                                                        <label className="text-[10px] font-black text-indigo-800 mb-1 block">Lease Start</label>
                                                        <input
                                                            type="date"
                                                            value={agreementForm.lease_start_date}
                                                            onChange={e => setAgreementForm({ ...agreementForm, lease_start_date: e.target.value })}
                                                            className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-bold"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] font-black text-indigo-800 mb-1 block">Lease End (Optional)</label>
                                                        <input
                                                            type="date"
                                                            value={agreementForm.lease_end_date}
                                                            onChange={e => setAgreementForm({ ...agreementForm, lease_end_date: e.target.value })}
                                                            className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-bold"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/75 via-white to-rose-50/60 border border-amber-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div>
                                            <label className="text-xs font-black text-amber-950 mb-1.5 block">Emergency Contact Name</label>
                                            <input
                                                value={form.emergency_contact}
                                                onChange={e => setForm({ ...form, emergency_contact: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-amber-200/80 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-amber-500 transition"
                                                placeholder="Next of kin or guardian"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-xs font-black text-amber-950 mb-1.5 block">Emergency Phone</label>
                                            <input
                                                value={form.emergency_phone}
                                                onChange={e => setForm({ ...form, emergency_phone: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-amber-200/80 rounded-2xl text-xs sm:text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-amber-500 transition"
                                                placeholder="07XXXXXXXX"
                                            />
                                        </div>

                                        <div className="sm:col-span-2">
                                            <label className="text-xs font-black text-amber-950 mb-1.5 block">Landlord Memo / Notes</label>
                                            <textarea
                                                value={form.notes}
                                                onChange={e => setForm({ ...form, notes: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-white border-2 border-rose-200/70 rounded-2xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-rose-400 transition"
                                                rows={2}
                                                placeholder="Special remarks, vehicle registration, pet permissions…"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Vibrant Aurora Modal Footer */}
                        <div className="px-6 py-4 border-t border-indigo-100 bg-gradient-to-r from-[#f8faff] via-white to-[#ecfdf5]/60 flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs font-black text-slate-700 hover:bg-slate-100 transition"
                            >
                                Cancel
                            </button>

                            <div className="flex items-center gap-2">
                                {modalStep !== 'agreement' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const steps: Array<'identity' | 'units' | 'billing' | 'agreement'> = ['identity', 'units', 'billing', 'agreement'];
                                            const idx = steps.indexOf(modalStep);
                                            setModalStep(steps[idx + 1]);
                                        }}
                                        className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-xs font-black text-indigo-800 transition"
                                    >
                                        <span>Next Step</span>
                                        <LuChevronRight size={13} />
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={saving || issuingAgreement}
                                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-black text-white transition shadow-lg hover:scale-[1.02] active:scale-95 disabled:opacity-60"
                                    style={{
                                        background: editItem
                                            ? 'linear-gradient(95deg, #4f46e5 0%, #7c3aed 60%, #06b6d4 100%)'
                                            : 'linear-gradient(95deg, #059669 0%, #0d9488 55%, #2563eb 100%)',
                                    }}
                                >
                                    <FiSave size={14} />
                                    <span>{saving ? 'Saving…' : editItem ? 'Update Tenant' : 'Register Tenant'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                12. EXECUTIVE AURORA TENANT DOSSIER & PDF STATEMENT MODAL
            ══════════════════════════════════════════════════════════════════════ */}
            {dossierTenant && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4 animate-fadeIn"
                    onClick={() => setDossierTenant(null)}
                >
                    <div
                        className="bg-white rounded-[28px] shadow-[0_28px_80px_rgba(7,27,69,0.42)] border border-white/80 w-full max-w-3xl overflow-hidden max-h-[92vh] flex flex-col font-sans"
                        onClick={e => e.stopPropagation()}
                    >
                        <div
                            className="px-6 py-5 flex items-center justify-between text-white relative overflow-hidden"
                            style={{ background: 'linear-gradient(125deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                        >
                            <div className="flex items-center gap-3.5 relative z-10 min-w-0">
                                <TenantAvatar name={dossierTenant.tenant_name} status={dossierTenant.status} size={48} />
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="px-2.5 py-0.5 rounded-full bg-white/20 border border-white/30 text-[10px] font-mono font-black">
                                            TEN-{String(dossierTenant.tenant_id).padStart(4, '0')}
                                        </span>
                                        <h2 className="text-lg font-black tracking-tight truncate">{dossierTenant.tenant_name}</h2>
                                    </div>
                                    <p className="text-xs text-cyan-100 font-medium mt-0.5 truncate">
                                        {dossierTenant.arms_units?.unit_name || 'No Unit'} · {dossierTenant.arms_locations?.location_name || 'Unassigned'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDossierTenant(null)}
                                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 text-white flex items-center justify-center transition relative z-10 shrink-0"
                            >
                                <FiX size={18} />
                            </button>
                        </div>

                        {(() => {
                            const dossierComrades = parseComradesFromNotes(dossierTenant.notes);
                            const totalComradeSurcharge = dossierComrades.reduce((s, c) => s + (c.amount || 0), 0);
                            const dossierBaseRent = Math.max(0, (dossierTenant.monthly_rent || 0) - totalComradeSurcharge);
                            const dossierCurrentRent = getTenantMonthlyRentForMonth(dossierTenant.monthly_rent || 0, dossierTenant.notes, currentMonth);
                            const dtDetails = tenantDetails[dossierTenant.tenant_id];
                            const currentBal = tenantBalances[dossierTenant.tenant_id] ?? dossierTenant.balance ?? 0;

                            return (
                                <div className="p-6 space-y-4 overflow-y-auto bg-gradient-to-b from-white to-[#f8faff]">
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50/70 border border-blue-200">
                                            <p className="text-[10px] font-black text-blue-700 uppercase">
                                                {dossierComrades.length > 0 ? 'Base Rent (Solo)' : 'Monthly Rent'}
                                            </p>
                                            <p className="text-sm font-black font-mono text-slate-900 mt-0.5">{fmt(dossierBaseRent)}</p>
                                            {dossierComrades.length > 0 && (
                                                <p className="text-[10px] font-bold text-amber-700 mt-0.5">
                                                    +{fmt(totalComradeSurcharge)} ({fmt(dossierCurrentRent)})
                                                </p>
                                            )}
                                        </div>
                                        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-cyan-50 to-sky-50/70 border border-cyan-200">
                                            <p className="text-[10px] font-black text-cyan-700 uppercase">Deposit Held</p>
                                            <p className="text-sm font-black font-mono text-slate-900 mt-0.5">{fmt(dossierTenant.deposit_paid)}</p>
                                        </div>
                                        <div className={`p-3.5 rounded-2xl border ${currentBal > 0 ? 'bg-gradient-to-br from-rose-50 to-orange-50/70 border-rose-200' : 'bg-gradient-to-br from-emerald-50 to-teal-50/70 border-emerald-200'}`}>
                                            <p className={`text-[10px] font-black uppercase ${currentBal > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>FIFO Balance</p>
                                            <p className={`text-sm font-black font-mono mt-0.5 ${currentBal > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                                {fmt(currentBal)}
                                            </p>
                                        </div>
                                        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-purple-50 to-violet-50/70 border border-purple-200">
                                            <p className="text-[10px] font-black text-purple-700 uppercase">App Mobile PIN</p>
                                            <p className="text-sm font-black text-purple-800 mt-0.5 font-mono">{dossierTenant.mobile_pin || 'Auto'}</p>
                                        </div>
                                    </div>

                                    {dossierComrades.length > 0 && (
                                        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <p className="text-xs font-black text-amber-900 uppercase tracking-wider">
                                                    Room Sharing Comrades ({dossierComrades.length})
                                                </p>
                                                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900">
                                                    Total Surcharge: +{fmt(totalComradeSurcharge)}/mo
                                                </span>
                                            </div>
                                            <div className="space-y-2">
                                                {dossierComrades.map((c, i) => (
                                                    <div key={i} className="p-2.5 rounded-xl bg-white border border-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 shadow-xs">
                                                        <div>
                                                            <p className="font-black text-slate-900">{c.name || `Comrade #${i + 1}`}</p>
                                                            <p className="text-[10px] text-slate-500 font-medium">{c.phone || 'No phone'}</p>
                                                        </div>
                                                        <div className="text-right">
                                                            <span className="inline-block px-2 py-0.5 rounded-full font-black text-amber-800 bg-amber-100 text-xs">
                                                                +{fmt(c.amount)}/mo
                                                            </span>
                                                            <p className="text-[10px] font-bold text-slate-500 mt-0.5">
                                                                From {c.start_month || 'Move-in'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 text-xs shadow-xs">
                                        <div className="flex justify-between py-1 border-b border-slate-100">
                                            <span className="text-slate-500 font-bold">Mobile Phone</span>
                                            <span className="font-mono font-black text-slate-800">{dossierTenant.phone || '—'}</span>
                                        </div>
                                        <div className="flex justify-between py-1 border-b border-slate-100">
                                            <span className="text-slate-500 font-bold">National ID / Passport</span>
                                            <span className="font-mono font-black text-slate-800">{dossierTenant.id_number || '—'}</span>
                                        </div>
                                        <div className="flex justify-between py-1 border-b border-slate-100">
                                            <span className="text-slate-500 font-bold">Email Address</span>
                                            <span className="font-black text-slate-800">{dossierTenant.email || '—'}</span>
                                        </div>
                                        <div className="flex justify-between py-1 border-b border-slate-100">
                                            <span className="text-slate-500 font-bold">Move-In Date</span>
                                            <span className="font-black text-slate-800">{dossierTenant.move_in_date || '—'}</span>
                                        </div>
                                        <div className="flex justify-between py-1">
                                            <span className="text-slate-500 font-bold">Emergency Contact</span>
                                            <span className="font-black text-slate-800">{dossierTenant.emergency_contact || '—'} ({dossierTenant.emergency_phone || '—'})</span>
                                        </div>
                                    </div>

                                    {tenantUnitsMap[dossierTenant.tenant_id]?.length > 1 && (
                                        <div className="p-4 rounded-2xl border border-purple-200 bg-purple-50/40">
                                            <p className="text-xs font-black text-purple-900 uppercase tracking-wider mb-2">Multi-Room Portfolio</p>
                                            <div className="space-y-1.5">
                                                {tenantUnitsMap[dossierTenant.tenant_id].map((tu: any, i: number) => (
                                                    <div key={i} className="flex items-center justify-between text-xs bg-white p-2 rounded-xl border border-purple-100">
                                                        <span className="font-bold text-slate-800">{tu.arms_units?.unit_name || `Unit ${tu.unit_id}`} {tu.is_primary ? '(Primary)' : ''}</span>
                                                        <span className="font-black font-mono text-purple-700">{fmt(tu.custom_rent)}/mo</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {dtDetails?.allMonths && dtDetails.allMonths.length > 0 && (
                                        <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 shadow-xs">
                                            <div className="flex items-center justify-between">
                                                <p className="text-xs font-black text-slate-900 uppercase tracking-wider">
                                                    Monthly Rent &amp; FIFO Payment Ledger
                                                </p>
                                                <span className="text-[10px] font-bold text-slate-500">
                                                    {dtDetails.allMonths.length} total months
                                                </span>
                                            </div>
                                            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                                                {dtDetails.allMonths.slice().reverse().map((m: any, idx: number) => (
                                                    <div key={idx} className="p-2.5 rounded-xl bg-[#f8fbff] border border-slate-200/80 flex items-center justify-between text-xs">
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-mono font-bold text-slate-700">{m.month}</span>
                                                            {m.isVacation && (
                                                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700">Vac 50%</span>
                                                            )}
                                                            <span className="text-slate-500 text-[11px]">Rent: <strong>{fmt(m.rent)}</strong></span>
                                                            {m.paid > 0 && (
                                                                <span className="text-emerald-700 text-[11px]">· Paid: {fmt(m.paid)}</span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <span className={`font-black font-mono ${m.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                                Bal: {fmt(m.balance)}
                                                            </span>
                                                            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                                                m.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                                                                m.status === 'Partial' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                                                            }`}>
                                                                {m.status}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex items-center flex-wrap gap-2 pt-2">
                                        {dossierTenant.phone && (
                                            <a
                                                href={`https://wa.me/${dossierTenant.phone.replace(/^0/, '254').replace(/[^0-9]/g, '')}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex-1 min-w-[140px] py-2.5 px-4 rounded-full text-center text-xs font-black text-white shadow-sm flex items-center justify-center gap-1.5"
                                                style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                                            >
                                                WhatsApp Message
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                exportSingleTenantStatementPDF({
                                                    tenant: dossierTenant,
                                                    folioId: `TEN-${String(dossierTenant.tenant_id).padStart(4, '0')}`,
                                                    currentRent: dossierCurrentRent,
                                                    baseRent: dossierBaseRent,
                                                    depositPaid: Number(dossierTenant.deposit_paid || 0),
                                                    balance: currentBal,
                                                    totalPaid: Number(dtDetails?.totalPaidAllTime || 0),
                                                    months: dtDetails?.allMonths || [],
                                                    comrades: dossierComrades,
                                                    orgProfile,
                                                });
                                            }}
                                            className="px-4 py-2.5 rounded-full text-xs font-black text-white shadow-sm flex items-center gap-1.5 transition"
                                            style={{ background: 'linear-gradient(135deg, #be123c, #7c3aed)' }}
                                        >
                                            <FiPrinter size={13} /> PDF Statement
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDossierTenant(null);
                                                openEdit(dossierTenant);
                                            }}
                                            className="px-4 py-2.5 rounded-full text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition"
                                        >
                                            Edit Profile
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                </div>
            )}
        </div>
    );
}
