'use client';

import React, { useEffect, useState } from 'react';
import { LuHeadphones, LuShieldCheck, LuZap } from 'react-icons/lu';

/**
 * Persistent edge-to-edge dark navy bottom status taskbar (Executive Aurora Suite)
 * showing live ticking Nairobi EAT time, security status, support hotline, and ARMS branding.
 */
export function ArmsBottomTaskbar({
    brandPrefix = 'Alpha',
    brandHighlight = 'ARMS+',
    tagline = 'Collect Smarter. Manage Faster.',
}: {
    brandPrefix?: string;
    brandHighlight?: string;
    tagline?: string;
}) {
    const [timeStr, setTimeStr] = useState('');
    const [dateStr, setDateStr] = useState('');

    useEffect(() => {
        const update = () => {
            const now = new Date();
            setTimeStr(
                now.toLocaleTimeString('en-US', {
                    timeZone: 'Africa/Nairobi',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                })
            );
            setDateStr(
                now.toLocaleDateString('en-GB', {
                    timeZone: 'Africa/Nairobi',
                    weekday: 'short',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                })
            );
        };
        update();
        const timer = setInterval(update, 15_000);
        return () => clearInterval(timer);
    }, []);

    return (
        <footer className="relative z-30 w-full bg-[#060f1e] border-t border-white/10 text-slate-300 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 no-print select-none">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
                <a
                    href="tel:+254720316175"
                    className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors font-medium"
                    title="Support: 0720316175"
                >
                    <LuHeadphones className="w-3.5 h-3.5 text-slate-400" />
                    <span>24/7 Support</span>
                </a>

                <span className="text-white/15 hidden sm:inline">|</span>

                <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-300 font-medium">
                    <LuZap className="w-3.5 h-3.5 text-amber-400" />
                    <span>High Performance</span>
                </span>

                <span className="text-white/15 hidden md:inline">|</span>

                <span className="hidden md:inline-flex items-center gap-1.5 text-slate-300 font-medium">
                    <LuShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                    <span>Enterprise Security</span>
                </span>

                <span className="text-white/15">|</span>

                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981] animate-pulse" />
                    <span className="text-emerald-400 font-bold">{timeStr || '--:-- --'}</span>
                    <span className="text-slate-500 hidden sm:inline">·</span>
                    <span className="text-slate-300 font-sans hidden sm:inline">{dateStr || 'Kenya EAT'}</span>
                </span>
            </div>

            <div className="flex items-center gap-2 ml-auto sm:ml-0 text-[11px]">
                <span className="font-black tracking-tight text-white">
                    {brandPrefix}
                    <span className="text-emerald-400">{brandHighlight}</span>
                </span>
                <span className="text-white/20 hidden sm:inline">|</span>
                <span className="italic text-slate-400 hidden sm:inline font-medium">{tagline}</span>
            </div>
        </footer>
    );
}
