'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { getLocations } from '@/lib/supabase';
import { createClient } from '@supabase/supabase-js';
import {
    canAccessRoute,
    parseStoredUser,
    parseStoredLicense,
    computeMachineFingerprint,
    type ARMSUser,
    type LicensePayload,
} from '@/lib/rbac';
import { ArmsBottomTaskbar } from '@/components/dashboard/ArmsBottomTaskbar';
import toast from 'react-hot-toast';
import {
    LuBell,
    LuBuilding2,
    LuCalendar,
    LuChartColumn,
    LuChartPie,
    LuCheck,
    LuChevronDown,
    LuChevronLeft,
    LuChevronRight,
    LuClipboardCheck,
    LuCreditCard,
    LuDroplet,
    LuFileText,
    LuHouse,
    LuKey,
    LuLayoutDashboard,
    LuLock,
    LuLogOut,
    LuMapPin,
    LuMaximize2,
    LuMenu,
    LuMessageSquare,
    LuMinimize2,
    LuPlus,
    LuSearch,
    LuSend,
    LuSettings,
    LuShield,
    LuSmartphone,
    LuTrendingDown,
    LuTriangleAlert,
    LuUserCheck,
    LuUsers,
    LuWallet,
    LuX,
    LuZap,
} from 'react-icons/lu';

interface NavItem {
    href: string;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    requiredPerm: string | null;
    keywords: string;
}

interface NavGroup {
    label: string;
    name: string;
    icon?: React.ComponentType<{ size?: number; className?: string }>;
    collapsible: boolean;
    items: NavItem[];
}

const MENU_GROUPS: NavGroup[] = [
    {
        label: '',
        name: 'main',
        collapsible: false,
        items: [
            {
                href: '/dashboard',
                label: 'Dashboard',
                icon: LuLayoutDashboard,
                requiredPerm: null,
                keywords: 'overview home telemetry kpis rent analytics',
            },
        ],
    },
    {
        label: 'Properties & Units',
        icon: LuBuilding2,
        name: 'property',
        collapsible: true,
        items: [
            {
                href: '/dashboard/locations',
                label: 'Locations & Estates',
                icon: LuMapPin,
                requiredPerm: 'can_manage_units',
                keywords: 'estates properties buildings branches',
            },
            {
                href: '/dashboard/units',
                label: 'Units & Rooms',
                icon: LuHouse,
                requiredPerm: 'can_manage_units',
                keywords: 'rooms houses vacant occupied rent',
            },
        ],
    },
    {
        label: 'Tenants & Billing',
        icon: LuUsers,
        name: 'tenants',
        collapsible: true,
        items: [
            {
                href: '/dashboard/tenants',
                label: 'Tenants',
                icon: LuUsers,
                requiredPerm: 'can_manage_tenants',
                keywords: 'directory residents move in balance',
            },
            {
                href: '/dashboard/billing',
                label: 'Monthly Billing',
                icon: LuFileText,
                requiredPerm: 'can_manage_billing',
                keywords: 'invoices ledger bills rent cycle',
            },
            {
                href: '/dashboard/payments',
                label: 'Payments',
                icon: LuWallet,
                requiredPerm: 'can_record_payments',
                keywords: 'receipts cash settlement rent collection',
            },
            {
                href: '/dashboard/prepayments',
                label: 'Prepayments',
                icon: LuCalendar,
                requiredPerm: 'can_record_payments',
                keywords: 'advance rent credits overpayment',
            },
            {
                href: '/dashboard/pin-management',
                label: 'PIN Management',
                icon: LuKey,
                requiredPerm: 'can_manage_tenants',
                keywords: 'apk mobile pin reset login security',
            },
            {
                href: '/dashboard/mpesa-transactions',
                label: 'M-Pesa Txns',
                icon: LuSmartphone,
                requiredPerm: 'can_record_payments',
                keywords: 'stk push safaricom paybill',
            },
            {
                href: '/dashboard/kcb-transactions',
                label: 'KCB Buni Txns',
                icon: LuCreditCard,
                requiredPerm: 'can_record_payments',
                keywords: 'kcb buni till callbacks stk',
            },
            {
                href: '/dashboard/unpaid',
                label: 'Unpaid Rent',
                icon: LuTriangleAlert,
                requiredPerm: 'can_view_reports',
                keywords: 'arrears debt defaulters overdue',
            },
            {
                href: '/dashboard/penalties',
                label: 'Late Penalties',
                icon: LuZap,
                requiredPerm: 'can_view_reports',
                keywords: '10 percent late fee waive',
            },
            {
                href: '/dashboard/checklists',
                label: 'Checklists',
                icon: LuClipboardCheck,
                requiredPerm: 'can_manage_checklists',
                keywords: 'inspection move in rooms audit',
            },
        ],
    },
    {
        label: 'Communication',
        icon: LuSend,
        name: 'comms',
        collapsible: true,
        items: [
            {
                href: '/dashboard/chats',
                label: 'Tenant Chat',
                icon: LuMessageSquare,
                requiredPerm: null,
                keywords: 'inbox messages apk live chat support',
            },
            {
                href: '/dashboard/agreements',
                label: 'Lease Agreements',
                icon: LuFileText,
                requiredPerm: 'can_manage_tenants',
                keywords: 'contracts lease rules pdf',
            },
            {
                href: '/dashboard/sms',
                label: 'Messaging Hub',
                icon: LuSend,
                requiredPerm: 'can_send_sms',
                keywords: 'bulk sms reminders broadcast',
            },
            {
                href: '/dashboard/demand-letters',
                label: 'Demand Letters',
                icon: LuFileText,
                requiredPerm: 'can_issue_demand_letters',
                keywords: 'notices overdue final warning',
            },
        ],
    },
    {
        label: 'Utilities & Tokens',
        icon: LuDroplet,
        name: 'utilities',
        collapsible: true,
        items: [
            {
                href: '/dashboard/utilities',
                label: 'Water & Utilities',
                icon: LuDroplet,
                requiredPerm: 'can_manage_utilities',
                keywords: 'water meters garbage bills',
            },
            {
                href: '/dashboard/prepaid',
                label: 'Prepaid Tokens',
                icon: LuZap,
                requiredPerm: 'can_manage_utilities',
                keywords: 'electricity kplc meter tokens',
            },
        ],
    },
    {
        label: 'Finance & Reports',
        icon: LuChartPie,
        name: 'finance',
        collapsible: true,
        items: [
            {
                href: '/dashboard/expenses',
                label: 'Expense Master',
                icon: LuTrendingDown,
                requiredPerm: 'can_manage_expenses',
                keywords: 'costs outflows repairs maintenance',
            },
            {
                href: '/dashboard/reports',
                label: 'Reports & Statements',
                icon: LuChartPie,
                requiredPerm: 'can_view_reports',
                keywords: 'exports pdf excel tenant statement',
            },
            {
                href: '/dashboard/analytics',
                label: 'Super Analytics',
                icon: LuChartColumn,
                requiredPerm: 'can_view_reports',
                keywords: 'charts forecasting insights yield',
            },
        ],
    },
    {
        label: 'Staff & Operations',
        icon: LuUserCheck,
        name: 'staff',
        collapsible: true,
        items: [
            {
                href: '/dashboard/caretakers',
                label: 'Caretakers',
                icon: LuUserCheck,
                requiredPerm: 'can_manage_caretakers',
                keywords: 'staff estate managers operators',
            },
            {
                href: '/dashboard/petty-cash',
                label: 'Petty Cash',
                icon: LuWallet,
                requiredPerm: 'can_manage_expenses',
                keywords: 'imprest cash vouchers spend',
            },
        ],
    },
    {
        label: 'System & Security',
        icon: LuShield,
        name: 'system',
        collapsible: true,
        items: [
            {
                href: '/dashboard/users',
                label: 'Users & Access',
                icon: LuShield,
                requiredPerm: 'can_manage_users',
                keywords: 'accounts passwords roles rbac permissions',
            },
            {
                href: '/dashboard/settings',
                label: 'Settings',
                icon: LuSettings,
                requiredPerm: 'super_admin_only',
                keywords: 'kcb tills config preferences',
            },
            {
                href: '/dashboard/licensing',
                label: 'Licensing',
                icon: LuKey,
                requiredPerm: 'super_admin_only',
                keywords: 'activation license key expiry',
            },
        ],
    },
];

