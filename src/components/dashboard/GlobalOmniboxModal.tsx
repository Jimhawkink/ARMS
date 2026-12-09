'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    LuArrowRight,
    LuBuilding2,
    LuCreditCard,
    LuHouse,
    LuMapPin,
    LuSearch,
    LuSmartphone,
    LuSparkles,
    LuTrendingDown,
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
    purple: 'bg-violet-50 text-violet-700 border-violet-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200',
};

const CATEGORY_META: Record<
    GlobalSearchResultItem['category'],
    {
        label: string;
        icon: React.ComponentType<{ size?: number; className?: string }>;
        orbBg: string;
        orbShadow: string;
        tagCls: string;
    }
> = {
    tenant: {
        label: 'Tenant',
        icon: LuUsers,
        orbBg: 'radial-gradient(circle at 30% 28%, #93c5fd 0%, #3b82f6 50%, #1d4ed8 100%)',
        orbShadow: '0 6px 14px -3px rgba(37,99,235,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    payment: {
        label: 'Payment',
        icon: LuWallet,
        orbBg: 'radial-gradient(circle at 30% 28%, #86efac 0%, #10b981 50%, #047857 100%)',
        orbShadow: '0 6px 14px -3px rgba(5,150,105,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    kcb_stk: {
        label: 'KCB STK',
        icon: LuSmartphone,
        orbBg: 'radial-gradient(circle at 30% 28%, #67e8f9 0%, #06b6d4 50%, #0e7490 100%)',
        orbShadow: '0 6px 14px -3px rgba(6,182,212,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    },
    unit: {
        label: 'Unit / Room',
        icon: LuHouse,
        orbBg: 'radial-gradient(circle at 30% 28%, #a5b4fc 0%, #6366f1 50%, #4338ca 100%)',
        orbShadow: '0 6px 14px -3px rgba(79,70,229,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
    location: {
        label: 'Estate',
        icon: LuBuilding2,
        orbBg: 'radial-gradient(circle at 30% 28%, #e9d5ff 0%, #a855f7 50%, #7e22ce 100%)',
        orbShadow: '0 6px 14px -3px rgba(147,51,234,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-purple-50 text-purple-700 border-purple-200',
    },
    penalty: {
        label: 'Penalty',
        icon: LuZap,
        orbBg: 'radial-gradient(circle at 30% 28%, #fda4af 0%, #f43f5e 50%, #be123c 100%)',
        orbShadow: '0 6px 14px -3px rgba(225,29,72,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    expense: {
        label: 'Expense',
        icon: LuTrendingDown,
        orbBg: 'radial-gradient(circle at 30% 28%, #fde68a 0%, #f59e0b 50%, #b45309 100%)',
        orbShadow: '0 6px 14px -3px rgba(217,119,6,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    caretaker: {
        label: 'Staff',
        icon: LuUserCheck,
        orbBg: 'radial-gradient(circle at 30% 28%, #99f6e4 0%, #14b8a6 50%, #0f766e 100%)',
        orbShadow: '0 6px 14px -3px rgba(20,184,166,0.45), inset 0 1.5px 2px rgba(255,255,255,0.65)',
        tagCls: 'bg-teal-50 text-teal-700 border-teal-200',
    },
};

const QUICK_PROBES = ['Room', 'KCB', 'M-Pesa', 'Penalty', 'Vacant', 'Rent'];

/** Highlights matching search tokens clearly inside result text without regex injection. */
function HighlightText({ text, query, active }: { text: string; query: string; active: boolean }) {
    const q = query.trim();
    if (!q || q.length < 2 || !text) return <>{text}</>;
    const lowerText = text.toLowerCase();
    const lowerQ = q.toLowerCase();
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let matchIdx = lowerText.indexOf(lowerQ, cursor);
    let key = 0;

    while (matchIdx !== -1) {
        if (matchIdx > cursor) {
            parts.push(text.slice(cursor, matchIdx));
        }
        parts.push(
            <mark
                key={key++}
                className={`rounded px-0.5 font-black ${
                    active ? 'bg-white/30 text-white' : 'bg-amber-200/90 text-slate-950'
                }`}
            >
                {text.slice(matchIdx, matchIdx + q.length)}
            </mark>
        );
        cursor = matchIdx + q.length;
        matchIdx = lowerText.indexOf(lowerQ, cursor);
    }

    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts.length > 0 ? <>{parts}</> : <>{text}</>;
}

/**
 * Bright Pearl-Aurora Spotlight Command Center & Everything Database Omnibox (Ctrl+K).
 * Zero dull/dark backgrounds — luminous crystal pearl glass, vivid 3D orbs, and live database jump-links.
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
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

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
        }, 160);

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

    useEffect(() => {
        const el = itemRefs.current[activeIndex];
        if (el) {
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [activeIndex]);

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

    const categoryTabs: { k: CategoryTab; l: string; count: number }[] = [
        { k: 'all', l: 'All', count: matchedModules.length + visibleRemote.length },
        { k: 'modules', l: 'Modules', count: matchedModules.length },
        { k: 'tenants', l: 'Tenants', count: visibleRemote.filter((r) => r.category === 'tenant').length },
        {
            k: 'payments',
            l: 'Payments & KCB',
            count: visibleRemote.filter((r) => r.category === 'payment' || r.category === 'kcb_stk').length,
        },
        {
            k: 'units',
            l: 'Units & Estates',
            count: visibleRemote.filter((r) => r.category === 'unit' || r.category === 'location').length,
        },
        {
            k: 'ops',
            l: 'Penalties & Ops',
            count: visibleRemote.filter(
                (r) => r.category === 'penalty' || r.category === 'expense' || r.category === 'caretaker'
            ).length,
        },
    ];

    return (
        <div
            className="fixed inset-0 z-[200] bg-sky-950/20 backdrop-blur-md flex items-start justify-center pt-10 sm:pt-14 p-3 sm:p-4 animate-fadeIn"
            onClick={onClose}
        >
            <div
                className="relative bg-white rounded-[28px] border border-white shadow-[0_28px_80px_rgba(37,99,235,0.28),0_6px_24px_rgba(16,185,129,0.14)] w-full max-w-2xl overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top 4px Electric Rainbow Aurora Crown */}
                <div
                    className="h-1.5 w-full shrink-0"
                    style={{
                        background:
                            'linear-gradient(90deg, #06b6d4 0%, #3b82f6 30%, #6366f1 55%, #10b981 80%, #f59e0b 100%)',
                    }}
                />

                {/* Bright Luminous Aurora Header */}
                <div
                    className="px-4 sm:px-5 pt-3.5 pb-4 border-b border-blue-100/80"
                    style={{
                        background:
                            'linear-gradient(135deg, #f0f9ff 0%, #ecfeff 45%, #ecfdf5 85%, #faf5ff 100%)',
                    }}
                >
                    {/* Top Spotlight Badge Strip */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                            <span
                                className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                                style={{
                                    background: 'radial-gradient(circle at 30% 30%, #67e8f9 0%, #2563eb 55%, #4f46e5 100%)',
                                    boxShadow: '0 4px 10px rgba(37,99,235,0.35), inset 0 1px 2px rgba(255,255,255,0.6)',
                                }}
                            >
                                <LuSparkles size={12} />
                            </span>
                            <span className="text-[11px] font-black uppercase tracking-wider bg-gradient-to-r from-blue-700 via-cyan-600 to-emerald-600 bg-clip-text text-transparent">
                                ARMS Super Omnisearch
                            </span>
                            {selectedLocation && (
                                <span className="px-2 py-0.5 rounded-full bg-blue-100/80 text-blue-700 border border-blue-200 text-[9.5px] font-black">
                                    Estate Filter Active
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            {query.trim().length >= 2 && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black shadow-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    {visibleRemote.length} DB Hits
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-2.5 py-1 rounded-xl bg-white text-slate-600 hover:text-slate-900 hover:bg-blue-50 border border-slate-200/90 text-[10px] font-black shadow-sm transition"
                            >
                                ESC
                            </button>
                        </div>
                    </div>

                    {/* Floating Crystal Snow-White Search Input */}
                    <div className="flex items-center gap-3 bg-white rounded-2xl px-3.5 py-2.5 border-2 border-blue-300/80 focus-within:border-cyan-500 shadow-[0_8px_24px_rgba(37,99,235,0.10)] transition-colors">
                        <div
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                            style={{
                                background: 'radial-gradient(circle at 30% 30%, #7dd3fc 0%, #0ea5e9 55%, #2563eb 100%)',
                                boxShadow: '0 4px 12px rgba(14,165,233,0.35), inset 0 1px 2px rgba(255,255,255,0.7)',
                            }}
                        >
                            <LuSearch size={15} />
                        </div>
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
                            placeholder="Search tenants, receipts, KCB CheckoutIDs, units, estates, penalties…"
                            className="flex-1 bg-transparent text-sm sm:text-[15px] font-extrabold text-slate-900 placeholder-slate-400 focus:outline-none"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 flex items-center justify-center transition shrink-0"
                                title="Clear search"
                            >
                                <LuX size={13} />
                            </button>
                        )}
                    </div>

                    {/* Zero-Scrollbar Wrapped Bright Filter Tabs */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                        {categoryTabs.map((c) => {
                            const active = tab === c.k;
                            return (
                                <button
                                    key={c.k}
                                    type="button"
                                    onClick={() => setTab(c.k)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10.5px] font-black transition-all ${
                                        active
                                            ? 'text-white shadow-[0_6px_14px_-3px_rgba(14,165,233,0.45)]'
                                            : 'bg-white text-slate-700 border border-blue-200/80 hover:border-blue-400 hover:bg-blue-50/70'
                                    }`}
                                    style={
                                        active
                                            ? {
                                                  background:
                                                      'linear-gradient(135deg, #2563eb 0%, #06b6d4 52%, #10b981 100%)',
                                              }
                                            : undefined
                                    }
                                >
                                    <span>{c.l}</span>
                                    <span
                                        className={`px-1.5 py-[1px] rounded-full text-[9.5px] font-black ${
                                            active
                                                ? 'bg-white/25 text-white'
                                                : c.count > 0
                                                  ? 'bg-blue-50 text-blue-700'
                                                  : 'bg-slate-100 text-slate-400'
                                        }`}
                                    >
                                        {c.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Quick Probe Chips when Input Is Empty */}
                    {!query.trim() && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                            <span className="text-[10px] font-bold text-slate-500 mr-0.5">Quick jump:</span>
                            {QUICK_PROBES.map((probe) => (
                                <button
                                    key={probe}
                                    type="button"
                                    onClick={() => setQuery(probe)}
                                    className="px-2.5 py-0.5 rounded-full bg-white/90 hover:bg-cyan-50 border border-cyan-200/80 text-[10px] font-extrabold text-cyan-800 transition shadow-sm"
                                >
                                    {probe}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Luminous Crystal Results Area */}
                <div className="max-h-[395px] overflow-y-auto p-3 space-y-1.5 bg-gradient-to-b from-[#f8fbff] via-white to-[#f0fdf9] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-sky-200">
                    {loadingRemote && (
                        <div className="px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-blue-50 via-cyan-50 to-emerald-50 border border-blue-200/80 text-xs font-black text-blue-700 flex items-center gap-2 shadow-sm">
                            <LuSparkles size={14} className="animate-spin text-cyan-600" />
                            <span>Scanning tenants, receipts, KCB STK pushes, rooms, penalties, expenses…</span>
                        </div>
                    )}

                    {flatList.map((entry, idx) => {
                        const isFocused = idx === activeIndex;

                        if (entry.kind === 'module') {
                            const Icon = entry.icon;
                            return (
                                <button
                                    key={entry.key}
                                    ref={(el) => {
                                        itemRefs.current[idx] = el;
                                    }}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(idx)}
                                    onClick={() => navigateTo(entry.href)}
                                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-all ${
                                        isFocused
                                            ? 'text-white shadow-[0_10px_24px_-6px_rgba(37,99,235,0.45)] scale-[1.005]'
                                            : 'bg-white hover:bg-sky-50/70 text-slate-800 border border-slate-200/80 shadow-[0_2px_8px_rgba(15,40,90,0.03)]'
                                    }`}
                                    style={
                                        isFocused
                                            ? {
                                                  background:
                                                      'linear-gradient(125deg, #2563eb 0%, #0ea5e9 55%, #10b981 100%)',
                                              }
                                            : undefined
                                    }
                                >
                                    <div
                                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                                        style={
                                            isFocused
                                                ? {
                                                      background: 'rgba(255,255,255,0.22)',
                                                      border: '1px solid rgba(255,255,255,0.35)',
                                                  }
                                                : {
                                                      background:
                                                          'radial-gradient(circle at 30% 28%, #93c5fd 0%, #3b82f6 52%, #1d4ed8 100%)',
                                                      boxShadow:
                                                          '0 5px 12px -3px rgba(37,99,235,0.42), inset 0 1px 2px rgba(255,255,255,0.65)',
                                                  }
                                        }
                                    >
                                        <Icon size={16} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <span
                                                className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase border ${
                                                    isFocused
                                                        ? 'bg-white/20 text-white border-white/30'
                                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                                }`}
                                            >
                                                Module
                                            </span>
                                            <p className="text-xs sm:text-[13px] font-black truncate">
                                                <HighlightText text={entry.label} query={query} active={isFocused} />
                                            </p>
                                        </div>
                                        <p
                                            className={`text-[10.5px] font-mono truncate mt-0.5 ${
                                                isFocused ? 'text-white/90' : 'text-slate-400'
                                            }`}
                                        >
                                            {entry.subtitle}
                                        </p>
                                    </div>
                                    <span
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${
                                            isFocused
                                                ? 'bg-white text-blue-700 shadow-sm'
                                                : 'bg-slate-100 text-slate-600'
                                        }`}
                                    >
                                        Open <LuArrowRight size={11} />
                                    </span>
                                </button>
                            );
                        }

                        const item = entry.item;
                        const meta = CATEGORY_META[item.category] || {
                            label: 'Record',
                            icon: LuCreditCard,
                            orbBg: 'radial-gradient(circle at 30% 28%, #93c5fd 0%, #3b82f6 50%, #1d4ed8 100%)',
                            orbShadow: '0 6px 14px -3px rgba(37,99,235,0.4)',
                            tagCls: 'bg-blue-50 text-blue-700 border-blue-200',
                        };
                        const CatIcon = meta.icon;

                        return (
                            <button
                                key={entry.key}
                                ref={(el) => {
                                    itemRefs.current[idx] = el;
                                }}
                                type="button"
                                onMouseEnter={() => setActiveIndex(idx)}
                                onClick={() => navigateTo(item.href)}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-all ${
                                    isFocused
                                        ? 'text-white shadow-[0_12px_28px_-6px_rgba(14,165,233,0.48)] scale-[1.005]'
                                        : 'bg-white hover:bg-emerald-50/50 text-slate-800 border border-slate-200/80 shadow-[0_2px_8px_rgba(15,40,90,0.03)]'
                                }`}
                                style={
                                    isFocused
                                        ? {
                                              background:
                                                  'linear-gradient(125deg, #2563eb 0%, #0ea5e9 52%, #10b981 100%)',
                                          }
                                        : undefined
                                }
                            >
                                <div
                                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                                    style={
                                        isFocused
                                            ? {
                                                  background: 'rgba(255,255,255,0.22)',
                                                  border: '1px solid rgba(255,255,255,0.35)',
                                              }
                                            : {
                                                  background: meta.orbBg,
                                                  boxShadow: meta.orbShadow,
                                              }
                                    }
                                >
                                    <CatIcon size={16} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span
                                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase border ${
                                                isFocused ? 'bg-white/20 text-white border-white/30' : meta.tagCls
                                            }`}
                                        >
                                            {meta.label}
                                        </span>
                                        <p className="text-xs sm:text-[13px] font-black truncate">
                                            <HighlightText text={item.title} query={query} active={isFocused} />
                                        </p>
                                    </div>
                                    <p
                                        className={`text-[10.5px] font-medium truncate mt-0.5 ${
                                            isFocused ? 'text-white/95' : 'text-slate-500'
                                        }`}
                                    >
                                        <HighlightText text={item.subtitle} query={query} active={isFocused} />
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <span
                                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                            isFocused
                                                ? 'bg-white text-blue-700 border-white shadow-sm'
                                                : TONE_PILL[item.tone]
                                        }`}
                                    >
                                        {item.badge}
                                    </span>
                                    <LuArrowRight
                                        size={13}
                                        className={`transition-transform ${
                                            isFocused ? 'text-white translate-x-0.5' : 'text-slate-300'
                                        }`}
                                    />
                                </div>
                            </button>
                        );
                    })}

                    {!loadingRemote && flatList.length === 0 && (
                        <div className="py-10 text-center bg-white rounded-2xl border border-blue-100">
                            <div
                                className="w-11 h-11 rounded-2xl mx-auto mb-2.5 flex items-center justify-center text-white"
                                style={{
                                    background: 'radial-gradient(circle at 30% 30%, #93c5fd 0%, #3b82f6 55%, #0ea5e9 100%)',
                                    boxShadow: '0 6px 16px rgba(37,99,235,0.28)',
                                }}
                            >
                                <LuMapPin size={19} />
                            </div>
                            <p className="text-xs font-black text-slate-700">
                                No matching records or modules for &ldquo;{query}&rdquo;
                            </p>
                            <p className="text-[11px] text-slate-400 mt-1 px-4">
                                Try searching by tenant name, phone number, M-Pesa receipt, CheckoutID, room, or estate
                            </p>
                        </div>
                    )}
                </div>

                {/* Bright Pearl Shortcut Footer */}
                <div className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-[#f0f9ff] via-white to-[#ecfdf5] border-t border-blue-100/80 flex items-center justify-between text-[10px] text-slate-500 font-semibold flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-black shadow-sm">
                                ↑↓
                            </kbd>{' '}
                            Navigate
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-black shadow-sm">
                                Enter
                            </kbd>{' '}
                            Jump to Record
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-black shadow-sm">
                                Esc
                            </kbd>{' '}
                            Close
                        </span>
                    </div>
                    <span className="font-black bg-gradient-to-r from-blue-600 to-emerald-600 bg-clip-text text-transparent">
                        {query.trim().length < 2
                            ? 'Type 2+ chars to search entire database'
                            : `${visibleRemote.length} live database hits`}
                    </span>
                </div>
            </div>
        </div>
    );
}
