'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FiSearch, FiX, FiChevronDown, FiAlertTriangle } from 'react-icons/fi';
import { LuCheck, LuSparkles } from 'react-icons/lu';
import { getActivePenaltiesMap } from '@/lib/supabase';

/**
 * Tenant shape expected by this component.
 * Matches the arms_tenants row with joined arms_units and arms_locations.
 */
export interface TenantOption {
    tenant_id: number;
    tenant_name: string;
    phone: string | null;
    balance: number;
    is_on_vacation: boolean;
    monthly_rent: number;
    arms_units?: { unit_name: string } | null;
    arms_locations?: { location_name: string } | null;
    total_penalty?: number;
    penalty_days?: number;
}

interface SearchableTenantSelectorProps {
    tenants: TenantOption[];
    selectedTenantId: number | null;
    onSelect: (tenantId: number | null) => void;
    placeholder?: string;
    disabled?: boolean;
    penaltiesMap?: Record<number, { penalty_days: number; total_penalty: number; total_debt?: number }>;
    selectedBalanceOverride?: number;
}

/**
 * Pure filter function — exported so it can be property-tested independently.
 * Feature: ultra-rent-payment-modal
 * Requirements: 5.3
 */
export function filterTenants(tenants: TenantOption[], query: string, penaltiesMap?: Record<number, any>): TenantOption[] {
    if (!query.trim()) return tenants;
    const q = query.toLowerCase();
    return tenants.filter(t => {
        const matchesNameOrPhone = t.tenant_name.toLowerCase().includes(q) ||
            (t.phone || '').toLowerCase().includes(q) ||
            (t.arms_units?.unit_name || '').toLowerCase().includes(q) ||
            (t.arms_locations?.location_name || '').toLowerCase().includes(q);
        if (matchesNameOrPhone) return true;
        if (q === 'penalty' || q === 'penalties' || q === 'late') {
            const pen = penaltiesMap?.[t.tenant_id];
            return (pen && pen.total_penalty > 0) || (t.total_penalty && t.total_penalty > 0);
        }
        if (q === 'arrears' || q === 'unpaid' || q === 'debt') {
            return (t.balance || 0) > 0;
        }
        return false;
    });
}

/**
 * Build the display label for a tenant option.
 * Feature: ultra-rent-payment-modal
 * Requirements: 5.4
 */
export function buildTenantLabel(t: TenantOption): string {
    const unit = t.arms_units?.unit_name || '—';
    const loc = t.arms_locations?.location_name || '—';
    return `${t.tenant_name} — ${unit} · ${loc}`;
}

const fmt = (n: number) => `KES ${(n || 0).toLocaleString()}`;

/**
 * SearchableTenantSelector
 *
 * A custom combobox that filters ALL active tenants by name or phone number.
 * Shows an arrears badge (red/amber pill) when the tenant has balance > 0.
 * Supports full keyboard navigation: ArrowDown/Up, Enter, Escape.
 *
 * Feature: ultra-rent-payment-modal
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8
 */