// Realtime Supabase client for live tenant chat notifications
const sbClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface ChatNotification {
    chat_id: number;
    tenant_id: number;
    tenant_name: string;
    message: string;
    created_at: string;
}

/**
 * Executive Aurora ARMS Dashboard Layout:
 * Deep Royal Navy Aurora left sidebar + Floating Pearl-White Aurora ribbon topbar,
 * Ctrl+K Command Palette, Quick Actions dropdown, Scope selector, and Bottom Taskbar.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();

    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [locations, setLocations] = useState<any[]>([]);
    const [selectedLocation, setSelectedLocation] = useState<number | null>(null);
    const [user, setUser] = useState<ARMSUser | null>(null);
    const [license, setLicense] = useState<LicensePayload | null>(null);

    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
        property: true,
        tenants: true,
        comms: true,
        utilities: false,
        finance: false,
        staff: false,
        system: false,
    });

    const [showLocDropdown, setShowLocDropdown] = useState(false);
    const [showNewActionMenu, setShowNewActionMenu] = useState(false);
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [paletteQuery, setPaletteQuery] = useState('');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [pageLoading, setPageLoading] = useState(false);

    const [, setLicenseChecked] = useState(false);
    const licenseCheckDone = useRef(false);
    const prevPathRef = useRef(pathname);
    const controlsRef = useRef<HTMLDivElement>(null);

    const [unreadChats, setUnreadChats] = useState(0);
    const [notification, setNotification] = useState<ChatNotification | null>(null);
    const notifDismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Load sidebar collapse preference + keyboard shortcuts + outside clicks
    useEffect(() => {
        try {
            if (localStorage.getItem('arms_sidebar_collapsed') === '1') {
                setSidebarCollapsed(true);
            }
        } catch { /* silent */ }

        const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
        const onDocClick = (e: MouseEvent) => {
            if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
                setShowLocDropdown(false);
                setShowNewActionMenu(false);
                setShowUserMenu(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setPaletteOpen((v) => !v);
            } else if (e.key === 'Escape') {
                setPaletteOpen(false);
                setShowLocDropdown(false);
                setShowNewActionMenu(false);
                setShowUserMenu(false);
            }
        };

        const onLocSync = (e: Event) => {
            const detail = (e as CustomEvent<number | null>).detail;
            setSelectedLocation(detail ?? null);
        };

        document.addEventListener('fullscreenchange', onFs);
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        window.addEventListener('arms-location-sync', onLocSync);
        return () => {
            document.removeEventListener('fullscreenchange', onFs);
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('arms-location-sync', onLocSync);
        };
    }, []);

    // Fetch unread chat count on mount
    const fetchUnreadChats = useCallback(async () => {
        try {
            const res = await fetch('/api/chats');
            const data = await res.json();
            setUnreadChats(data.unread_count || 0);
        } catch { /* silent */ }
    }, []);

    useEffect(() => {
        fetchUnreadChats();
    }, [fetchUnreadChats]);

    useEffect(() => {
        if (pathname?.startsWith('/dashboard/chats')) {
            setUnreadChats(0);
        }
    }, [pathname]);

    // Route transition Aurora pulse bar
    useEffect(() => {
        if (prevPathRef.current !== pathname) {
            setPageLoading(true);
            prevPathRef.current = pathname;
            const t = setTimeout(() => setPageLoading(false), 500);
            return () => clearTimeout(t);
        }
    }, [pathname]);

    // Global real-time tenant message blur notification
    useEffect(() => {
        const channel = sbClient
            .channel('arms_global_chat_notifications')
            .on(
                'postgres_changes' as any,
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'arms_chats',
                },
                async (payload: any) => {
                    const msg = payload.new;
                    if (msg.sender !== 'tenant') return;

                    setUnreadChats((prev) => prev + 1);
                    if (pathname?.startsWith(`/dashboard/chats/${msg.tenant_id}`)) return;

                    let tenantName = `Tenant #${msg.tenant_id}`;
                    try {
                        const res = await fetch(`/api/chats?tenantId=${msg.tenant_id}`);
                        const data = await res.json();
                        if (data.tenant?.tenant_name) tenantName = data.tenant.tenant_name;
                    } catch { /* fallback name */ }

                    setNotification({
                        chat_id: msg.chat_id,
                        tenant_id: msg.tenant_id,
                        tenant_name: tenantName,
                        message: msg.message,
                        created_at: msg.created_at,
                    });

                    if (notifDismissTimer.current) clearTimeout(notifDismissTimer.current);
                    notifDismissTimer.current = setTimeout(() => setNotification(null), 10000);
                }
            )
            .subscribe();

        return () => {
            sbClient.removeChannel(channel);
            if (notifDismissTimer.current) clearTimeout(notifDismissTimer.current);
        };
    }, [pathname]);

    const doValidateLicense = async (lic: LicensePayload | null) => {
        try {
            if (!lic?.licenseKey) {
                router.push('/license-activate');
                return;
            }
            const machineId = await computeMachineFingerprint();
            const res = await fetch('/api/license/validate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ licenseKey: lic.licenseKey, machineId, isSuperAdmin: false }),
            });
            const result = await res.json();
            if (!result.valid) {
                localStorage.removeItem('arms_license');
                if (result.code === 'MACHINE_DRIFT') {
                    toast.error('🔄 Browser update detected — please re-enter your license key to continue.', {
                        duration: 6000,
                    });
                    router.push(
                        `/license-activate?error=${encodeURIComponent(
                            'Your browser was updated. Please re-enter your license key to re-activate — your license is still valid.'
                        )}`
                    );
                } else {
                    router.push(`/license-activate?error=${encodeURIComponent(result.error || 'License invalid')}`);
                }
                return;
            }
            const updatedLicense = {
                ...lic,
                clientName: result.clientName,
                expiryDate: result.expiryDate,
                features: result.features,
                daysUntilExpiry: result.daysUntilExpiry,
                isValid: true,
            };
            localStorage.setItem('arms_license', JSON.stringify(updatedLicense));
            setLicense(updatedLicense as LicensePayload);
        } catch {
            // Network error — allow access gracefully
        } finally {
            setLicenseChecked(true);
        }
    };

    // RBAC + License guard
    useEffect(() => {
        const raw = localStorage.getItem('arms_user');
        if (!raw) {
            router.push('/');
            return;
        }

        const parsedUser = parseStoredUser(raw);
        if (!parsedUser) {
            router.push('/');
            return;
        }

        if (!parsedUser.isSuperAdmin && !parsedUser.permissions) {
            const refreshPerms = async () => {
                try {
                    const { getRolePermissions, getUserCustomPermissions } = await import('@/lib/supabase');
                    const rolePerms = await getRolePermissions();
                    const roleRow = rolePerms?.find((r: any) => r.role_name === parsedUser.userRole);
                    if (roleRow) {
                        const permKeys = [
                            'can_manage_tenants',
                            'can_manage_units',
                            'can_record_payments',
                            'can_view_reports',
                            'can_send_sms',
                            'can_manage_utilities',
                            'can_manage_caretakers',
                            'can_issue_demand_letters',
                            'can_manage_settings',
                            'can_manage_users',
                            'can_view_dashboard',
                            'can_manage_expenses',
                            'can_manage_billing',
                            'can_manage_checklists',
                            'is_super_admin',
                        ];
                        const permissions: Record<string, boolean> = {};
                        for (const k of permKeys) permissions[k] = roleRow[k] === true;
                        try {
                            const custom = await getUserCustomPermissions(parsedUser.userId);
                            if (custom) Object.assign(permissions, custom);
                        } catch { /* silent */ }
                        parsedUser.permissions = permissions as any;
                        const stored = JSON.parse(raw);
                        localStorage.setItem('arms_user', JSON.stringify({ ...stored, permissions }));
                    }
                } catch (e) {
                    console.warn('Could not refresh permissions:', e);
                }
                setUser({ ...parsedUser });
            };
            refreshPerms();
            return;
        }
        setUser(parsedUser);

        if (!canAccessRoute(parsedUser, pathname)) {
            toast.error('🔒 Access denied — insufficient permissions');
            router.push('/dashboard');
            return;
        }

        const rawLicense = localStorage.getItem('arms_license');
        const parsedLicense = parseStoredLicense(rawLicense);
        setLicense(parsedLicense);

        if (parsedUser.isSuperAdmin) {
            setLicenseChecked(true);
            licenseCheckDone.current = true;
            getLocations().then((l) => setLocations(l || []));
            const saved = localStorage.getItem('arms_location');
            if (saved) setSelectedLocation(parseInt(saved));
            return;
        }

        if (!licenseCheckDone.current) {
            licenseCheckDone.current = true;
            doValidateLicense(parsedLicense);
        }

        getLocations().then((l) => setLocations(l || []));
        const saved = localStorage.getItem('arms_location');
        if (saved) setSelectedLocation(parseInt(saved));
    }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-expand sidebar group containing active route
    useEffect(() => {
        setExpandedGroups((prev) => {
            const next = { ...prev };
            let changed = false;
            MENU_GROUPS.forEach((g) => {
                if (!g.collapsible) return;
                const hit = g.items.some((item) =>
                    item.href === '/dashboard' ? pathname === '/dashboard' : pathname?.startsWith(item.href)
                );
                if (hit && !next[g.name]) {
                    next[g.name] = true;
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    }, [pathname]);

    const toggleCollapsed = (next?: boolean) => {
        const val = typeof next === 'boolean' ? next : !sidebarCollapsed;
        setSidebarCollapsed(val);
        try {
            localStorage.setItem('arms_sidebar_collapsed', val ? '1' : '0');
        } catch { /* silent */ }
    };

    const toggleGroup = (groupName: string) => {
        if (sidebarCollapsed) {
            toggleCollapsed(false);
            setExpandedGroups((prev) => ({ ...prev, [groupName]: true }));
        } else {
            setExpandedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
        }
    };

    const toggleFullscreen = async () => {
        try {
            if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
            else await document.exitFullscreen();
        } catch { /* silent */ }
    };

    const isActive = (href: string) => {
        if (href === '/dashboard') return pathname === '/dashboard';
        return pathname === href || pathname?.startsWith(href + '/');
    };

    const isItemVisible = useCallback(
        (requiredPerm: string | null): boolean => {
            if (!user) return false;
            if (user.isSuperAdmin) return true;
            if (requiredPerm === null) return true;
            if (requiredPerm === 'super_admin_only') return false;
            if (!user.permissions) return false;
            return user.permissions[requiredPerm as keyof typeof user.permissions] === true;
        },
        [user]
    );

    const handleLocationChange = (locId: number | null) => {
        setSelectedLocation(locId);
        if (locId) localStorage.setItem('arms_location', String(locId));
        else localStorage.removeItem('arms_location');
        window.dispatchEvent(new CustomEvent('arms-location-change', { detail: locId }));
        setShowLocDropdown(false);
    };

    const handleLogout = () => {
        localStorage.removeItem('arms_user');
        localStorage.removeItem('arms_location');
        toast.success('Signed out of AlphaARMS');
        router.push('/');
    };

    const visibleItemsAll = useMemo(
        () => MENU_GROUPS.flatMap((g) => g.items).filter((item) => isItemVisible(item.requiredPerm)),
        [isItemVisible]
    );

    const paletteItems = useMemo(() => {
        const q = paletteQuery.trim().toLowerCase();
        if (!q) return visibleItemsAll;
        return visibleItemsAll.filter(
            (i) => i.label.toLowerCase().includes(q) || i.keywords.toLowerCase().includes(q)
        );
    }, [visibleItemsAll, paletteQuery]);

    const selectedLocName = locations.find((l) => l.location_id === selectedLocation)?.location_name || 'All Estates';
    const clientName = user?.isSuperAdmin ? 'Alpha Solutions' : license?.clientName || null;
    const showExpiryWarning =
        !user?.isSuperAdmin &&
        license?.daysUntilExpiry !== undefined &&
        license.daysUntilExpiry <= 30 &&
        license.daysUntilExpiry > 0;

    const displayName = user?.name || 'Admin';
    const displayRole = user?.isSuperAdmin ? 'Super Admin' : user?.userRole || 'Admin';
    const initial = user?.isSuperAdmin ? '👑' : displayName.charAt(0).toUpperCase();

    return (
        <div
            className="min-h-screen flex text-slate-800 max-w-full [overflow-x:clip]"
            style={{ background: 'linear-gradient(180deg, #e7f1fd 0%, #eef5fe 45%, #f4f8ff 100%)' }}
        >
            {/* Top Route Transition Aurora Bar */}
            {pageLoading && (
                <div
                    className="fixed top-0 left-0 right-0 h-[3px] z-[9999] pointer-events-none"
                    style={{
                        background: 'linear-gradient(90deg, transparent 0%, #3b82f6 40%, #10b981 60%, transparent 100%)',
                    }}
                />
            )}

            {/* Global Real-Time Tenant Message Blur Notification Overlay */}
            {notification && (
                <div
                    className="fixed inset-0 flex items-center justify-center z-[9999]"
                    style={{
                        backdropFilter: 'blur(18px)',
                        WebkitBackdropFilter: 'blur(18px)',
                        background: 'rgba(4,17,48,0.74)',
                    }}
                    onClick={() => setNotification(null)}
                >
                    <div
                        className="mx-4 w-full max-w-md rounded-3xl overflow-hidden shadow-2xl"
                        style={{
                            border: '1.5px solid rgba(52,211,153,0.45)',
                            background: 'linear-gradient(145deg,#071b45,#041130)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="px-5 py-4 flex items-center gap-3"
                            style={{ background: 'linear-gradient(135deg,#059669 0%,#0284c7 55%,#1d4ed8 100%)' }}
                        >
                            <div className="relative flex-shrink-0">
                                <div
                                    className="absolute inset-0 rounded-full opacity-60 animate-ping"
                                    style={{ background: 'rgba(167,243,208,0.5)' }}
                                />
                                <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-extrabold text-lg relative z-10 bg-white/20">
                                    {notification.tenant_name
                                        .split(' ')
                                        .slice(0, 2)
                                        .map((w) => w[0])
                                        .join('')
                                        .toUpperCase()}
                                </div>
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-white font-extrabold text-sm truncate">{notification.tenant_name}</p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                                    <span className="text-emerald-100 text-xs font-bold">New message just now</span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setNotification(null)}
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white flex-shrink-0 bg-white/15 hover:bg-white/25 transition"
                            >
                                <LuX size={16} />
                            </button>
                        </div>

                        <div className="px-5 py-5">
                            <p className="text-xs font-extrabold uppercase tracking-widest mb-3 text-emerald-300">
                                📨 Tenant Message Received
                            </p>
                            <div className="rounded-2xl px-4 py-3.5 mb-5 bg-white/10 border border-white/15">
                                <p className="text-white text-sm leading-relaxed break-words">
                                    {notification.message.length > 200
                                        ? notification.message.slice(0, 200) + '…'
                                        : notification.message}
                                </p>
                                <p className="text-xs mt-2 text-right text-sky-300">
                                    {new Date(notification.created_at).toLocaleTimeString('en-KE', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })}
                                </p>
                            </div>
                            <div className="flex gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setNotification(null);
                                        router.push(`/dashboard/chats/${notification.tenant_id}`);
                                    }}
                                    className="flex-1 py-3 rounded-2xl text-sm font-extrabold text-white transition active:scale-95 bg-gradient-to-r from-emerald-500 to-blue-600 shadow-lg"
                                >
                                    💬 Reply Now
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setNotification(null);
                                        router.push('/dashboard/chats');
                                    }}
                                    className="px-4 py-3 rounded-2xl text-sm font-bold bg-white/10 text-emerald-200 border border-white/20 hover:bg-white/20 transition"
                                >
                                    Inbox
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setNotification(null)}
                                    className="px-4 py-3 rounded-2xl text-sm font-bold bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 transition"
                                >
                                    Later
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile Drawer Backdrop */}
            {mobileMenuOpen && (
                <div
                    className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-40 lg:hidden"
                    onClick={() => setMobileMenuOpen(false)}
                />
            )}

            {/* Deep Royal Navy Aurora Left Sidebar */}
            <aside
                className={`
                    fixed top-0 left-0 h-full z-50 border-r border-white/10 shadow-[4px_0_26px_rgba(4,16,46,0.28)]
                    transition-all duration-300 ease-in-out flex flex-col no-print
                    ${sidebarCollapsed ? 'w-[68px]' : 'w-[258px]'}
                    ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
                `}
                style={{ background: 'linear-gradient(180deg, #041d29 0%, #071b45 14%, #06183d 65%, #041130 100%)' }}
            >
                {/* Brand Header */}
                <div
                    className={`relative flex items-center min-h-[64px] py-2 border-b border-white/10 ${
                        sidebarCollapsed ? 'justify-center px-2' : 'px-3.5'
                    }`}
                >
                    <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-blue-600 flex items-center justify-center text-white font-black shadow-[0_4px_16px_rgba(34,197,94,0.38)] ring-1 ring-emerald-300/35">
                            <LuHouse size={18} />
                        </div>

                        {!sidebarCollapsed && (
                            <div className="min-w-0 flex-1">
                                <h1 className="font-black tracking-tight leading-tight text-white text-[14px] truncate">
                                    Alpha<span className="text-emerald-400">ARMS+</span>
                                </h1>
                                {clientName ? (
                                    <p
                                        className="text-[8.5px] text-emerald-300/90 font-bold tracking-widest uppercase mt-0.5 truncate"
                                        title={`Licensed to ${clientName}`}
                                    >
                                        🏢 {clientName}
                                    </p>
                                ) : !user?.isSuperAdmin ? (
                                    <p className="text-[8.5px] text-amber-300 font-bold uppercase mt-0.5 truncate">
                                        ⚠️ Unlicensed
                                    </p>
                                ) : null}
                            </div>
                        )}
                    </Link>

                    {!sidebarCollapsed && (
                        <button
                            type="button"
                            onClick={() => toggleCollapsed(true)}
                            title="Collapse sidebar"
                            className="hidden lg:flex flex-shrink-0 ml-1 items-center justify-center w-6 h-6 rounded-full bg-white/10 hover:bg-emerald-500/35 border border-white/15 hover:border-emerald-400/60 transition-all text-slate-300 hover:text-white shadow-sm"
                        >
                            <LuChevronLeft size={13} />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen(false)}
                        className="lg:hidden ml-auto text-slate-300 hover:text-white p-1"
                        aria-label="Close sidebar"
                    >
                        <LuX size={20} />
                    </button>
                </div>

                {/* Expand Button in Collapsed Rail */}
                {sidebarCollapsed && (
                    <div className="hidden lg:flex justify-center pt-2">
                        <button
                            type="button"
                            onClick={() => toggleCollapsed(false)}
                            title="Expand sidebar"
                            className="flex items-center justify-center w-8 h-6 rounded-lg bg-white/10 hover:bg-emerald-500/80 border border-white/15 text-slate-300 hover:text-white transition-all"
                        >
                            <LuChevronRight size={13} />
                        </button>
                    </div>
                )}

                {/* License Expiry Notice */}
                {showExpiryWarning && !sidebarCollapsed && (
                    <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30">
                        <p className="text-[10px] font-bold text-amber-200">
                            ⚠️ License expires in {license?.daysUntilExpiry} day{license?.daysUntilExpiry !== 1 ? 's' : ''}
                        </p>
                    </div>
                )}

                {/* Navigation Accordion */}
                <nav className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2.5 space-y-0.5 aurora-sidebar-scroll">
                    {/* Quick 3-Desk Switcher Pill */}
                    {!sidebarCollapsed && (
                        <div className="mb-2.5 px-1">
                            <div className="p-1 rounded-xl bg-white/5 border border-white/10 grid grid-cols-3 gap-1">
                                {[
                                    {
                                        label: 'Payments',
                                        href: '/dashboard/payments',
                                        perm: 'can_record_payments',
                                        activeCls: 'bg-emerald-500 text-white shadow',
                                    },
                                    {
                                        label: 'Tenants',
                                        href: '/dashboard/tenants',
                                        perm: 'can_manage_tenants',
                                        activeCls: 'bg-blue-500 text-white shadow',
                                    },
                                    {
                                        label: 'Unpaid',
                                        href: '/dashboard/unpaid',
                                        perm: 'can_view_reports',
                                        activeCls: 'bg-indigo-500 text-white shadow',
                                    },
                                ].map((opt) => {
                                    const allowed = isItemVisible(opt.perm);
                                    const hit = isActive(opt.href);
                                    if (!allowed) {
                                        return (
                                            <span
                                                key={opt.href}
                                                className="py-1 rounded-lg text-[10px] font-bold text-center text-slate-500 cursor-not-allowed"
                                            >
                                                {opt.label}
                                            </span>
                                        );
                                    }
                                    return (
                                        <Link
                                            key={opt.href}
                                            href={opt.href}
                                            onClick={() => setMobileMenuOpen(false)}
                                            className={`py-1 rounded-lg text-[10px] font-black text-center transition-all ${
                                                hit ? opt.activeCls : 'text-slate-300 hover:text-white hover:bg-white/10'
                                            }`}
                                        >
                                            {opt.label}
                                        </Link>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {MENU_GROUPS.map((group) => {
                        const visibleItems = group.items.filter((item) => isItemVisible(item.requiredPerm));
                        if (visibleItems.length === 0) return null;

                        const isExpanded = expandedGroups[group.name];
                        const GroupIcon = group.icon;
                        const isGroupActive = visibleItems.some((item) => isActive(item.href));

                        if (!group.label || !group.collapsible) {
                            return visibleItems.map((item) => {
                                const ItemIcon = item.icon;
                                const active = isActive(item.href);
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all mb-1.5 ${
                                            active
                                                ? 'bg-gradient-to-r from-emerald-500 to-green-500 text-white shadow-[0_4px_14px_rgba(16,185,129,0.45)]'
                                                : 'text-slate-300 hover:bg-white/10 hover:text-white'
                                        } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                                        title={sidebarCollapsed ? item.label : undefined}
                                    >
                                        <ItemIcon size={18} className={active ? 'text-white' : 'text-slate-300'} />
                                        {!sidebarCollapsed && <span>{item.label}</span>}
                                        {active && !sidebarCollapsed && (
                                            <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white" />
                                        )}
                                    </Link>
                                );
                            });
                        }

                        return (
                            <div key={group.name} className="mb-0.5">
                                <button
                                    type="button"
                                    onClick={() => toggleGroup(group.name)}
                                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                                        isGroupActive
                                            ? 'text-emerald-300 bg-white/10 font-semibold'
                                            : 'text-slate-300 hover:bg-white/10 hover:text-white'
                                    } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                                    title={sidebarCollapsed ? group.label : undefined}
                                >
                                    {GroupIcon && (
                                        <GroupIcon
                                            size={17}
                                            className={isGroupActive ? 'text-emerald-400' : 'text-slate-300'}
                                        />
                                    )}
                                    {!sidebarCollapsed && (
                                        <>
                                            <span className="flex-1 text-left truncate">{group.label}</span>
                                            <LuChevronDown
                                                size={14}
                                                className={`text-slate-400 transition-transform duration-200 ${
                                                    isExpanded ? 'rotate-180 text-emerald-300' : ''
                                                }`}
                                            />
                                        </>
                                    )}
                                </button>

                                <div
                                    className={`overflow-hidden transition-all duration-200 ease-in-out ${
                                        isExpanded && !sidebarCollapsed ? 'max-h-[900px] opacity-100' : 'max-h-0 opacity-0'
                                    }`}
                                >
                                    <div className="ml-[20px] pl-3 mt-1 space-y-0.5 border-l border-white/15">
                                        {visibleItems.map((item) => {
                                            const ItemIcon = item.icon;
                                            const active = isActive(item.href);
                                            const isChat = item.href === '/dashboard/chats';
                                            const isSuperAdminOnly = item.requiredPerm === 'super_admin_only';

                                            return (
                                                <Link
                                                    key={item.href}
                                                    href={item.href}
                                                    onClick={() => setMobileMenuOpen(false)}
                                                    className={`flex items-center gap-2 px-2.5 py-[7px] rounded-lg text-[12.5px] transition-all ${
                                                        active
                                                            ? 'text-white bg-gradient-to-r from-emerald-500/90 to-teal-500/80 font-semibold shadow-[0_2px_10px_rgba(16,185,129,0.3)]'
                                                            : 'text-slate-300/90 hover:text-white hover:bg-white/10'
                                                    }`}
                                                >
                                                    <ItemIcon
                                                        size={14}
                                                        className={active ? 'text-white shrink-0' : 'text-slate-400 shrink-0'}
                                                    />
                                                    <span className="truncate flex-1">{item.label}</span>
                                                    {isChat && unreadChats > 0 && (
                                                        <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-rose-500 text-white">
                                                            {unreadChats > 99 ? '99+' : unreadChats}
                                                        </span>
                                                    )}
                                                    {isSuperAdminOnly && (
                                                        <LuLock size={10} className="text-amber-300/80 shrink-0" />
                                                    )}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </nav>

                {/* Bottom User Profile Footer */}
                <div className={`border-t border-white/10 ${sidebarCollapsed ? 'p-2' : 'p-3'}`}>
                    {!sidebarCollapsed ? (
                        <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/10 border border-white/10 hover:bg-white/15 transition-colors">
                            <div
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-black shadow-sm ring-1 ring-white/25 flex-shrink-0"
                                style={{
                                    background: user?.isSuperAdmin
                                        ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                                        : 'linear-gradient(135deg, #10b981, #0284c7)',
                                }}
                            >
                                {initial}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-[12.5px] font-semibold text-white truncate">{displayName}</p>
                                <p className="text-[10.5px] text-emerald-300 capitalize font-medium truncate">
                                    {displayRole}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="p-1.5 text-slate-300 hover:text-rose-300 hover:bg-rose-500/20 rounded-lg transition-colors"
                                title="Sign Out"
                            >
                                <LuLogOut size={15} />
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-2">
                            <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-black ring-1 ring-white/25"
                                style={{
                                    background: user?.isSuperAdmin
                                        ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                                        : 'linear-gradient(135deg, #10b981, #0284c7)',
                                }}
                            >
                                {initial}
                            </div>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="p-1.5 text-slate-300 hover:text-rose-300 hover:bg-rose-500/20 rounded-lg transition-colors"
                                title="Sign Out"
                            >
                                <LuLogOut size={15} />
                            </button>
                        </div>
                    )}
                </div>
            </aside>

            {/* Main Workspace Column */}
            <main
                className={`flex-1 flex flex-col min-h-screen transition-all duration-300 ${
                    sidebarCollapsed ? 'lg:ml-[68px]' : 'lg:ml-[258px]'
                } min-w-0 max-w-full [overflow-x:clip]`}
            >
                {/* Floating Pearl-White Aurora Wave Navbar */}
                <div
                    className="sticky top-0 z-40 pt-2.5 pb-1.5 px-3 sm:px-4 lg:px-6 no-print backdrop-blur-md"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(231,241,253,0.98) 0%, rgba(238,245,254,0.92) 78%, rgba(238,245,254,0) 100%)',
                    }}
                >
                    <div className="relative bg-white/95 backdrop-blur-xl rounded-[20px] border border-white shadow-[0_10px_30px_-8px_rgba(15,40,90,0.14),0_2px_6px_rgba(15,23,42,0.05)] px-3.5 sm:px-5 py-2">
                        {/* Aurora Ribbon Wave Backdrop */}
                        <div
                            className="absolute inset-0 overflow-hidden rounded-[20px] pointer-events-none select-none"
                            aria-hidden="true"
                        >
                            <div
                                className="absolute inset-0 opacity-[0.22]"
                                style={{
                                    backgroundImage: 'radial-gradient(circle, #94a3b8 1px, transparent 1px)',
                                    backgroundSize: '12px 12px',
                                }}
                            />
                            <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1440 80" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id="armsNavAuroraTop" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="#16a34a" />
                                        <stop offset="10%" stopColor="#047857" />
                                        <stop offset="28%" stopColor="#071e4e" />
                                        <stop offset="56%" stopColor="#082864" />
                                        <stop offset="76%" stopColor="#10b981" />
                                        <stop offset="92%" stopColor="#4ade80" stopOpacity="0.85" />
                                        <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
                                    </linearGradient>
                                    <linearGradient id="armsNavAuroraGlow" x1="0%" y1="100%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="#22c55e" stopOpacity="0.95" />
                                        <stop offset="45%" stopColor="#0284c7" stopOpacity="0.6" />
                                        <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <path
                                    d="M0,0 L1320,0 C1180,14 980,26 830,13 C670,-1 520,24 310,13 C120,3 65,45 48,80 L0,80 Z"
                                    fill="url(#armsNavAuroraTop)"
                                />
                                <path
                                    d="M0,55 C24,25 76,6 185,12 C105,20 75,52 56,80 L0,80 Z"
                                    fill="url(#armsNavAuroraGlow)"
                                />
                            </svg>
                        </div>

                        <header className="relative z-10 flex items-center justify-between gap-2.5 sm:gap-3 pt-1">
                            {/* Left: Mobile Drawer Button + Ctrl+K Search Trigger */}
                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setMobileMenuOpen(true)}
                                    className="lg:hidden p-2 rounded-full bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 transition-colors"
                                    title="Open Menu"
                                >
                                    <LuMenu size={19} />
                                </button>

                                <div
                                    className="hidden sm:flex items-center gap-3 bg-[#f5f8fd] hover:bg-white border border-slate-200/90 rounded-full px-4 py-1.5 w-44 md:w-64 xl:w-80 cursor-pointer shadow-[inset_0_1px_2px_rgba(15,23,42,0.03),0_2px_8px_rgba(30,64,175,0.06)] transition-all duration-200 group"
                                    onClick={() => setPaletteOpen(true)}
                                    title="Command Palette (Ctrl+K)"
                                >
                                    <LuSearch className="text-slate-500 group-hover:text-emerald-600 transition-colors shrink-0" size={15} />
                                    <span className="text-xs text-slate-500 group-hover:text-slate-700 select-none flex-1 font-medium truncate">
                                        Search tenants, bills, KCB, reports...
                                    </span>
                                    <span className="text-[10px] text-slate-600 font-mono font-bold bg-white px-2.5 py-0.5 rounded-full border border-slate-200/90 shrink-0">
                                        Ctrl + K
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setPaletteOpen(true)}
                                    className="sm:hidden w-9 h-9 rounded-full bg-[#f5f8fd] border border-slate-200 text-slate-600 flex items-center justify-center"
                                    title="Search"
                                >
                                    <LuSearch size={16} />
                                </button>
                            </div>

                            {/* Right: Live Pill, Scope Selector, Fullscreen, Notifications, Settings, New Action, User Profile */}
                            <div ref={controlsRef} className="flex items-center gap-2">
                                {/* Live Cloud Telemetry Badge */}
                                <div className="hidden xl:flex items-center gap-1.5 bg-[#f1f6fd] border border-slate-200/90 rounded-full px-3 py-1.5 text-[10.5px] font-black text-slate-700 shadow-inner">
                                    <span className="relative flex h-2 w-2">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                    </span>
                                    <span>Live Cloud</span>
                                </div>

                                {/* Global Estate Scope Selector Dropdown */}
                                <div className="relative z-[100]">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowLocDropdown((v) => !v);
                                            setShowNewActionMenu(false);
                                            setShowUserMenu(false);
                                        }}
                                        className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-all whitespace-nowrap shadow-sm ${
                                            showLocDropdown || selectedLocation
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                                : 'bg-[#f5f8fd] hover:bg-white border-slate-200/90 text-slate-700'
                                        }`}
                                        title="Filter by Estate / Location"
                                    >
                                        <LuMapPin size={14} className="text-emerald-600 shrink-0" />
                                        <span className="max-w-[110px] sm:max-w-[150px] truncate">{selectedLocName}</span>
                                        <span className="hidden md:inline-block px-2 py-0.5 rounded-full text-[9.5px] font-black bg-white border border-slate-200 text-blue-700">
                                            {selectedLocation ? 'Scoped' : `${locations.length}`}
                                        </span>
                                        <LuChevronDown
                                            size={13}
                                            className={`text-slate-400 transition-transform ${showLocDropdown ? 'rotate-180' : ''}`}
                                        />
                                    </button>

                                    {showLocDropdown && (
                                        <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[120] overflow-hidden">
                                            <div className="p-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                                                <p className="text-[10.5px] font-black text-slate-500 uppercase tracking-wider">
                                                    Active Estate Scope
                                                </p>
                                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                                    {locations.length} Estates
                                                </span>
                                            </div>
                                            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleLocationChange(null)}
                                                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                                                        !selectedLocation
                                                            ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm'
                                                            : 'text-slate-700 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    <span>📍 All Estates (Global)</span>
                                                    {!selectedLocation && <LuCheck size={14} />}
                                                </button>
                                                {locations.map((l) => {
                                                    const isSel = selectedLocation === l.location_id;
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={l.location_id}
                                                            onClick={() => handleLocationChange(l.location_id)}
                                                            className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                                                                isSel
                                                                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm'
                                                                    : 'text-slate-700 hover:bg-slate-100'
                                                            }`}
                                                        >
                                                            <span className="truncate">🏢 {l.location_name}</span>
                                                            {isSel && <LuCheck size={14} className="shrink-0" />}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Maximise Fullscreen */}
                                <button
                                    type="button"
                                    onClick={toggleFullscreen}
                                    className="hidden sm:flex w-9 h-9 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/90 text-emerald-700 items-center justify-center shadow-[0_2px_8px_rgba(16,185,129,0.16)] hover:scale-105 transition-all"
                                    title={isFullscreen ? 'Exit Fullscreen' : 'Maximise Screen'}
                                >
                                    {isFullscreen ? <LuMinimize2 size={15} /> : <LuMaximize2 size={15} />}
                                </button>

                                {/* Tenant Chats & Alerts Bell */}
                                <Link
                                    href="/dashboard/chats"
                                    className="relative w-9 h-9 rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-600 hover:text-blue-600 flex items-center justify-center shadow-[0_2px_8px_rgba(15,23,42,0.06)] hover:scale-105 transition-all"
                                    title={`Tenant Chats (${unreadChats} unread)`}
                                >
                                    <LuBell size={16} />
                                    {unreadChats > 0 && (
                                        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-gradient-to-tr from-rose-500 to-red-500 text-white rounded-full text-[9px] font-black flex items-center justify-center shadow-[0_2px_6px_rgba(239,68,68,0.45)] animate-pulse">
                                            {unreadChats > 99 ? '99+' : unreadChats}
                                        </span>
                                    )}
                                </Link>

                                {/* Super Admin Settings Button */}
                                {user?.isSuperAdmin && (
                                    <Link
                                        href="/dashboard/settings"
                                        className="hidden md:flex w-9 h-9 rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-600 hover:text-blue-600 items-center justify-center shadow-[0_2px_8px_rgba(15,23,42,0.06)] hover:scale-105 transition-all"
                                        title="Settings"
                                    >
                                        <LuSettings size={16} />
                                    </Link>
                                )}

                                <div className="hidden sm:block h-6 w-[1px] bg-slate-200/90 mx-0.5" />

                                {/* + New Action Gradient Pill Dropdown */}
                                <div className="relative z-[100]">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowNewActionMenu((v) => !v);
                                            setShowUserMenu(false);
                                            setShowLocDropdown(false);
                                        }}
                                        className="flex items-center gap-1.5 text-white font-bold text-xs px-3.5 sm:px-4 py-2 rounded-full border border-emerald-300/40 shadow-[0_6px_18px_rgba(5,150,105,0.3)] hover:shadow-[0_8px_24px_rgba(5,150,105,0.42)] hover:scale-[1.02] active:scale-95 transition-all duration-200 whitespace-nowrap"
                                        style={{ background: 'linear-gradient(95deg, #1d4ed8 0%, #059669 58%, #16a34a 100%)' }}
                                    >
                                        <LuPlus size={15} />
                                        <span className="font-bold tracking-wide hidden sm:inline">New Action</span>
                                        <LuChevronDown
                                            size={13}
                                            className={`transition-transform duration-200 ${showNewActionMenu ? 'rotate-180' : ''}`}
                                        />
                                    </button>

                                    {showNewActionMenu && (
                                        <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 z-[120]">
                                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-3 py-1.5">
                                                Quick Shortcuts
                                            </p>
                                            {[
                                                { label: 'Record Payment', href: '/dashboard/payments', perm: 'can_record_payments', icon: LuWallet, cls: 'text-emerald-600 hover:bg-emerald-50' },
                                                { label: 'Manage Tenants', href: '/dashboard/tenants', perm: 'can_manage_tenants', icon: LuUsers, cls: 'text-blue-600 hover:bg-blue-50' },
                                                { label: 'Billing Ledger', href: '/dashboard/billing', perm: 'can_manage_billing', icon: LuFileText, cls: 'text-indigo-600 hover:bg-indigo-50' },
                                                { label: 'KCB Buni Tills', href: '/dashboard/kcb-transactions', perm: 'can_record_payments', icon: LuCreditCard, cls: 'text-cyan-600 hover:bg-cyan-50' },
                                                { label: 'Unpaid Rent & Arrears', href: '/dashboard/unpaid', perm: 'can_view_reports', icon: LuTriangleAlert, cls: 'text-rose-600 hover:bg-rose-50' },
                                                { label: 'Broadcast SMS Hub', href: '/dashboard/sms', perm: 'can_send_sms', icon: LuSend, cls: 'text-purple-600 hover:bg-purple-50' },
                                            ]
                                                .filter((a) => isItemVisible(a.perm))
                                                .map((a) => {
                                                    const ActionIcon = a.icon;
                                                    return (
                                                        <Link
                                                            key={a.href}
                                                            href={a.href}
                                                            onClick={() => setShowNewActionMenu(false)}
                                                            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 ${a.cls}`}
                                                        >
                                                            <ActionIcon size={15} />
                                                            <span>{a.label}</span>
                                                        </Link>
                                                    );
                                                })}
                                        </div>
                                    )}
                                </div>

                                {/* User Profile Pill Far Right */}
                                <div className="relative z-[100]">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowUserMenu((v) => !v);
                                            setShowNewActionMenu(false);
                                            setShowLocDropdown(false);
                                        }}
                                        className="flex items-center gap-2 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-full pl-1 pr-3 py-1 shadow-[0_2px_10px_rgba(30,58,138,0.08)] hover:border-blue-300 transition-all cursor-pointer"
                                    >
                                        <div
                                            className="w-7 h-7 rounded-full flex items-center justify-center text-white font-black text-xs shadow-[0_2px_8px_rgba(37,99,235,0.4)] flex-shrink-0"
                                            style={{
                                                background: user?.isSuperAdmin
                                                    ? 'linear-gradient(135deg,#f59e0b 0%,#d97706 100%)'
                                                    : 'linear-gradient(135deg,#2563eb 0%,#1d4ed8 100%)',
                                            }}
                                        >
                                            {initial}
                                        </div>
                                        <div className="hidden md:block text-left leading-tight">
                                            <p className="text-[11px] font-black text-slate-900 tracking-tight leading-none uppercase truncate max-w-[110px]">
                                                {displayName}
                                            </p>
                                            <p className="text-[9.5px] text-slate-500 font-semibold capitalize leading-none mt-0.5">
                                                {displayRole}
                                            </p>
                                        </div>
                                        <LuChevronDown
                                            size={13}
                                            className={`text-slate-500 hidden md:block transition-transform duration-200 ${
                                                showUserMenu ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>

                                    {showUserMenu && (
                                        <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[120] overflow-hidden">
                                            <div className="px-4 py-3 bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-700 text-white">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white font-black text-base">
                                                        {initial}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-sm truncate">{displayName}</p>
                                                        <p className="text-emerald-100 text-xs truncate">
                                                            @{user?.userName || 'admin'}
                                                        </p>
                                                        <span className="inline-block mt-0.5 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 bg-white/20 rounded-full">
                                                            {displayRole}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="p-2 space-y-0.5">
                                                {user?.isSuperAdmin && (
                                                    <>
                                                        <Link
                                                            href="/dashboard/settings"
                                                            onClick={() => setShowUserMenu(false)}
                                                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 text-xs font-semibold"
                                                        >
                                                            <LuSettings size={14} /> Estate Settings
                                                        </Link>
                                                        <Link
                                                            href="/dashboard/licensing"
                                                            onClick={() => setShowUserMenu(false)}
                                                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 text-xs font-semibold"
                                                        >
                                                            <LuKey size={14} /> System Licensing
                                                        </Link>
                                                    </>
                                                )}
                                                {isItemVisible('can_manage_users') && (
                                                    <Link
                                                        href="/dashboard/users"
                                                        onClick={() => setShowUserMenu(false)}
                                                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 text-xs font-semibold"
                                                    >
                                                        <LuShield size={14} /> Users &amp; Access
                                                    </Link>
                                                )}
                                                <hr className="my-1 border-slate-100" />
                                                <button
                                                    type="button"
                                                    onClick={handleLogout}
                                                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 text-xs font-bold"
                                                >
                                                    <LuLogOut size={14} /> Sign Out
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </header>
                    </div>
                </div>

                {/* Page Content */}
                <div className="px-3 sm:px-4 lg:px-6 pt-3 pb-6 flex-1 min-w-0 max-w-full [overflow-x:clip]">
                    {children}
                </div>

                {/* Persistent Enterprise Bottom Taskbar */}
                <ArmsBottomTaskbar />
            </main>

            {/* Ctrl+K Command Palette */}
            {paletteOpen && (
                <div
                    className="fixed inset-0 z-[120] bg-slate-900/55 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
                    onClick={() => setPaletteOpen(false)}
                >
                    <div
                        className="bg-white rounded-[24px] border border-white shadow-[0_24px_60px_rgba(4,17,48,0.35)] w-full max-w-lg overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-slate-100 bg-[#f8faff]">
                            <LuSearch className="w-4 h-4 text-blue-600" />
                            <input
                                autoFocus
                                value={paletteQuery}
                                onChange={(e) => setPaletteQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && paletteItems.length > 0) {
                                        e.preventDefault();
                                        const first = paletteItems[0];
                                        setPaletteOpen(false);
                                        setPaletteQuery('');
                                        router.push(first.href);
                                    }
                                }}
                                placeholder="Jump to module (e.g. Tenants, Payments, KCB, Penalties)..."
                                className="flex-1 text-sm font-medium bg-transparent focus:outline-none text-slate-800 placeholder-slate-400"
                            />
                            <button
                                type="button"
                                onClick={() => setPaletteOpen(false)}
                                className="text-[10px] font-black text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200"
                            >
                                ESC
                            </button>
                        </div>
                        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
                            {paletteItems.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={() => {
                                            setPaletteOpen(false);
                                            setPaletteQuery('');
                                        }}
                                        className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                                    >
                                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                                            <Icon size={16} />
                                        </div>
                                        <span className="flex-1">{item.label}</span>
                                        <span className="text-[10px] text-slate-400 font-mono">
                                            {item.href.replace('/dashboard', '') || '/'}
                                        </span>
                                    </Link>
                                );
                            })}
                            {paletteItems.length === 0 && (
                                <p className="text-center text-xs text-slate-400 py-8 font-medium">
                                    No matching modules found
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
