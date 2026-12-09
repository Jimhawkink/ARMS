'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    LuBuilding2,
    LuChevronRight,
    LuCreditCard,
    LuHouse,
    LuMapPin,
    LuSearch,
    LuSmartphone,
    LuSparkles,
    LuTrendingDown,
    LuTriangleAlert,
    LuUserCheck,
    LuUsers,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';
import type { GlobalSearchResultItem } from '@/app/api/global-search/route';

export interface PaletteModuleItem {
    href: string;
    label: string;
    keywords: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface GlobalOmniboxModalProps {
    open: boolean;
    onClose: () => void;
    modules: PaletteModuleItem[];
    selectedLocation: number | null;
    isItemVisible: (perm: string | null) => boolean;
}

type CategoryTab = 'all' | 'modules' | 'tenants' | 'payments' | 'units' | 'ops';

const TONE_PILL: Record<GlobalSearchResultItem['tone'], string> = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
};

const CATEGORY_ICON: Record<GlobalSearchResultItem['category'], React.ComponentType<{ size?: number; className?: string }>> = {
    tenant: LuUsers,
    payment: LuWallet,
    kcb_stk: LuSmartphone,
    unit: LuHouse,
    location: LuBuilding2,
    penalty: LuZap,
    expense: LuTrendingDown,
    caretaker: LuUserCheck,
};

const CATEGORY_LABEL: Record<GlobalSearchResultItem['category'], string> = {
    tenant: 'Tenant',
    payment: 'Payment',
    kcb_stk: 'KCB STK',
    unit: 'Unit / Room',
    location: 'Estate',
    penalty: 'Penalty',
    expense: 'Expense',
    caretaker: 'Staff',
};

/**
 * Global Command Palette + Full-System Database Omnibox (Ctrl+K).
 * Searches modules, tenants, phones, M-Pesa/KCB receipts, STK Checkouts, units, estates, penalties, expenses, and staff.
 */
