'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { getLocations, getSettings } from '@/lib/supabase';
import toast from 'react-hot-toast';
import { topProgress } from '@/components/TopProgressBar';
import { useGlobalSearchSync } from '@/lib/useGlobalSearchSync';
import {
    FiCheckSquare,
    FiEdit2,
    FiEye,
    FiEyeOff,
    FiPlus,
    FiRefreshCw,
    FiSave,
    FiSmartphone,
    FiSquare,
    FiTrash2,
    FiX,
} from 'react-icons/fi';
import {
    LuArrowUpDown,
    LuBuilding2,
    LuFileSpreadsheet,
    LuFileText,
    LuHouse,
    LuLayers,
    LuRefreshCw,
    LuSearch,
    LuShield,
    LuSlidersHorizontal,
    LuSmartphone,
    LuSparkles,
    LuTrendingUp,
    LuWallet,
    LuX,
} from 'react-icons/lu';
import { UltraHeroCard } from '@/components/dashboard/UltraHeroCard';
import { AuroraPagination } from '@/components/dashboard/AuroraPagination';
import { AuroraSelect, type AuroraSelectOption } from '@/components/ui/AuroraSelect';
import {
    exportUnitsToExcel,
    exportUnitsToPDF,
    type UnitExportRow,
} from '@/lib/exportPortfolioDocs';
import type { OrgProfileMeta } from '@/lib/exportTenantsExcel';

const fmt = (n: number) => `KES ${(Number(n) || 0).toLocaleString()}`;

const UNIT_TYPES = [
    'Single Room',
    'Double Room',
    'Bedsitter',
    '1 Bedroom',
    '2 Bedroom',
    '3 Bedroom',
    'Shop',
    'Office',
];

const TYPE_TONES: Record<string, string> = {
    'Single Room': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'Double Room': 'bg-purple-50 text-purple-700 border-purple-200',
    Bedsitter: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    '1 Bedroom': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    '2 Bedroom': 'bg-teal-50 text-teal-800 border-teal-200',
    '3 Bedroom': 'bg-blue-50 text-blue-800 border-blue-200',
    Shop: 'bg-amber-50 text-amber-800 border-amber-200',
    Office: 'bg-rose-50 text-rose-700 border-rose-200',
};

type UnitTab = 'all' | 'occupied' | 'vacant' | 'till_ok' | 'till_missing';
type UnitSortKey = 'code' | 'unit_name' | 'location' | 'unit_type' | 'floor' | 'monthly_rent' | 'deposit' | 'status';

interface QuickAssignPanelProps {
    unit: any;
    allConfigs: Record<number, any>;
    onClose: () => void;
    onSaved: () => void;
}

/**
 * Configure per-unit M-Pesa Till modal (Executive Aurora Bright Design).
 */
