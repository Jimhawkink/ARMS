'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuCheck, LuChevronDown, LuSearch, LuX } from 'react-icons/lu';

export interface AuroraSelectOption {
    value: string | number;
    label: string;
    subtitle?: string;
    badge?: string;
    badgeTone?: 'emerald' | 'blue' | 'purple' | 'amber' | 'rose' | 'slate';
}

interface AuroraSelectProps {
    value: string | number;
    onChange: (value: string) => void;
    options: AuroraSelectOption[];
    placeholder?: string;
    searchPlaceholder?: string;
    icon?: React.ReactNode;
    iconBgClass?: string;
    accentColor?: 'indigo' | 'emerald' | 'purple' | 'blue';
    searchable?: boolean;
    disabled?: boolean;
    className?: string;
    emptyText?: string;
}

const BADGE_TONES: Record<NonNullable<AuroraSelectOption['badgeTone']>, string> = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

const ACTIVE_GRADIENTS: Record<NonNullable<AuroraSelectProps['accentColor']>, string> = {
    indigo: 'bg-gradient-to-r from-[#071b45] via-indigo-700 to-purple-600 text-white shadow-sm',
    emerald: 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 text-white shadow-sm',
    purple: 'bg-gradient-to-r from-purple-700 via-violet-600 to-indigo-600 text-white shadow-sm',
    blue: 'bg-gradient-to-r from-blue-700 via-indigo-600 to-cyan-600 text-white shadow-sm',
};

/**
 * Custom glassmorphic searchable dropdown rendered via React Portal to avoid viewport/modal clipping
 * and eliminate OS native <select> popup overlays.
 */