export function GlobalOmniboxModal({
    open,
    onClose,
    modules,
    selectedLocation,
    isItemVisible,
}: GlobalOmniboxModalProps) {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<CategoryTab>('all');
    const [remoteResults, setRemoteResults] = useState<GlobalSearchResultItem[]>([]);
    const [loadingRemote, setLoadingRemote] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);

    // Reset state when modal closes
    useEffect(() => {
        if (!open) {
            setQuery('');
            setRemoteResults([]);
            setTab('all');
            setActiveIndex(0);
        }
    }, [open]);

    // Debounced live API search across all database tables
    useEffect(() => {
        if (!open) return;
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            setRemoteResults([]);
            setLoadingRemote(false);
            return;
        }

        let cancelled = false;
        setLoadingRemote(true);

        const timer = setTimeout(async () => {
            try {
                const params = new URLSearchParams({ q: trimmed });
                if (selectedLocation) params.set('locationId', String(selectedLocation));
                const res = await fetch(`/api/global-search?${params.toString()}`);
                const data = await res.json();
                if (!cancelled && Array.isArray(data.results)) {
                    setRemoteResults(data.results);
                }
            } catch {
                if (!cancelled) setRemoteResults([]);
            } finally {
                if (!cancelled) setLoadingRemote(false);
            }
        }, 170);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, selectedLocation, open]);

    const matchedModules = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return modules.slice(0, 8);
        return modules.filter(
            (m) =>
                m.label.toLowerCase().includes(q) ||
                m.keywords.toLowerCase().includes(q) ||
                m.href.toLowerCase().includes(q)
        );
    }, [modules, query]);

    const visibleRemote = useMemo(
        () => remoteResults.filter((r) => isItemVisible(r.requiredPerm)),
        [remoteResults, isItemVisible]
    );

    const flatList = useMemo(() => {
        type CombinedEntry =
            | { kind: 'module'; key: string; label: string; subtitle: string; href: string; icon: any }
            | { kind: 'record'; key: string; item: GlobalSearchResultItem };

        const items: CombinedEntry[] = [];

        if (tab === 'all' || tab === 'modules') {
            matchedModules.forEach((m) => {
                items.push({
                    kind: 'module',
                    key: `mod-${m.href}`,
                    label: m.label,
                    subtitle: m.href.replace('/dashboard', '') || '/dashboard',
                    href: m.href,
                    icon: m.icon,
                });
            });
        }

        if (tab !== 'modules') {
            visibleRemote.forEach((r) => {
                const matchesTab =
                    tab === 'all' ||
                    (tab === 'tenants' && r.category === 'tenant') ||
                    (tab === 'payments' && (r.category === 'payment' || r.category === 'kcb_stk')) ||
                    (tab === 'units' && (r.category === 'unit' || r.category === 'location')) ||
                    (tab === 'ops' &&
                        (r.category === 'penalty' || r.category === 'expense' || r.category === 'caretaker'));

                if (matchesTab) {
                    items.push({ kind: 'record', key: r.id, item: r });
                }
            });
        }

        return items;
    }, [matchedModules, visibleRemote, tab]);

    useEffect(() => {
        setActiveIndex(0);
    }, [query, tab, flatList.length]);

    const navigateTo = (href: string) => {
        onClose();
        if (typeof window !== 'undefined') {
            try {
                const url = new URL(href, window.location.origin);
                const searchTerm = url.searchParams.get('search');
                if (searchTerm !== null) {
                    window.dispatchEvent(
                        new CustomEvent('arms-global-search', {
                            detail: { pathname: url.pathname, search: searchTerm },
                        })
                    );
                }
            } catch {
                // Ignore malformed relative URLs
            }
        }
        router.push(href);
    };

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-[200] bg-[#041130]/65 backdrop-blur-md flex items-start justify-center pt-12 sm:pt-16 p-3 sm:p-4 animate-fadeIn"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-[26px] border border-white shadow-[0_28px_70px_rgba(4,17,48,0.42)] w-full max-w-2xl overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header Gradient Search Box */}
                <div
                    className="px-4 sm:px-5 py-4 text-white"
                    style={{ background: 'linear-gradient(125deg, #071b45 0%, #1d4ed8 58%, #059669 100%)' }}
                >
                    <div className="flex items-center gap-2.5 bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-3.5 py-2.5">
                        <LuSearch className="text-emerald-300 shrink-0" size={17} />
                        <input
                            autoFocus
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    setActiveIndex((prev) => Math.min(prev + 1, Math.max(0, flatList.length - 1)));
                                } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    setActiveIndex((prev) => Math.max(prev - 1, 0));
                                } else if (e.key === 'Enter' && flatList[activeIndex]) {
                                    e.preventDefault();
                                    const entry = flatList[activeIndex];
                                    navigateTo(entry.kind === 'module' ? entry.href : entry.item.href);
                                } else if (e.key === 'Escape') {
                                    onClose();
                                }
                            }}
                            placeholder="Search EVERYTHING: tenant, phone, M-Pesa/KCB receipt, CheckoutID, unit, estate, penalty…"
                            className="flex-1 bg-transparent text-sm font-bold text-white placeholder-blue-100/75 focus:outline-none"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                                title="Clear search"
                            >
                                <LuX size={12} />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="text-[10px] font-black text-white/90 bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full border border-white/20"
                        >
                            ESC
                        </button>
                    </div>

                    {/* Category Filter Pills */}
                    <div className="flex items-center gap-1.5 mt-3 overflow-x-auto pb-0.5">
                        {(
                            [
                                { k: 'all', l: `All (${matchedModules.length + visibleRemote.length})` },
                                { k: 'modules', l: `Modules (${matchedModules.length})` },
                                { k: 'tenants', l: `Tenants (${visibleRemote.filter((r) => r.category === 'tenant').length})` },
                                {
                                    k: 'payments',
                                    l: `Payments & KCB (${visibleRemote.filter((r) => r.category === 'payment' || r.category === 'kcb_stk').length})`,
                                },
                                {
                                    k: 'units',
                                    l: `Units & Estates (${visibleRemote.filter((r) => r.category === 'unit' || r.category === 'location').length})`,
                                },
                                {
                                    k: 'ops',
                                    l: `Penalties & Ops (${visibleRemote.filter((r) => r.category === 'penalty' || r.category === 'expense' || r.category === 'caretaker').length})`,
                                },
                            ] as const
                        ).map((c) => (
                            <button
                                key={c.k}
                                type="button"
                                onClick={() => setTab(c.k)}
                                className={`px-3 py-1 rounded-full text-[10.5px] font-black whitespace-nowrap transition ${
                                    tab === c.k
                                        ? 'bg-white text-[#071b45] shadow-sm'
                                        : 'bg-white/10 text-white/85 hover:bg-white/20'
                                }`}
                            >
                                {c.l}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Search Results List */}
                <div className="max-h-[400px] overflow-y-auto p-2.5 space-y-1 bg-[#f8fbff]">
                    {loadingRemote && (
                        <div className="px-3 py-2 text-xs font-bold text-blue-600 flex items-center gap-2">
                            <LuSparkles size={13} className="animate-spin" />
                            <span>Scanning tenants, KCB receipts, STK telemetry, rooms, penalties, expenses…</span>
                        </div>
                    )}

                    {flatList.map((entry, idx) => {
                        const isFocused = idx === activeIndex;
                        if (entry.kind === 'module') {
                            const Icon = entry.icon;
                            return (
                                <button
                                    key={entry.key}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(idx)}
                                    onClick={() => navigateTo(entry.href)}
                                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition ${
                                        isFocused
                                            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md'
                                            : 'bg-white hover:bg-blue-50 text-slate-800 border border-slate-200/70'
                                    }`}
                                >
                                    <div
                                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                            isFocused ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-600'
                                        }`}
                                    >
                                        <Icon size={15} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-black truncate">{entry.label}</p>
                                        <p
                                            className={`text-[10px] font-mono truncate ${
                                                isFocused ? 'text-blue-100' : 'text-slate-400'
                                            }`}
                                        >
                                            Module · {entry.subtitle}
                                        </p>
                                    </div>
                                    <LuChevronRight size={14} className="shrink-0 opacity-75" />
                                </button>
                            );
                        }

                        const item = entry.item;
                        const CatIcon = CATEGORY_ICON[item.category] || LuCreditCard;
                        return (
                            <button
                                key={entry.key}
                                type="button"
                                onMouseEnter={() => setActiveIndex(idx)}
                                onClick={() => navigateTo(item.href)}
                                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition ${
                                    isFocused
                                        ? 'bg-gradient-to-r from-[#071b45] via-blue-700 to-emerald-600 text-white shadow-md'
                                        : 'bg-white hover:bg-emerald-50/50 text-slate-800 border border-slate-200/70'
                                }`}
                            >
                                <div
                                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                        isFocused ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                                    }`}
                                >
                                    <CatIcon size={15} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                                isFocused
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {CATEGORY_LABEL[item.category]}
                                        </span>
                                        <p className="text-xs font-black truncate">{item.title}</p>
                                    </div>
                                    <p
                                        className={`text-[10.5px] truncate mt-0.5 ${
                                            isFocused ? 'text-blue-100' : 'text-slate-500'
                                        }`}
                                    >
                                        {item.subtitle}
                                    </p>
                                </div>
                                <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${
                                        isFocused
                                            ? 'bg-white/20 text-white border-white/30'
                                            : TONE_PILL[item.tone]
                                    }`}
                                >
                                    {item.badge}
                                </span>
                            </button>
                        );
                    })}

                    {!loadingRemote && flatList.length === 0 && (
                        <div className="py-10 text-center text-slate-400">
                            <LuMapPin size={22} className="mx-auto mb-2 text-slate-300" />
                            <p className="text-xs font-black text-slate-600">
                                No matching records or modules for &ldquo;{query}&rdquo;
                            </p>
                            <p className="text-[11px] text-slate-400 mt-1">
                                Try searching by tenant name, phone, M-Pesa receipt, CheckoutID, room number, or estate
                            </p>
                        </div>
                    )}
                </div>

                {/* Footer Shortcut Hints */}
                <div className="px-4 py-2.5 bg-white border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-semibold flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                        <span>
                            <b className="text-slate-600">↑↓</b> Navigate
                        </span>
                        <span>
                            <b className="text-slate-600">Enter</b> Jump to Record
                        </span>
                        <span>
                            <b className="text-slate-600">Esc</b> Close
                        </span>
                    </div>
                    <span className="text-emerald-600 font-black">
                        {query.trim().length < 2
                            ? 'Type 2+ chars to live-search entire database'
                            : `${visibleRemote.length} live database hits`}
                    </span>
                </div>
            </div>
        </div>
    );
}
