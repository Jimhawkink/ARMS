'use client';

import React from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';

/**
 * Reusable Executive Pearl-Aurora pagination bar enforcing clean numbered pages & 10-per-page navigation.
 */
export function AuroraPagination({
    page,
    totalPages,
    totalItems,
    pageSize = 10,
    onPageChange,
    summaryLeft,
    rightAction,
}: {
    page: number;
    totalPages: number;
    totalItems: number;
    pageSize?: number;
    onPageChange: (nextPage: number) => void;
    summaryLeft?: React.ReactNode;
    rightAction?: React.ReactNode;
}) {
    const safeTotalPages = Math.max(1, totalPages);
    const safePage = Math.min(Math.max(1, page), safeTotalPages);
    const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
    const endItem = Math.min(safePage * pageSize, totalItems);

    const pageNumbers = Array.from({ length: safeTotalPages }, (_, i) => i + 1)
        .filter((p) => p === 1 || p === safeTotalPages || Math.abs(p - safePage) <= 1)
        .reduce<(number | '...')[]>((acc, p, i, arr) => {
            if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push('...');
            acc.push(p);
            return acc;
        }, []);

    return (
        <div className="px-4 sm:px-5 py-3 bg-[#f8faff]/90 border-t border-slate-100 flex items-center justify-between flex-wrap gap-3 text-xs">
            <div className="flex items-center gap-3 flex-wrap text-slate-500">
                <span className="font-semibold">
                    Showing <b className="text-slate-800">{startItem}–{endItem}</b> of{' '}
                    <b className="text-slate-800">{totalItems}</b> ({pageSize}/page)
                </span>
                {summaryLeft}
            </div>

            <div className="flex items-center gap-2 ml-auto flex-wrap">
                {safeTotalPages > 1 && (
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => onPageChange(Math.max(1, safePage - 1))}
                            className="w-7 h-7 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40 flex items-center justify-center transition shadow-sm"
                            aria-label="Previous page"
                        >
                            <LuChevronLeft size={13} />
                        </button>

                        {pageNumbers.map((p, idx) =>
                            p === '...' ? (
                                <span key={`dot-${idx}`} className="px-1.5 text-slate-400 font-bold">
                                    …
                                </span>
                            ) : (
                                <button
                                    key={p}
                                    type="button"
                                    onClick={() => onPageChange(p)}
                                    className={`min-w-[28px] h-7 px-2 rounded-xl text-[11px] font-black transition ${
                                        safePage === p
                                            ? 'bg-gradient-to-r from-blue-600 to-emerald-600 text-white shadow-sm'
                                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700'
                                    }`}
                                >
                                    {p}
                                </button>
                            )
                        )}

                        <button
                            type="button"
                            disabled={safePage >= safeTotalPages}
                            onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
                            className="w-7 h-7 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40 flex items-center justify-center transition shadow-sm"
                            aria-label="Next page"
                        >
                            <LuChevronRight size={13} />
                        </button>
                    </div>
                )}
                {rightAction}
            </div>
        </div>
    );
}