export function AuroraSelect({
    value,
    onChange,
    options,
    placeholder = 'Select option…',
    searchPlaceholder = 'Filter options…',
    icon,
    iconBgClass = 'bg-emerald-100 text-emerald-700',
    accentColor = 'indigo',
    searchable,
    disabled = false,
    className = '',
    emptyText = 'No matching options found',
}: AuroraSelectProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
        top: 0,
        left: 0,
        width: 260,
        openUp: false,
    });

    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const selected = useMemo(
        () => options.find((opt) => String(opt.value) === String(value)),
        [options, value]
    );

    const showSearch = searchable ?? options.length > 6;

    const filteredOptions = useMemo(() => {
        if (!query.trim()) return options;
        const q = query.toLowerCase().trim();
        return options.filter(
            (opt) =>
                opt.label.toLowerCase().includes(q) ||
                opt.subtitle?.toLowerCase().includes(q) ||
                opt.badge?.toLowerCase().includes(q)
        );
    }, [options, query]);

    const updatePosition = () => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const menuHeightGuess = 320;
        const spaceBelow = window.innerHeight - rect.bottom;
        const openUp = spaceBelow < menuHeightGuess && rect.top > spaceBelow;
        const minMenuWidth = Math.max(rect.width, 250);
        const maxLeft = Math.max(12, window.innerWidth - minMenuWidth - 12);
        setCoords({
            top: openUp ? rect.top - 8 : rect.bottom + 8,
            left: Math.min(rect.left, maxLeft),
            width: minMenuWidth,
            openUp,
        });
    };

    useEffect(() => {
        if (!open) return;
        updatePosition();
        const timer = window.setTimeout(() => {
            if (showSearch) searchInputRef.current?.focus();
        }, 30);

        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                triggerRef.current &&
                !triggerRef.current.contains(target) &&
                menuRef.current &&
                !menuRef.current.contains(target)
            ) {
                setOpen(false);
            }
        };
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        const handleReposition = () => updatePosition();

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleEsc);
        window.addEventListener('scroll', handleReposition, true);
        window.addEventListener('resize', handleReposition);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleEsc);
            window.removeEventListener('scroll', handleReposition, true);
            window.removeEventListener('resize', handleReposition);
        };
    }, [open, showSearch]);

    const handleToggle = () => {
        if (disabled) return;
        if (!open) {
            setQuery('');
            updatePosition();
        }
        setOpen((prev) => !prev);
    };

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                disabled={disabled}
                onClick={handleToggle}
                className={`group flex items-center justify-between gap-2.5 w-full rounded-2xl border px-3 py-2 text-left transition-all shadow-xs ${
                    open
                        ? 'bg-white border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'bg-[#f8faff] border-blue-200/85 hover:border-indigo-400 hover:bg-white'
                } ${disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
            >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    {icon && (
                        <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${iconBgClass}`}>
                            {icon}
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className={`text-xs font-extrabold truncate ${selected ? 'text-slate-900' : 'text-slate-400'}`}>
                            {selected ? selected.label : placeholder}
                        </p>
                        {selected?.subtitle && (
                            <p className="text-[10px] text-slate-500 font-semibold truncate">{selected.subtitle}</p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {selected?.badge && (
                        <span
                            className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                BADGE_TONES[selected.badgeTone || 'blue']
                            }`}
                        >
                            {selected.badge}
                        </span>
                    )}
                    <LuChevronDown
                        size={14}
                        className={`text-slate-400 group-hover:text-indigo-600 transition-transform duration-200 ${
                            open ? 'rotate-180 text-indigo-600' : ''
                        }`}
                    />
                </div>
            </button>

            {open &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        ref={menuRef}
                        style={{
                            position: 'fixed',
                            left: coords.left,
                            width: coords.width,
                            ...(coords.openUp
                                ? { bottom: window.innerHeight - coords.top }
                                : { top: coords.top }),
                            zIndex: 10060,
                        }}
                        className="rounded-2xl bg-white/98 backdrop-blur-2xl border border-indigo-200/90 shadow-[0_22px_55px_rgba(7,27,69,0.24)] overflow-hidden animate-fadeIn"
                    >
                        {/* Top Aurora Hairline */}
                        <div
                            className="h-1 w-full"
                            style={{ background: 'linear-gradient(90deg, #06b6d4 0%, #4f46e5 50%, #10b981 100%)' }}
                        />

                        {showSearch && (
                            <div className="p-2.5 border-b border-slate-100 bg-slate-50/80">
                                <div className="relative">
                                    <LuSearch
                                        size={13}
                                        className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-500 pointer-events-none"
                                    />
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        placeholder={searchPlaceholder}
                                        className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                                    />
                                    {query && (
                                        <button
                                            type="button"
                                            onClick={() => setQuery('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                        >
                                            <LuX size={12} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="max-h-64 overflow-y-auto p-1.5 space-y-1">
                            {filteredOptions.length === 0 ? (
                                <div className="py-6 px-3 text-center text-xs font-semibold text-slate-400">
                                    {emptyText}
                                </div>
                            ) : (
                                filteredOptions.map((opt) => {
                                    const isSelected = String(opt.value) === String(value);
                                    return (
                                        <button
                                            key={String(opt.value)}
                                            type="button"
                                            onClick={() => {
                                                onChange(String(opt.value));
                                                setOpen(false);
                                            }}
                                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-all ${
                                                isSelected
                                                    ? ACTIVE_GRADIENTS[accentColor]
                                                    : 'hover:bg-indigo-50/75 text-slate-800'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                                <span
                                                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                                                        isSelected
                                                            ? 'bg-white/25 border-white/40 text-white'
                                                            : 'border-slate-300 bg-white text-transparent'
                                                    }`}
                                                >
                                                    <LuCheck size={10} />
                                                </span>
                                                <div className="min-w-0">
                                                    <p
                                                        className={`text-xs font-extrabold truncate ${
                                                            isSelected ? 'text-white' : 'text-slate-900'
                                                        }`}
                                                    >
                                                        {opt.label}
                                                    </p>
                                                    {opt.subtitle && (
                                                        <p
                                                            className={`text-[10px] truncate ${
                                                                isSelected ? 'text-white/80' : 'text-slate-500'
                                                            }`}
                                                        >
                                                            {opt.subtitle}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            {opt.badge && (
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${
                                                        isSelected
                                                            ? 'bg-white/20 text-white border-white/30'
                                                            : BADGE_TONES[opt.badgeTone || 'blue']
                                                    }`}
                                                >
                                                    {opt.badge}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
