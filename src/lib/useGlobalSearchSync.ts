'use client';

import { useEffect, useRef } from 'react';

/**
 * Synchronizes a dashboard module's search state with `?search=` URL parameters
 * and live `arms-global-search` events dispatched by GlobalOmniboxModal (Ctrl+K).
 */
export function useGlobalSearchSync(onSearch: (term: string) => void) {
    const callbackRef = useRef(onSearch);
    callbackRef.current = onSearch;

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const applyFromUrl = () => {
            const q = new URLSearchParams(window.location.search).get('search');
            if (q !== null && q.trim() !== '') {
                callbackRef.current(q);
            }
        };

        applyFromUrl();

        const handleGlobalJump = (e: Event) => {
            const detail = (e as CustomEvent<{ pathname?: string; search?: string }>).detail;
            if (!detail || detail.search === undefined) return;
            if (!detail.pathname || detail.pathname === window.location.pathname) {
                callbackRef.current(detail.search);
            }
        };

        window.addEventListener('arms-global-search', handleGlobalJump);
        window.addEventListener('popstate', applyFromUrl);
        return () => {
            window.removeEventListener('arms-global-search', handleGlobalJump);
            window.removeEventListener('popstate', applyFromUrl);
        };
    }, []);
}