export default function SearchableTenantSelector({
    tenants,
    selectedTenantId,
    onSelect,
    placeholder = 'Search tenant by name or phone…',
    disabled = false,
    penaltiesMap,
    selectedBalanceOverride,
}: SearchableTenantSelectorProps) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [highlightIndex, setHighlightIndex] = useState(0);
    const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
        top: 0,
        left: 0,
        width: 360,
        openUp: false,
    });
    const [internalPenalties, setInternalPenalties] = useState<Record<number, { penalty_days: number; total_penalty: number }>>({});

    useEffect(() => {
        getActivePenaltiesMap().then(map => {
            if (map) setInternalPenalties(map);
        });
    }, []);

    const activePenalties = penaltiesMap && Object.keys(penaltiesMap).length > 0 ? penaltiesMap : internalPenalties;

    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const selectedTenant = tenants.find(t => t.tenant_id === selectedTenantId) ?? null;
    const filtered = filterTenants(tenants, query, activePenalties);

    // Reset highlight when filtered list changes
    useEffect(() => { setHighlightIndex(0); }, [query]);

    const updateCoords = useCallback(() => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const menuHeight = 330;
        const spaceBelow = window.innerHeight - rect.bottom;
        const openUp = spaceBelow < menuHeight && rect.top > menuHeight;
        setCoords({
            top: openUp ? rect.top - 6 : rect.bottom + 6,
            left: rect.left,
            width: Math.max(rect.width, 280),
            openUp,
        });
    }, []);

    useEffect(() => {
        if (!open) return;
        updateCoords();
        window.addEventListener('resize', updateCoords);
        window.addEventListener('scroll', updateCoords, true);
        return () => {
            window.removeEventListener('resize', updateCoords);
            window.removeEventListener('scroll', updateCoords, true);
        };
    }, [open, updateCoords]);

    // Close dropdown when clicking outside trigger AND portaled menu
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                containerRef.current &&
                !containerRef.current.contains(target) &&
                (!menuRef.current || !menuRef.current.contains(target))
            ) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // Scroll highlighted item into view
    useEffect(() => {
        if (!listRef.current) return;
        const item = listRef.current.children[highlightIndex] as HTMLElement | undefined;
        item?.scrollIntoView({ block: 'nearest' });
    }, [highlightIndex]);

    const selectTenant = useCallback((tenant: TenantOption) => {
        onSelect(tenant.tenant_id);
        setQuery('');
        setOpen(false);
    }, [onSelect]);

    const clearSelection = useCallback(() => {
        onSelect(null);
        setQuery('');
        setOpen(false);
        setTimeout(() => inputRef.current?.focus(), 0);
    }, [onSelect]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!open) {
            if (e.key === 'ArrowDown' || e.key === 'Enter') { setOpen(true); e.preventDefault(); }
            return;
        }
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                setHighlightIndex(i => Math.min(i + 1, filtered.length - 1));
                break;
            case 'ArrowUp':
                e.preventDefault();
                setHighlightIndex(i => Math.max(i - 1, 0));
                break;
            case 'Enter':
                e.preventDefault();
                if (filtered[highlightIndex]) selectTenant(filtered[highlightIndex]);
                break;
            case 'Escape':
                e.preventDefault();
                setOpen(false);
                break;
        }
    };

    return (
        <div ref={containerRef} className="relative w-full">
            {/* Compact Aurora Input Field */}
            <div
                className={`flex items-center gap-2 w-full px-2.5 py-1.5 rounded-xl border transition-all cursor-text shadow-2xs ${
                    open
                        ? 'bg-white border-indigo-500 ring-2 ring-indigo-100/80'
                        : 'bg-white/95 border-indigo-200/80 hover:border-indigo-400'
                }`}
                onClick={() => {
                    if (!disabled) {
                        setOpen(true);
                        setTimeout(() => inputRef.current?.focus(), 0);
                    }
                }}
            >
                <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-indigo-600 to-emerald-500 text-white flex items-center justify-center shrink-0">
                    <FiSearch size={12} />
                </div>

                {selectedTenant && !open ? (
                    /* Show selected tenant chip when closed */
                    <div className="flex-1 flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                            {selectedTenant.tenant_name}
                        </span>
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-1.5 py-0.5 rounded-md truncate hidden sm:inline-flex">
                            {selectedTenant.arms_units?.unit_name || '—'} · {selectedTenant.arms_locations?.location_name || '—'}
                        </span>
                        {(() => {
                            const chipBalance = selectedBalanceOverride !== undefined ? selectedBalanceOverride : selectedTenant.balance;
                            return chipBalance > 0 ? (
                                <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-black bg-rose-100 text-rose-700 border border-rose-200">
                                    <FiAlertTriangle size={8} /> {fmt(chipBalance)}
                                </span>
                            ) : (
                                <span className="flex-shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-black bg-emerald-100 text-emerald-700 border border-emerald-200">
                                    <LuCheck size={9} /> Clear
                                </span>
                            );
                        })()}
                        {selectedTenant.is_on_vacation && (
                            <span className="flex-shrink-0 text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                                🏖️ Vac
                            </span>
                        )}
                    </div>
                ) : (
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={e => { setQuery(e.target.value); setOpen(true); }}
                        onFocus={() => setOpen(true)}
                        onKeyDown={handleKeyDown}
                        placeholder={selectedTenant ? `${selectedTenant.tenant_name} — type to switch…` : placeholder}
                        disabled={disabled}
                        className="flex-1 bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none min-w-0"
                        autoComplete="off"
                    />
                )}

                <div className="flex items-center gap-1 flex-shrink-0">
                    {selectedTenant && (
                        <button
                            type="button"
                            onClick={e => { e.stopPropagation(); clearSelection(); }}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Clear selection"
                        >
                            <FiX size={12} />
                        </button>
                    )}
                    <div className="w-5 h-5 rounded-md bg-slate-100 flex items-center justify-center">
                        <FiChevronDown
                            size={12}
                            className="text-slate-500 transition-transform"
                            style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
                        />
                    </div>
                </div>
            </div>

            {/* Portaled Aurora Dropdown */}
            {open && typeof document !== 'undefined' && createPortal(
                <div
                    ref={menuRef}
                    className="fixed z-[99999] bg-white/98 backdrop-blur-xl border-2 border-indigo-200 rounded-2xl shadow-[0_20px_50px_rgba(7,27,69,0.22)] overflow-hidden font-sans"
                    style={{
                        top: coords.top,
                        left: coords.left,
                        width: coords.width,
                        transform: coords.openUp ? 'translateY(-100%)' : undefined,
                        maxHeight: 330,
                    }}
                >
                    {/* Top Gradient Header & Quick Filter */}
                    <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#071b45] via-indigo-700 to-emerald-600 text-white flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                            <LuSparkles size={11} className="text-emerald-300" />
                            <span>{filtered.length} Tenant{filtered.length !== 1 ? 's' : ''} Matching</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setQuery('arrears')}
                                className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-white/15 hover:bg-white/25 transition"
                            >
                                Debt Only
                            </button>
                            <button
                                type="button"
                                onClick={() => setQuery('penalty')}
                                className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-rose-500/80 hover:bg-rose-500 transition"
                            >
                                Penalties
                            </button>
                            {query && (
                                <button
                                    type="button"
                                    onClick={() => setQuery('')}
                                    className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-emerald-500 hover:bg-emerald-400 transition"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Sticky Search input inside dropdown when tenant is selected */}
                    {selectedTenant && (
                        <div className="px-3 py-2 bg-indigo-50/50 border-b border-indigo-100">
                            <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-indigo-200 rounded-xl">
                                <FiSearch size={13} className="text-indigo-500" />
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={query}
                                    onChange={e => setQuery(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    placeholder="Search by name, phone, room, estate…"
                                    className="flex-1 bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none"
                                    autoFocus
                                    autoComplete="off"
                                />
                            </div>
                        </div>
                    )}

                    {/* List */}
                    <ul
                        ref={listRef}
                        className="overflow-y-auto divide-y divide-slate-100"
                        style={{ maxHeight: 245 }}
                        role="listbox"
                    >
                        {filtered.length === 0 ? (
                            <li className="px-4 py-8 text-center text-sm text-slate-400">
                                <span className="text-2xl block mb-1">🔍</span>
                                No tenants match &quot;{query}&quot;
                            </li>
                        ) : filtered.map((t, i) => {
                            const isSelected = t.tenant_id === selectedTenantId;
                            const isHighlighted = i === highlightIndex;
                            const pen = activePenalties[t.tenant_id] || (t.total_penalty ? { penalty_days: t.penalty_days || 0, total_penalty: t.total_penalty } : null);
                            const hasPenalty = Boolean(pen && pen.total_penalty > 0);
                            const totalCombined = (t.balance || 0) + (pen?.total_penalty || 0);

                            return (
                                <li
                                    key={t.tenant_id}
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseEnter={() => setHighlightIndex(i)}
                                    onClick={() => selectTenant(t)}
                                    className={`px-3.5 py-2.5 cursor-pointer transition-colors flex items-center gap-3 ${
                                        isSelected
                                            ? 'bg-gradient-to-r from-indigo-50 via-blue-50/70 to-emerald-50/60 border-l-4 border-l-indigo-600'
                                            : isHighlighted
                                            ? 'bg-slate-50 border-l-4 border-l-indigo-300'
                                            : 'bg-white border-l-4 border-l-transparent'
                                    }`}
                                >
                                    {/* Radiant Initial Avatar */}
                                    <div
                                        className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white flex-shrink-0 shadow-xs"
                                        style={{
                                            background: isSelected
                                                ? 'linear-gradient(135deg, #4f46e5 0%, #059669 100%)'
                                                : hasPenalty
                                                ? 'linear-gradient(135deg, #e11d48 0%, #f59e0b 100%)'
                                                : 'linear-gradient(135deg, #2563eb 0%, #06b6d4 100%)',
                                        }}
                                    >
                                        {t.tenant_name.charAt(0).toUpperCase()}
                                    </div>

                                    {/* Info */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                                                {t.tenant_name}
                                            </span>
                                            {t.is_on_vacation && (
                                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 flex-shrink-0">
                                                    🏖️ Vacation
                                                </span>
                                            )}
                                            {hasPenalty && pen ? (
                                                <>
                                                    {t.balance > 0 && (
                                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 flex-shrink-0">
                                                            <FiAlertTriangle size={9} />
                                                            {fmt(t.balance)} rent
                                                        </span>
                                                    )}
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 flex-shrink-0">
                                                        ⚡ {pen.penalty_days}d +{fmt(pen.total_penalty)}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-300 flex-shrink-0">
                                                        Total: {fmt(totalCombined)}
                                                    </span>
                                                </>
                                            ) : t.balance > 0 ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 flex-shrink-0">
                                                    <FiAlertTriangle size={9} />
                                                    {fmt(t.balance)} arrears
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 flex-shrink-0">
                                                    ✓ Up to Date
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                                            <span className="font-bold text-indigo-700">{t.arms_units?.unit_name || '—'}</span> · {t.arms_locations?.location_name || '—'}
                                            {t.phone ? ` · ${t.phone}` : ''}
                                        </p>
                                    </div>

                                    {isSelected && (
                                        <span className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                                            <LuCheck size={12} />
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>,
                document.body
            )}
        </div>
    );
}