function QuickAssignPanel({ unit, allConfigs, onClose, onSaved }: QuickAssignPanelProps) {
    const [form, setForm] = useState({
        till_number: '',
        shortcode: '',
        consumer_key: '',
        consumer_secret: '',
        passkey: '',
        environment: 'production',
    });
    const [show, setShow] = useState<Record<string, boolean>>({});
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetch(`/api/mpesa/unit-config/by-unit?unit_id=${unit.unit_id}`)
            .then((r) => r.json())
            .then((d) => {
                if (d.config_id) {
                    setForm((prev) => ({
                        ...prev,
                        till_number: d.till_number || '',
                        shortcode: d.shortcode?.includes('****') ? '' : d.shortcode || '',
                        environment: d.environment || 'production',
                        consumer_key: '',
                        consumer_secret: '',
                        passkey: '',
                    }));
                }
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [unit.unit_id]);

    const copyFromLocation = () => {
        const sameLocConfig = Object.values(allConfigs).find(
            (c: any) => c.location_id === unit.location_id && c.unit_id !== unit.unit_id && c.till_number
        ) as any;
        if (!sameLocConfig) {
            toast.error('No configured unit found in this estate');
            return;
        }
        setForm((prev) => ({
            ...prev,
            till_number: sameLocConfig.till_number || prev.till_number,
            shortcode: sameLocConfig.shortcode?.includes('****') ? prev.shortcode : sameLocConfig.shortcode || prev.shortcode,
            environment: sameLocConfig.environment || prev.environment,
        }));
        toast.success('Copied till config from estate sibling');
    };

    const handleSave = async () => {
        if (!form.till_number.trim()) {
            toast.error('Till number is required');
            return;
        }
        setSaving(true);
        try {
            const res = await fetch('/api/mpesa/unit-config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ unit_id: unit.unit_id, ...form }),
            });
            const data = await res.json();
            if (res.ok) {
                toast.success(`Till configured for ${unit.unit_name}`);
                onSaved();
                onClose();
            } else {
                toast.error(data.error || 'Failed to save till config');
            }
        } catch (e: any) {
            toast.error(e.message || 'Failed to save');
        }
        setSaving(false);
    };

    const envOptions: AuroraSelectOption[] = [
        { value: 'production', label: 'Production (Live Cloud)', subtitle: 'Live M-Pesa C2B & STK settlement', badge: 'Live', badgeTone: 'emerald' },
        { value: 'sandbox', label: 'Sandbox (Testing)', subtitle: 'Safaricom test credentials', badge: 'Dev', badgeTone: 'amber' },
    ];

    const renderSecretField = (label: string, fieldKey: keyof typeof form, placeholder: string) => (
        <div>
            <label className="text-[11px] font-black text-purple-950 mb-1 block uppercase tracking-wider">{label}</label>
            <div className="relative">
                <input
                    type={show[fieldKey] ? 'text' : 'password'}
                    value={form[fieldKey]}
                    onChange={(e) => setForm((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                    placeholder={placeholder}
                    className="w-full pl-3.5 pr-10 py-2.5 bg-white border-2 border-purple-200/80 rounded-2xl text-xs font-bold text-slate-900 focus:outline-none focus:border-purple-500 transition"
                />
                <button
                    type="button"
                    onClick={() => setShow((prev) => ({ ...prev, [fieldKey]: !prev[fieldKey] }))}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:text-purple-700 transition"
                >
                    {show[fieldKey] ? <FiEyeOff size={13} /> : <FiEye size={13} />}
                </button>
            </div>
        </div>
    );

    return (
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-fadeIn"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-[28px] shadow-[0_28px_80px_rgba(7,27,69,0.42)] border border-white/80 w-full max-w-lg overflow-hidden flex flex-col font-sans"
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    className="px-6 py-4 flex items-center justify-between text-white relative overflow-hidden"
                    style={{ background: 'linear-gradient(125deg, #071b45 0%, #6d28d9 55%, #059669 100%)' }}
                >
                    <div className="flex items-center gap-3 relative z-10">
                        <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center">
                            <FiSmartphone size={18} />
                        </div>
                        <div>
                            <h2 className="text-base font-black">Configure Unit M-Pesa Till</h2>
                            <p className="text-xs text-purple-100 mt-0.5">
                                {unit.unit_name} · {unit.arms_locations?.location_name || ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center"
                    >
                        <FiX size={16} />
                    </button>
                </div>

                <div className="mx-5 mt-4 px-3.5 py-2 rounded-2xl bg-purple-50 border border-purple-200 text-xs text-purple-800 font-semibold">
                    Dedicated payment config isolated to <strong>{unit.unit_name}</strong>.
                </div>

                {loading ? (
                    <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
                        <FiRefreshCw size={15} className="animate-spin" />
                        <span className="text-sm font-bold">Loading till config…</span>
                    </div>
                ) : (
                    <div className="p-5 space-y-3.5 bg-gradient-to-b from-white to-[#f8faff]">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-black text-purple-950 mb-1 block uppercase tracking-wider">Till Number *</label>
                                <input
                                    value={form.till_number}
                                    onChange={(e) => setForm((prev) => ({ ...prev, till_number: e.target.value }))}
                                    placeholder="e.g. 9438697"
                                    className="w-full px-3.5 py-2.5 bg-white border-2 border-purple-200 rounded-2xl text-xs font-mono font-black text-slate-900 focus:outline-none focus:border-purple-500 transition"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-black text-purple-950 mb-1 block uppercase tracking-wider">Shortcode</label>
                                <input
                                    value={form.shortcode}
                                    onChange={(e) => setForm((prev) => ({ ...prev, shortcode: e.target.value }))}
                                    placeholder="e.g. 603123"
                                    className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-200 rounded-2xl text-xs font-mono font-black text-slate-900 focus:outline-none focus:border-indigo-500 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-[11px] font-black text-purple-950 mb-1 block uppercase tracking-wider">Environment</label>
                            <AuroraSelect
                                value={form.environment}
                                onChange={(val) => setForm((prev) => ({ ...prev, environment: val }))}
                                options={envOptions}
                                searchable={false}
                                accentColor="purple"
                            />
                        </div>

                        {renderSecretField('Consumer Key', 'consumer_key', 'Enter new value to update')}
                        {renderSecretField('Consumer Secret', 'consumer_secret', 'Enter new value to update')}
                        {renderSecretField('Passkey', 'passkey', 'Enter new value to update')}

                        <button
                            type="button"
                            onClick={copyFromLocation}
                            className="w-full py-2.5 rounded-2xl text-xs font-black border border-purple-200 text-purple-800 bg-purple-50 hover:bg-purple-100 transition"
                        >
                            Copy Till Config from Same-Estate Unit
                        </button>
                    </div>
                )}

                <div className="px-5 py-4 border-t border-slate-100 bg-[#f8faff] flex gap-2.5 justify-end">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-full text-xs font-black text-slate-600 bg-white border border-slate-200 hover:bg-slate-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || loading}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-black text-white shadow-md disabled:opacity-60"
                        style={{ background: 'linear-gradient(95deg, #6d28d9 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        {saving ? <FiRefreshCw size={13} className="animate-spin" /> : <FiSave size={13} />}
                        <span>{saving ? 'Saving…' : 'Save Till Config'}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function UnitsPage() {
    const [units, setUnits] = useState<any[]>([]);
    const [locations, setLocations] = useState<any[]>([]);
    const [orgProfile, setOrgProfile] = useState<OrgProfileMeta>({});
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    // Filter, tab & pagination state
    const [locationId, setLocationId] = useState<number | null>(null);
    const [activeTab, setActiveTab] = useState<UnitTab>('all');
    const [search, setSearch] = useState('');
    const [locationFilter, setLocationFilter] = useState<number>(0);
    const [typeFilter, setTypeFilter] = useState<string>('');
    const [sortBy, setSortBy] = useState<UnitSortKey>('unit_name');
    const [sortAsc, setSortAsc] = useState(true);
    const [compact, setCompact] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [estateCardPage, setEstateCardPage] = useState(1);
    useGlobalSearchSync((q) => { setSearch(q); setPage(1); });
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

    // Modals
    const [showModal, setShowModal] = useState(false);
    const [editItem, setEditItem] = useState<any>(null);
    const [form, setForm] = useState({
        location_id: 0,
        unit_name: '',
        unit_type: 'Single Room',
        monthly_rent: '',
        deposit_amount: '',
        floor_number: '',
        description: '',
    });
    const [saving, setSaving] = useState(false);

    const [tillConfigs, setTillConfigs] = useState<Record<number, any>>({});
    const [quickAssignUnit, setQuickAssignUnit] = useState<any>(null);

    const loadTillConfigs = useCallback(async () => {
        try {
            const res = await fetch('/api/mpesa/unit-config');
            if (!res.ok) return;
            const data = await res.json();
            const map: Record<number, any> = {};
            (data || []).forEach((c: any) => {
                map[c.unit_id] = c;
            });
            setTillConfigs(map);
        } catch {
            /* fallback to not configured badges */
        }
    }, []);

    const loadData = useCallback(async (locId?: number | null) => {
        setLoading(true);
        topProgress.start();
        try {
            const params = locId ? `?location_id=${locId}` : '';
            const [unitsRes, locs, settingsRows] = await Promise.all([
                fetch(`/api/units${params}`).then((r) => r.json()),
                getLocations(),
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
            setUnits(Array.isArray(unitsRes) ? unitsRes : []);
            setLocations(locs || []);
        } catch {
            toast.error('Failed to load units inventory');
        } finally {
            topProgress.done();
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        const saved = localStorage.getItem('arms_location');
        const lid = saved ? parseInt(saved) : null;
        setLocationId(lid);
        loadData(lid);
        loadTillConfigs();
        const handler = (e: any) => {
            setLocationId(e.detail);
            loadData(e.detail);
        };
        window.addEventListener('arms-location-change', handler);
        return () => window.removeEventListener('arms-location-change', handler);
    }, [loadData, loadTillConfigs]);

    const openAdd = () => {
        setEditItem(null);
        setForm({
            location_id: locationFilter || locationId || locations[0]?.location_id || 0,
            unit_name: '',
            unit_type: 'Single Room',
            monthly_rent: '',
            deposit_amount: '',
            floor_number: '',
            description: '',
        });
        setShowModal(true);
    };

    const openEdit = (u: any) => {
        setEditItem(u);
        setForm({
            location_id: u.location_id,
            unit_name: u.unit_name,
            unit_type: u.unit_type || 'Single Room',
            monthly_rent: String(u.monthly_rent || ''),
            deposit_amount: String(u.deposit_amount || ''),
            floor_number: u.floor_number || '',
            description: u.description || '',
        });
        setShowModal(true);
    };

    const handleSave = async () => {
        if (saving) return;
        if (!form.unit_name.trim() || !form.location_id || !form.monthly_rent) {
            toast.error('Unit name, estate, and monthly rent are required');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                ...form,
                monthly_rent: parseFloat(form.monthly_rent),
                deposit_amount: parseFloat(form.deposit_amount || '0'),
            };
            if (editItem) {
                const res = await fetch('/api/units', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ unit_id: editItem.unit_id, ...payload }),
                });
                const data = await res.json();
                if (!res.ok) {
                    toast.error(data.error || 'Failed to update unit');
                    setSaving(false);
                    return;
                }
                toast.success('Unit updated!');
                setShowModal(false);
            } else {
                const res = await fetch('/api/units', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                const data = await res.json();
                if (!res.ok) {
                    toast.error(data.error || 'Failed to add unit');
                    setSaving(false);
                    return;
                }
                toast.success('Unit added!');
                setForm({
                    location_id: form.location_id,
                    unit_name: '',
                    unit_type: form.unit_type,
                    monthly_rent: '',
                    deposit_amount: '',
                    floor_number: '',
                    description: '',
                });
            }
            loadData(locationId);
        } catch (e: any) {
            toast.error(e.message || 'Failed to save unit');
        }
        setSaving(false);
    };

    const handleDelete = async (id: number, name: string) => {
        if (!confirm(`Deactivate unit "${name}"?`)) return;
        try {
            const res = await fetch(`/api/units?unit_id=${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error || 'Failed to deactivate unit');
                return;
            }
            toast.success('Unit deactivated');
            loadData(locationId);
        } catch {
            toast.error('Failed to deactivate unit');
        }
    };

    const filtered = useMemo(() => {
        let items = [...units];
        if (activeTab === 'occupied') items = items.filter((u) => u.status === 'Occupied');
        else if (activeTab === 'vacant') items = items.filter((u) => u.status !== 'Occupied');
        else if (activeTab === 'till_ok') items = items.filter((u) => Boolean(tillConfigs[u.unit_id]?.till_number));
        else if (activeTab === 'till_missing') items = items.filter((u) => !tillConfigs[u.unit_id]?.till_number);

        if (locationFilter) items = items.filter((u) => u.location_id === locationFilter);
        if (typeFilter) items = items.filter((u) => u.unit_type === typeFilter);

        if (search.trim()) {
            const q = search.toLowerCase().trim();
            items = items.filter((u) => {
                const code = `unt-${String(u.unit_id).padStart(4, '0')}`;
                const tillNo = tillConfigs[u.unit_id]?.till_number || '';
                return (
                    u.unit_name?.toLowerCase().includes(q) ||
                    u.unit_type?.toLowerCase().includes(q) ||
                    u.arms_locations?.location_name?.toLowerCase().includes(q) ||
                    (u.floor_number || '').toLowerCase().includes(q) ||
                    tillNo.toLowerCase().includes(q) ||
                    code.includes(q)
                );
            });
        }

        const dir = sortAsc ? 1 : -1;
        items.sort((a, b) => {
            if (sortBy === 'code') return (a.unit_id - b.unit_id) * dir;
            if (sortBy === 'monthly_rent') return ((Number(a.monthly_rent) || 0) - (Number(b.monthly_rent) || 0)) * dir;
            if (sortBy === 'deposit') return ((Number(a.deposit_amount) || 0) - (Number(b.deposit_amount) || 0)) * dir;
            if (sortBy === 'location') return (a.arms_locations?.location_name || '').localeCompare(b.arms_locations?.location_name || '') * dir;
            if (sortBy === 'unit_type') return (a.unit_type || '').localeCompare(b.unit_type || '') * dir;
            if (sortBy === 'floor') return (a.floor_number || '').localeCompare(b.floor_number || '') * dir;
            if (sortBy === 'status') return (a.status || '').localeCompare(b.status || '') * dir;
            return (a.unit_name || '').localeCompare(b.unit_name || '') * dir;
        });
        return items;
    }, [units, activeTab, locationFilter, typeFilter, search, sortBy, sortAsc, tillConfigs]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    const occupied = units.filter((u) => u.status === 'Occupied').length;
    const vacant = Math.max(0, units.length - occupied);
    const occupancyRate = units.length > 0 ? Math.round((occupied / units.length) * 100) : 0;
    const totalRentValue = units.filter((u) => u.status === 'Occupied').reduce((s, u) => s + (Number(u.monthly_rent) || 0), 0);
    const vacantRentLoss = units.filter((u) => u.status !== 'Occupied').reduce((s, u) => s + (Number(u.monthly_rent) || 0), 0);
    const totalDepositPool = units.reduce((s, u) => s + (Number(u.deposit_amount) || 0), 0);
    const tillsConfiguredCount = units.filter((u) => Boolean(tillConfigs[u.unit_id]?.till_number)).length;
    const tillsMissingCount = units.length - tillsConfiguredCount;

    const locationStats = useMemo(() => {
        const map: Record<number, { id: number; name: string; total: number; occupied: number; rentPotential: number }> = {};
        locations.forEach((l) => {
            map[l.location_id] = { id: l.location_id, name: l.location_name, total: 0, occupied: 0, rentPotential: 0 };
        });
        units.forEach((u) => {
            if (map[u.location_id]) {
                map[u.location_id].total += 1;
                map[u.location_id].rentPotential += Number(u.monthly_rent) || 0;
                if (u.status === 'Occupied') map[u.location_id].occupied += 1;
            }
        });
        return Object.values(map).filter((l) => l.total > 0);
    }, [units, locations]);

    const estateCardPages = Math.max(1, Math.ceil(locationStats.length / 10));
    const safeEstateCardPage = Math.min(estateCardPage, estateCardPages);
    const paginatedEstateCards = locationStats.slice((safeEstateCardPage - 1) * 10, safeEstateCardPage * 10);

    const allPaginatedSelected = paginated.length > 0 && paginated.every((u) => selectedIds.has(u.unit_id));
    const toggleSelectAll = () => {
        if (allPaginatedSelected) {
            setSelectedIds((prev) => {
                const next = new Set(prev);
                paginated.forEach((u) => next.delete(u.unit_id));
                return next;
            });
        } else {
            setSelectedIds((prev) => {
                const next = new Set(prev);
                paginated.forEach((u) => next.add(u.unit_id));
                return next;
            });
        }
    };

    const toggleSelectOne = (id: number) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleSort = (field: UnitSortKey) => {
        if (sortBy === field) setSortAsc((v) => !v);
        else {
            setSortBy(field);
            setSortAsc(field !== 'monthly_rent' && field !== 'deposit');
        }
        setPage(1);
    };

    const buildExportRows = (subset?: any[]): UnitExportRow[] =>
        (subset || filtered).map((u, idx) => ({
            no: idx + 1,
            code: `UNT-${String(u.unit_id).padStart(4, '0')}`,
            unitName: u.unit_name || '',
            locationName: u.arms_locations?.location_name || 'Unassigned',
            unitType: u.unit_type || 'Single Room',
            floorNumber: u.floor_number || '',
            monthlyRent: Number(u.monthly_rent) || 0,
            depositAmount: Number(u.deposit_amount) || 0,
            status: u.status || 'Vacant',
            tillNumber: tillConfigs[u.unit_id]?.till_number || 'Not Configured',
            description: u.description || '',
        }));

    const handleExportExcel = async (subset?: any[]) => {
        const list = subset || filtered;
        if (list.length === 0) {
            toast.error('No units to export');
            return;
        }
        setExporting(true);
        const t = toast.loading(`Generating Ultra Excel for ${list.length} units…`);
        try {
            await exportUnitsToExcel(buildExportRows(list), 'Units Inventory, Rates & M-Pesa Tills Schedule', 'ARMS Admin', orgProfile);
            toast.success(`Exported ${list.length} units to Ultra Excel!`, { id: t });
        } catch (err: any) {
            toast.error(err?.message || 'Excel export failed', { id: t });
        }
        setExporting(false);
    };

    const handleExportPDF = (subset?: any[]) => {
        const list = subset || filtered;
        if (list.length === 0) {
            toast.error('No units to export');
            return;
        }
        exportUnitsToPDF(buildExportRows(list), 'Units Inventory, Rates & M-Pesa Tills Schedule', 'ARMS Admin', orgProfile);
    };

    const estateFilterOptions: AuroraSelectOption[] = useMemo(
        () => [
            { value: 0, label: `All Estates (${locations.length})`, subtitle: `${units.length} configured units`, badge: 'All', badgeTone: 'blue' },
            ...locations.map((l) => {
                const cnt = units.filter((u) => u.location_id === l.location_id).length;
                return {
                    value: l.location_id,
                    label: l.location_name,
                    subtitle: l.address || 'Property estate',
                    badge: `${cnt} units`,
                    badgeTone: (cnt > 0 ? 'emerald' : 'slate') as AuroraSelectOption['badgeTone'],
                };
            }),
        ],
        [locations, units]
    );

    const typeFilterOptions: AuroraSelectOption[] = [
        { value: '', label: 'All Unit Categories', subtitle: 'Every room & commercial type', badge: 'All', badgeTone: 'purple' },
        ...UNIT_TYPES.map((ut) => {
            const cnt = units.filter((u) => u.unit_type === ut).length;
            return {
                value: ut,
                label: ut,
                subtitle: 'Rentable unit class',
                badge: `${cnt}`,
                badgeTone: (cnt > 0 ? 'blue' : 'slate') as AuroraSelectOption['badgeTone'],
            };
        }),
    ];

    const sortOptions: AuroraSelectOption[] = [
        { value: 'unit_name', label: 'Sort: Unit Name', subtitle: 'Alphabetical room order', badge: 'A–Z', badgeTone: 'blue' },
        { value: 'monthly_rent', label: 'Sort: Monthly Rent', subtitle: 'Highest / lowest pricing', badge: 'KES', badgeTone: 'emerald' },
        { value: 'location', label: 'Sort: Estate / Location', subtitle: 'Grouped by property', badge: 'Estate', badgeTone: 'purple' },
        { value: 'status', label: 'Sort: Occupancy Status', subtitle: 'Occupied vs vacant', badge: 'Occ', badgeTone: 'amber' },
        { value: 'deposit', label: 'Sort: Standard Deposit', subtitle: 'Security reserve amount', badge: 'Dep', badgeTone: 'slate' },
    ];

    const modalLocationOptions: AuroraSelectOption[] = locations.map((l) => ({
        value: l.location_id,
        label: l.location_name,
        subtitle: l.address || 'Rental estate',
        badge: `${units.filter((u) => u.location_id === l.location_id).length} units`,
        badgeTone: 'blue',
    }));

    const modalUnitTypeOptions: AuroraSelectOption[] = UNIT_TYPES.map((t) => ({
        value: t,
        label: t,
        subtitle: 'Unit configuration category',
        badge: t.includes('Bedroom') || t === 'Shop' || t === 'Office' ? 'Prem' : 'Std',
        badgeTone: 'purple',
    }));

    const hasActiveFilters = Boolean(search.trim() || locationFilter !== 0 || typeFilter || activeTab !== 'all');
    const pad = compact ? 'py-2 px-2.5' : 'py-3 px-3';

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[420px] gap-3">
                <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-lg animate-pulse"
                    style={{ background: 'linear-gradient(135deg, #071b45, #1d4ed8, #059669)' }}
                >
                    <LuHouse size={24} />
                </div>
                <p className="text-sm font-black text-slate-700 tracking-tight">Loading Units &amp; Till Inventory…</p>
            </div>
        );
    }

    return (
        <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 pb-16 font-sans text-slate-800">
            {/* 1. EXECUTIVE AURORA COMMAND HEADER */}
            <div className="bg-white/95 backdrop-blur-xl border border-white rounded-[24px] p-4 sm:p-5 shadow-[0_6px_28px_rgba(15,40,90,0.08)] flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                        style={{ background: 'linear-gradient(135deg, #071b45 0%, #1d4ed8 55%, #059669 100%)' }}
                    >
                        <LuHouse size={22} className="text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                                Units, Rooms &amp; M-Pesa Tills Matrix
                            </h1>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {occupancyRate}% OCCUPIED
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                            <b className="text-slate-800">{units.length}</b> configured units ·{' '}
                            <b className="text-emerald-700">{occupied}</b> occupied ·{' '}
                            <b className="text-amber-700">{vacant}</b> vacant ·{' '}
                            <b className="text-purple-700">{tillsConfiguredCount}</b> tills mapped
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => {
                            loadData(locationId);
                            loadTillConfigs();
                        }}
                        title="Refresh units & till status"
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
                        <span>{exporting ? 'Exporting…' : `Excel (${filtered.length})`}</span>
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
                        onClick={openAdd}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-black text-white shadow-[0_8px_20px_rgba(79,70,229,0.38)] hover:scale-[1.02] active:scale-95 transition"
                        style={{ background: 'linear-gradient(95deg, #071b45 0%, #4f46e5 55%, #059669 100%)' }}
                    >
                        <FiPlus size={15} />
                        <span>Add Unit / Room</span>
                    </button>
                </div>
            </div>

            {/* 2. 8 SYMMETRIC ULTRA 3D-ORB PEARL HERO CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <UltraHeroCard
                    variant="blue"
                    icon={<LuHouse size={20} />}
                    value={String(units.length)}
                    label="Total Configured Units"
                    sublabel={`Across ${locationStats.length} active property estate(s)`}
                    badge="Inventory"
                    trendSeries={locationStats.map((l) => l.total)}
                    onClick={() => { setActiveTab('all'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuTrendingUp size={20} />}
                    value={String(occupied)}
                    label="Occupied Revenue Units"
                    sublabel={`${occupancyRate}% active lease occupancy`}
                    badge="Leased"
                    trendSeries={locationStats.map((l) => l.occupied)}
                    onClick={() => { setActiveTab('occupied'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="amber"
                    icon={<LuSparkles size={20} />}
                    value={String(vacant)}
                    label="Vacant Ready Units"
                    sublabel="Available for immediate move-in"
                    badge={vacant > 0 ? 'Ready' : '100% Full'}
                    pulse={vacant > 0}
                    onClick={() => { setActiveTab('vacant'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="cyan"
                    icon={<LuBuilding2 size={20} />}
                    value={`${occupancyRate}%`}
                    label="Occupancy Efficiency"
                    sublabel={`${occupied} / ${units.length} occupied units`}
                    badge={occupancyRate >= 80 ? 'Optimal' : 'Growing'}
                />
                <UltraHeroCard
                    variant="emerald"
                    icon={<LuWallet size={20} />}
                    value={fmt(totalRentValue)}
                    label="Realized Monthly Revenue"
                    sublabel="From currently occupied rooms"
                    badge="Occupied Roll"
                    trendSeries={locationStats.map((l) => l.rentPotential)}
                />
                <UltraHeroCard
                    variant="rose"
                    icon={<LuWallet size={20} />}
                    value={fmt(vacantRentLoss)}
                    label="Vacancy Potential Opportunity"
                    sublabel={`${vacant} empty unit(s) monthly value`}
                    badge="Idle Opportunity"
                    pulse={vacantRentLoss > 0}
                    onClick={() => { setActiveTab('vacant'); setPage(1); }}
                />
                <UltraHeroCard
                    variant="purple"
                    icon={<LuShield size={20} />}
                    value={fmt(totalDepositPool)}
                    label="Standard Deposit Pool"
                    sublabel="Configured security terms across units"
                    badge="Reserves"
                />
                <UltraHeroCard
                    variant="blue"
                    icon={<LuSmartphone size={20} />}
                    value={`${tillsConfiguredCount} / ${units.length}`}
                    label="Unit Tills Mapped"
                    sublabel={`${tillsMissingCount} unconfigured till(s)`}
                    badge="M-Pesa / Buni"
                    onClick={() => { setActiveTab(tillsMissingCount > 0 ? 'till_missing' : 'till_ok'); setPage(1); }}
                />
            </div>

            {/* 3. PER-ESTATE OCCUPANCY SHOWCASE (10 / PAGE) */}
            {locationStats.length > 0 && (
                <div className="bg-white/95 backdrop-blur-xl rounded-[24px] border border-white shadow-[0_6px_28px_rgba(15,40,90,0.07)] overflow-hidden">
                    <div
                        className="px-5 py-3 text-white flex items-center justify-between flex-wrap gap-2"
                        style={{ background: 'linear-gradient(115deg, #071b45 0%, #1d4ed8 60%, #059669 100%)' }}
                    >
                        <div className="flex items-center gap-2">
                            <LuBuilding2 size={16} className="text-emerald-300" />
                            <span className="text-xs font-black uppercase tracking-wider">Estate Unit Capacity Breakdown</span>
                        </div>
                        <span className="text-[10.5px] font-bold text-cyan-100">Click any estate card to filter Units DataGrid below</span>
                    </div>

                    <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        {paginatedEstateCards.map((loc, idx) => {
                            const pct = loc.total > 0 ? Math.round((loc.occupied / loc.total) * 100) : 0;
                            const isSelected = locationFilter === loc.id;
                            return (
                                <button
                                    key={loc.id}
                                    type="button"
                                    onClick={() => {
                                        setLocationFilter(isSelected ? 0 : loc.id);
                                        setPage(1);
                                    }}
                                    className={`text-left relative overflow-hidden p-3.5 rounded-2xl border transition-all ${
                                        isSelected
                                            ? 'bg-gradient-to-br from-indigo-50 to-purple-50 border-indigo-500 ring-2 ring-indigo-400/40 shadow-md'
                                            : 'bg-[#f8fbff] border-slate-200/90 hover:border-blue-400 hover:bg-white'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 truncate">
                                            {(safeEstateCardPage - 1) * 10 + idx + 1}. {loc.name}
                                        </span>
                                        {isSelected && (
                                            <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[8.5px] font-black">SCOPED</span>
                                        )}
                                    </div>
                                    <div className="flex items-baseline justify-between">
                                        <span className="text-lg font-black text-slate-900">{loc.total} <span className="text-[10px] font-bold text-slate-500">units</span></span>
                                        <span className="text-[10px] font-black text-emerald-700">{pct}% occ</span>
                                    </div>
                                    <div className="mt-2 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                        <div
                                            className="h-full rounded-full"
                                            style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #2563eb 0%, #10b981 100%)' }}
                                        />
                                    </div>
                                    <p className="text-[9.5px] font-mono font-bold text-slate-500 mt-1.5 truncate">
                                        Cap: {fmt(loc.rentPotential)}/mo
                                    </p>
                                </button>
                            );
                        })}
                    </div>

                    {locationStats.length > 10 && (
                        <AuroraPagination
                            page={safeEstateCardPage}
                            totalPages={estateCardPages}
                            totalItems={locationStats.length}
                            pageSize={10}
                            onPageChange={setEstateCardPage}
                        />
                    )}
                </div>
            )}

            {/* 4. EXECUTIVE AURORA SEARCH & FILTER CONTROL DECK */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[24px] p-4 sm:p-5 border border-white shadow-[0_6px_28px_rgba(15,40,90,0.07)] flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[230px]">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg bg-gradient-to-br from-[#071b45] to-indigo-600 text-white flex items-center justify-center pointer-events-none">
                        <LuSearch size={12} />
                    </span>
                    <input
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                        placeholder="Search unit name, UNT code, estate, type, floor, or till number…"
                        className="w-full pl-10 pr-8 py-2.5 bg-[#f8faff] border border-blue-200/80 rounded-2xl text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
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

                <div className="w-full sm:w-56">
                    <AuroraSelect
                        value={locationFilter}
                        onChange={(val) => {
                            setLocationFilter(Number(val) || 0);
                            setPage(1);
                        }}
                        options={estateFilterOptions}
                        placeholder="Filter Estate…"
                        searchPlaceholder="Search estate…"
                        icon={<LuBuilding2 size={14} />}
                        iconBgClass="bg-emerald-100 text-emerald-700"
                        accentColor="emerald"
                    />
                </div>

                <div className="w-full sm:w-52">
                    <AuroraSelect
                        value={typeFilter}
                        onChange={(val) => {
                            setTypeFilter(val);
                            setPage(1);
                        }}
                        options={typeFilterOptions}
                        placeholder="All Unit Types"
                        searchable={false}
                        icon={<LuLayers size={14} />}
                        iconBgClass="bg-blue-100 text-blue-700"
                        accentColor="blue"
                    />
                </div>

                <div className="w-full sm:w-52">
                    <AuroraSelect
                        value={sortBy}
                        onChange={(val) => {
                            const k = val as UnitSortKey;
                            setSortBy(k);
                            setSortAsc(k !== 'monthly_rent' && k !== 'deposit');
                            setPage(1);
                        }}
                        options={sortOptions}
                        searchable={false}
                        icon={<LuSlidersHorizontal size={14} />}
                        iconBgClass="bg-purple-100 text-purple-700"
                        accentColor="purple"
                    />
                </div>

                {hasActiveFilters && (
                    <button
                        type="button"
                        onClick={() => {
                            setSearch('');
                            setLocationFilter(0);
                            setTypeFilter('');
                            setActiveTab('all');
                            setPage(1);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2.5 rounded-2xl text-xs font-black text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
                    >
                        <LuX size={12} /> Reset
                    </button>
                )}
            </div>

            {/* 5. ULTRA MULTI-BAND GROUPED UNITS & TILLS DATAGRID */}
            <div className="bg-white/95 backdrop-blur-xl rounded-[26px] border border-white shadow-[0_8px_36px_rgba(12,35,90,0.08)] overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-r from-[#f8f6ff] via-white to-[#ecfdf5]/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70">
                        {[
                            { id: 'all', label: 'All Units', count: units.length, cls: 'bg-gradient-to-r from-[#071b45] via-purple-700 to-violet-600 text-white shadow-sm' },
                            { id: 'occupied', label: 'Occupied', count: occupied, cls: 'bg-emerald-600 text-white shadow-sm' },
                            { id: 'vacant', label: 'Vacant Ready', count: vacant, cls: 'bg-amber-600 text-white shadow-sm' },
                            { id: 'till_ok', label: 'Till Configured', count: tillsConfiguredCount, cls: 'bg-blue-700 text-white shadow-sm' },
                            { id: 'till_missing', label: 'Missing Till', count: tillsMissingCount, cls: 'bg-rose-600 text-white shadow-sm' },
                        ].map((tab) => {
                            const act = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(tab.id as UnitTab);
                                        setPage(1);
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                                        act ? tab.cls : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <span>{tab.label}</span>
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${act ? 'bg-white/20 text-white' : 'bg-white text-slate-700'}`}>
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-2">
                        <select
                            value={pageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setPage(1);
                            }}
                            aria-label="Rows per page"
                            className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-extrabold text-slate-700 outline-none hover:border-purple-300 cursor-pointer shadow-xs"
                        >
                            <option value={10}>10 rows</option>
                            <option value={15}>15 rows</option>
                            <option value={25}>25 rows</option>
                            <option value={50}>50 rows</option>
                            <option value={100}>100 rows</option>
                        </select>

                        <button
                            type="button"
                            onClick={() => setCompact((c) => !c)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[11px] font-extrabold transition shadow-xs ${
                                compact ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300'
                            }`}
                        >
                            <LuLayers size={12} />
                            <span>{compact ? 'Comfortable' : 'Compact'}</span>
                        </button>
                    </div>
                </div>

                {paginated.length === 0 ? (
                    <div className="text-center py-20 px-4">
                        <LuHouse className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                        <p className="text-sm font-black text-slate-700">No units match current filters</p>
                        <p className="text-xs text-slate-400 mt-1">Adjust search, estate, category, or status tabs above</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1240px] text-xs border-collapse">
                            <thead>
                                <tr className="text-[10px] font-black uppercase tracking-wider text-white">
                                    <th colSpan={3} className="py-2 px-3 text-left bg-slate-900 border-r border-white/15">
                                        # &amp; Unit Identity
                                    </th>
                                    <th colSpan={3} className="py-2 px-3 text-center bg-gradient-to-r from-purple-700 to-violet-700 border-r border-white/15">
                                        Estate, Category Type &amp; Floor Layout
                                    </th>
                                    <th colSpan={3} className="py-2 px-3 text-center bg-gradient-to-r from-blue-700 to-cyan-600 border-r border-white/15">
                                        Rental Pricing, Deposit &amp; M-Pesa Till
                                    </th>
                                    <th colSpan={2} className="py-2 px-3 text-center bg-gradient-to-r from-rose-700 to-emerald-700">
                                        Occupancy &amp; Quick Controls
                                    </th>
                                </tr>
                                <tr className="bg-slate-50/95 border-b-2 border-slate-200 text-[10.5px] font-extrabold text-slate-600 uppercase">
                                    <th className="py-2.5 px-2.5 text-center w-14">
                                        <div className="inline-flex items-center gap-1.5">
                                            <button type="button" onClick={toggleSelectAll} className="text-slate-400 hover:text-purple-700 transition">
                                                {allPaginatedSelected ? <FiCheckSquare size={15} className="text-purple-700" /> : <FiSquare size={15} />}
                                            </button>
                                            <span>#</span>
                                        </div>
                                    </th>
                                    <th className="py-2.5 px-2.5 text-left">
                                        <button type="button" onClick={() => handleSort('code')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Code <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-left border-r border-slate-200/80">
                                        <button type="button" onClick={() => handleSort('unit_name')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Unit / Room Name <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-left bg-purple-50/40">
                                        <button type="button" onClick={() => handleSort('location')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Estate / Property <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-left bg-purple-50/40">
                                        <button type="button" onClick={() => handleSort('unit_type')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Category <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-center bg-purple-50/50 border-r border-slate-200/80">
                                        <button type="button" onClick={() => handleSort('floor')} className="inline-flex items-center gap-1 hover:text-purple-700">
                                            Floor <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-blue-50/40">
                                        <button type="button" onClick={() => handleSort('monthly_rent')} className="inline-flex items-center gap-1 ml-auto hover:text-blue-700">
                                            Monthly Rent <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-right bg-cyan-50/40">
                                        <button type="button" onClick={() => handleSort('deposit')} className="inline-flex items-center gap-1 ml-auto hover:text-cyan-700">
                                            Deposit <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-center bg-cyan-50/50 border-r border-slate-200/80">M-Pesa Till</th>
                                    <th className="py-2.5 px-3 text-center bg-rose-50/40">
                                        <button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1 hover:text-rose-700">
                                            Status <LuArrowUpDown size={11} />
                                        </button>
                                    </th>
                                    <th className="py-2.5 px-3 text-center bg-emerald-50/40">Actions</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {paginated.map((u, idx) => {
                                    const rowNum = (safePage - 1) * pageSize + idx + 1;
                                    const isSelected = selectedIds.has(u.unit_id);
                                    const cfg = tillConfigs[u.unit_id];
                                    const hasTill = Boolean(cfg?.till_number);
                                    const code = `UNT-${String(u.unit_id).padStart(4, '0')}`;
                                    const isOcc = u.status === 'Occupied';
                                    return (
                                        <tr
                                            key={u.unit_id}
                                            className={`transition-colors hover:bg-purple-50/30 ${isSelected ? 'bg-indigo-50/60' : ''}`}
                                        >
                                            <td className={`${pad} text-center whitespace-nowrap`}>
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSelectOne(u.unit_id)}
                                                        className="text-slate-400 hover:text-purple-700"
                                                    >
                                                        {isSelected ? <FiCheckSquare size={15} className="text-purple-700" /> : <FiSquare size={15} />}
                                                    </button>
                                                    <span className="inline-flex w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-black text-slate-700 items-center justify-center">
                                                        {rowNum}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className={`${pad} whitespace-nowrap`}>
                                                <span className="inline-flex items-center gap-1 font-mono font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200/70">
                                                    {code}
                                                </span>
                                            </td>
                                            <td className={`${pad} border-r border-slate-100`}>
                                                <p className="font-black text-slate-900">{u.unit_name}</p>
                                                {u.description && (
                                                    <p className="text-[10px] text-slate-500 truncate max-w-[190px]">{u.description}</p>
                                                )}
                                            </td>
                                            <td className={`${pad} bg-purple-50/15 font-bold text-slate-800 whitespace-nowrap`}>
                                                {u.arms_locations?.location_name || '—'}
                                            </td>
                                            <td className={`${pad} bg-purple-50/15 whitespace-nowrap`}>
                                                <span
                                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[10.5px] font-extrabold ${
                                                        TYPE_TONES[u.unit_type] || 'bg-slate-100 text-slate-700 border-slate-200'
                                                    }`}
                                                >
                                                    {u.unit_type || 'Standard'}
                                                </span>
                                            </td>
                                            <td className={`${pad} text-center bg-purple-50/20 border-r border-slate-100 whitespace-nowrap font-semibold text-slate-600`}>
                                                {u.floor_number || '—'}
                                            </td>
                                            <td className={`${pad} text-right font-mono bg-blue-50/15 font-black text-emerald-700 whitespace-nowrap`}>
                                                {fmt(u.monthly_rent)}
                                            </td>
                                            <td className={`${pad} text-right font-mono bg-cyan-50/20 whitespace-nowrap`}>
                                                <span className="inline-flex px-2 py-0.5 rounded-xl bg-cyan-100/80 text-cyan-900 font-black">
                                                    {fmt(u.deposit_amount || 0)}
                                                </span>
                                            </td>
                                            <td className={`${pad} text-center bg-cyan-50/25 border-r border-slate-100 whitespace-nowrap`}>
                                                <button
                                                    type="button"
                                                    onClick={() => setQuickAssignUnit(u)}
                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono font-black border transition hover:scale-105 ${
                                                        hasTill
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                                    }`}
                                                >
                                                    <FiSmartphone size={11} />
                                                    <span>{hasTill ? cfg.till_number : 'Configure Till'}</span>
                                                </button>
                                            </td>
                                            <td className={`${pad} text-center bg-rose-50/15 whitespace-nowrap`}>
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                                        isOcc
                                                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                            : 'bg-amber-100 text-amber-800 border-amber-200'
                                                    }`}
                                                >
                                                    <span className={`w-1.5 h-1.5 rounded-full ${isOcc ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                                    {u.status || 'Vacant'}
                                                </span>
                                            </td>
                                            <td className={`${pad} text-center bg-emerald-50/15 whitespace-nowrap`}>
                                                <div className="inline-flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setQuickAssignUnit(u)}
                                                        className="px-2.5 py-1 rounded-full bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-extrabold transition"
                                                    >
                                                        Till
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(u)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-extrabold transition"
                                                    >
                                                        <FiEdit2 size={10} /> Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(u.unit_id, u.unit_name)}
                                                        className="p-1.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white transition"
                                                        title="Deactivate unit"
                                                    >
                                                        <FiTrash2 size={11} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>

                            <tfoot>
                                <tr className="border-t-2 border-slate-300 bg-gradient-to-r from-purple-50 via-blue-50 to-emerald-50 font-black font-mono text-xs text-slate-900">
                                    <td colSpan={6} className="py-3 px-3 text-right uppercase text-[10.5px] text-slate-600 border-r border-slate-200">
                                        Filtered Unit Totals ({filtered.length} rooms):
                                    </td>
                                    <td className="py-3 px-3 text-right text-emerald-700 whitespace-nowrap">
                                        {fmt(filtered.reduce((s, u) => s + (Number(u.monthly_rent) || 0), 0))}/mo
                                    </td>
                                    <td className="py-3 px-3 text-right text-cyan-800 whitespace-nowrap">
                                        {fmt(filtered.reduce((s, u) => s + (Number(u.deposit_amount) || 0), 0))}
                                    </td>
                                    <td className="py-3 px-3 text-center border-r border-slate-200 text-[10px] font-sans text-purple-800">
                                        {filtered.filter((u) => Boolean(tillConfigs[u.unit_id]?.till_number)).length} Tills
                                    </td>
                                    <td className="py-3 px-3 text-center text-[10px] font-sans text-emerald-800">
                                        {filtered.filter((u) => u.status === 'Occupied').length} Occ
                                    </td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}

                <AuroraPagination
                    page={safePage}
                    totalPages={totalPages}
                    totalItems={filtered.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                />
            </div>

            {/* Floating Bulk Action Bar */}
            {selectedIds.size > 0 && (
                <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 bg-[#071b45]/95 text-white backdrop-blur-xl px-5 py-3 rounded-full shadow-[0_14px_40px_rgba(7,27,69,0.45)] border border-cyan-400/35 flex items-center gap-3 animate-fadeIn">
                    <span className="text-xs font-black text-emerald-300">
                        {selectedIds.size} unit{selectedIds.size > 1 ? 's' : ''} selected
                    </span>
                    <div className="h-4 w-px bg-white/20" />
                    <button
                        type="button"
                        onClick={() => handleExportExcel(units.filter((u) => selectedIds.has(u.unit_id)))}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-xs font-black transition"
                    >
                        <LuFileSpreadsheet size={13} /> Excel Selected
                    </button>
                    <button
                        type="button"
                        onClick={() => handleExportPDF(units.filter((u) => selectedIds.has(u.unit_id)))}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-xs font-black transition"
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

            {/* 6. BRIGHT EXECUTIVE AURORA ADD / EDIT UNIT MODAL (WITH AURORA SELECT) */}
            {showModal && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-fadeIn"
                    onClick={() => setShowModal(false)}
                >
                    <div
                        className="bg-white rounded-[28px] shadow-[0_28px_80px_rgba(7,27,69,0.42)] border border-white/80 w-full max-w-xl overflow-hidden flex flex-col font-sans"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="px-6 py-5 flex items-center justify-between text-white relative overflow-hidden"
                            style={{
                                background: editItem
                                    ? 'linear-gradient(125deg, #4f46e5 0%, #7c3aed 55%, #06b6d4 100%)'
                                    : 'linear-gradient(125deg, #06b6d4 0%, #2563eb 45%, #10b981 100%)',
                            }}
                        >
                            <div className="flex items-center gap-3 relative z-10">
                                <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center">
                                    <LuHouse size={20} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-black">{editItem ? 'Update Rental Unit' : 'Add New Unit / Room'}</h2>
                                    <p className="text-xs text-white/85">Configure unit estate assignment, pricing, and deposit terms</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 text-white flex items-center justify-center relative z-10"
                            >
                                <FiX size={18} />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 bg-gradient-to-b from-white to-[#f8faff]">
                            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/70 border border-sky-200 space-y-3.5">
                                <div>
                                    <label className="text-xs font-black text-sky-950 mb-1.5 block">Property Estate *</label>
                                    <AuroraSelect
                                        value={form.location_id || ''}
                                        onChange={(val) => setForm({ ...form, location_id: parseInt(val || '0', 10) || 0 })}
                                        options={modalLocationOptions}
                                        placeholder="Select estate…"
                                        searchPlaceholder="Search estate…"
                                        icon={<LuBuilding2 size={14} />}
                                        iconBgClass="bg-emerald-100 text-emerald-700"
                                        accentColor="emerald"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    <div>
                                        <label className="text-xs font-black text-sky-950 mb-1.5 block">Unit / Room Name *</label>
                                        <input
                                            id="u-unit-name"
                                            value={form.unit_name}
                                            onChange={(e) => setForm({ ...form, unit_name: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-white border-2 border-sky-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-blue-500 transition"
                                            placeholder="e.g. Room A1"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-black text-sky-950 mb-1.5 block">Category / Type</label>
                                        <AuroraSelect
                                            value={form.unit_type}
                                            onChange={(val) => setForm({ ...form, unit_type: val })}
                                            options={modalUnitTypeOptions}
                                            searchable={false}
                                            icon={<LuLayers size={14} />}
                                            iconBgClass="bg-purple-100 text-purple-700"
                                            accentColor="purple"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    <div>
                                        <label className="text-xs font-black text-emerald-950 mb-1.5 block">Monthly Rent (KES) *</label>
                                        <input
                                            id="u-rent"
                                            type="number"
                                            value={form.monthly_rent}
                                            onChange={(e) => setForm({ ...form, monthly_rent: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-white border-2 border-emerald-200 rounded-2xl text-xs sm:text-sm font-mono font-black text-slate-900 focus:outline-none focus:border-emerald-500 transition"
                                            placeholder="0"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-black text-cyan-950 mb-1.5 block">Standard Deposit (KES)</label>
                                        <input
                                            id="u-deposit"
                                            type="number"
                                            value={form.deposit_amount}
                                            onChange={(e) => setForm({ ...form, deposit_amount: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-white border-2 border-cyan-200 rounded-2xl text-xs sm:text-sm font-mono font-black text-slate-900 focus:outline-none focus:border-cyan-500 transition"
                                            placeholder="0"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    <div>
                                        <label className="text-xs font-black text-purple-950 mb-1.5 block">Floor / Wing</label>
                                        <input
                                            id="u-floor"
                                            value={form.floor_number}
                                            onChange={(e) => setForm({ ...form, floor_number: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-white border-2 border-purple-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-purple-500 transition"
                                            placeholder="e.g. Ground Floor"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-black text-purple-950 mb-1.5 block">Remarks / Notes</label>
                                        <input
                                            value={form.description}
                                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                                            className="w-full px-4 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500 transition"
                                            placeholder="Optional unit description"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="px-6 py-4 border-t border-indigo-100 bg-[#f8faff] flex gap-2.5 justify-end">
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs font-black text-slate-700 hover:bg-slate-100 transition"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving}
                                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-black text-white shadow-lg hover:scale-[1.02] transition disabled:opacity-60"
                                style={{
                                    background: editItem
                                        ? 'linear-gradient(95deg, #4f46e5 0%, #7c3aed 60%, #06b6d4 100%)'
                                        : 'linear-gradient(95deg, #059669 0%, #0d9488 55%, #2563eb 100%)',
                                }}
                            >
                                <FiSave size={14} />
                                <span>{saving ? 'Saving…' : editItem ? 'Update Unit' : 'Add Unit'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {quickAssignUnit && (
                <QuickAssignPanel
                    unit={quickAssignUnit}
                    allConfigs={tillConfigs}
                    onClose={() => setQuickAssignUnit(null)}
                    onSaved={() => loadTillConfigs()}
                />
            )}
        </div>
    );
}
