import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { hashPassword, verifyPassword } from './password';
import { getNairobiNow, localMonthStr as eatMonthStr, stripNonRentAdjustments } from './penaltyAudit';

export { stripNonRentAdjustments };

// ============================================
// ARMS - SUPABASE CONFIGURATION
// Lazy initialization to prevent build-time crashes
// ============================================
let _supabase: SupabaseClient | null = null;
export const supabase = new Proxy({} as SupabaseClient, {
    get(_, prop) {
        if (!_supabase) {
            _supabase = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
            );
        }
        return Reflect.get(_supabase, prop);
    }
});

// ── Service Role Client (for server-side callbacks that bypass RLS) ──
// Used by M-Pesa STK callbacks, auto-payment posting, etc.
let _supabaseAdmin: SupabaseClient | null = null;
export const supabaseAdmin = new Proxy({} as SupabaseClient, {
    get(_, prop) {
        if (!_supabaseAdmin) {
            const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
            if (!serviceKey) {
                // Fallback to anon key if service role not configured
                console.warn('⚠️ SUPABASE_SERVICE_ROLE_KEY not set — falling back to anon key');
                return Reflect.get(supabase, prop);
            }
            _supabaseAdmin = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                serviceKey,
                { auth: { persistSession: false, autoRefreshToken: false } }
            );
        }
        return Reflect.get(_supabaseAdmin, prop);
    }
});

// C2B M-Pesa Supabase Client (lazy)
let _c2bSupabase: SupabaseClient | null = null;
export const c2bSupabase = new Proxy({} as SupabaseClient, {
    get(_, prop) {
        if (!_c2bSupabase) {
            _c2bSupabase = createClient(
                process.env.NEXT_PUBLIC_C2B_SUPABASE_URL || 'https://zkamuhvrmazozhudbtuw.supabase.co',
                process.env.NEXT_PUBLIC_C2B_SUPABASE_ANON_KEY!
            );
        }
        return Reflect.get(_c2bSupabase, prop);
    }
});

// ==================== AUTHENTICATION ====================
export async function loginUser(username: string, password: string) {
    if (typeof window !== 'undefined') {
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            if (!res.ok) return null;
            const data = await res.json();
            return data?.user || null;
        } catch (err) {
            console.error('Login error:', err);
            return null;
        }
    }

    // Server-side execution using supabaseAdmin (bypasses RLS safely)
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .select('*')
        .eq('user_name', username)
        .eq('active', true)
        .single();
    if (error || !data) return null;

    const valid = await verifyPassword(password, data.password_hash);
    if (!valid) return null;

    // Auto-upgrade legacy plain-text password to bcrypt on successful login
    if (!data.password_hash.startsWith('$2')) {
        const hashed = await hashPassword(password);
        await supabaseAdmin.from('arms_users').update({ password_hash: hashed }).eq('user_id', data.user_id);
    }

    return data;
}

// ==================== IN-MEMORY CLIENT CACHE & DEDUPLICATION ====================
interface CacheEntry<T> {
    data: T;
    timestamp: number;
    ttl: number;
}

const clientCache = new Map<string, CacheEntry<any>>();
const inFlightPromises = new Map<string, Promise<any>>();

export function getCached<T>(key: string): T | null {
    const entry = clientCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > entry.ttl) {
        clientCache.delete(key);
        return null;
    }
    return entry.data;
}

export function setCached<T>(key: string, data: T, ttlMs = 30000): T {
    clientCache.set(key, { data, timestamp: Date.now(), ttl: ttlMs });
    return data;
}

export function invalidateCache(prefix?: string) {
    if (!prefix) {
        clientCache.clear();
        inFlightPromises.clear();
        return;
    }
    for (const key of Array.from(clientCache.keys())) {
        if (key.startsWith(prefix)) {
            clientCache.delete(key);
        }
    }
    for (const key of Array.from(inFlightPromises.keys())) {
        if (key.startsWith(prefix)) {
            inFlightPromises.delete(key);
        }
    }
}

export async function fetchWithCache<T>(
    key: string,
    ttlMs: number,
    fetchFn: () => Promise<T>,
    forceRefresh = false
): Promise<T> {
    if (!forceRefresh) {
        const cached = getCached<T>(key);
        if (cached !== null) return cached;
    }

    const existing = inFlightPromises.get(key);
    if (existing) {
        return existing;
    }

    const promise = fetchFn()
        .then(result => {
            setCached(key, result, ttlMs);
            return result;
        })
        .finally(() => {
            inFlightPromises.delete(key);
        });

    inFlightPromises.set(key, promise);
    return promise;
}

// ==================== LOCATIONS ====================
export async function getLocations(forceRefresh = false) {
    return fetchWithCache('locations', 60000, async () => {
        const { data, error } = await supabase
            .from('arms_locations')
            .select('*')
            .eq('active', true)
            .order('location_name');
        if (error) throw error;
        return data || [];
    }, forceRefresh);
}

export async function addLocation(location: { location_name: string; address?: string; description?: string }) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/locations/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create', location }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to add location');
        }
        const json = await res.json();
        invalidateCache('locations');
        invalidateCache('stats');
        return json.location;
    }
    const { data, error } = await supabaseAdmin.from('arms_locations').insert([location]).select().single();
    if (error) throw error;
    invalidateCache('locations');
    invalidateCache('stats');
    return data;
}

export async function updateLocation(id: number, updates: any) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/locations/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update', id, updates }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update location');
        }
        const json = await res.json();
        invalidateCache('locations');
        invalidateCache('stats');
        return json.location;
    }
    const { data, error } = await supabaseAdmin.from('arms_locations').update({ ...updates, updated_at: new Date().toISOString() }).eq('location_id', id).select().single();
    if (error) throw error;
    invalidateCache('locations');
    invalidateCache('stats');
    return data;
}

export async function deleteLocation(id: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/locations/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to delete location');
        }
        invalidateCache('locations');
        invalidateCache('stats');
        return;
    }
    const { error } = await supabaseAdmin.from('arms_locations').update({ active: false }).eq('location_id', id);
    if (error) throw error;
    invalidateCache('locations');
    invalidateCache('stats');
}

// ==================== UNITS ====================
export async function getUnits(locationId?: number, forceRefresh = false) {
    const key = `units:${locationId ?? 'all'}`;
    return fetchWithCache(key, 30000, async () => {
        let query = supabase.from('arms_units').select('*, arms_locations(location_name)').eq('active', true).order('unit_name');
        if (locationId) query = query.eq('location_id', locationId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    }, forceRefresh);
}

export async function addUnit(unit: { location_id: number; unit_name: string; unit_type?: string; monthly_rent: number; deposit_amount?: number; floor_number?: string; description?: string }) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/units/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create', unit }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to add unit');
        }
        const json = await res.json();
        invalidateCache('units');
        invalidateCache('stats');
        return json.unit;
    }
    const { data, error } = await supabaseAdmin.from('arms_units').insert([unit]).select().single();
    if (error) throw error;
    invalidateCache('units');
    invalidateCache('stats');
    return data;
}

export async function updateUnit(id: number, updates: any) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/units/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update', id, updates }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update unit');
        }
        const json = await res.json();
        invalidateCache('units');
        invalidateCache('stats');
        return json.unit;
    }
    const { data, error } = await supabaseAdmin.from('arms_units').update({ ...updates, updated_at: new Date().toISOString() }).eq('unit_id', id).select().single();
    if (error) throw error;
    invalidateCache('units');
    invalidateCache('stats');
    return data;
}

export async function deleteUnit(id: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/units/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to delete unit');
        }
        invalidateCache('units');
        invalidateCache('stats');
        return;
    }
    const { error } = await supabaseAdmin.from('arms_units').update({ active: false }).eq('unit_id', id);
    if (error) throw error;
    invalidateCache('units');
    invalidateCache('stats');
}

/**
 * Copies active KCB Buni credentials from configured sibling units in the same location
 * onto a newly created unit so new rooms never stay Partial or fall back to stale defaults.
 */
export async function inheritLocationKcbConfigForUnit(unitId: number, locationId: number): Promise<void> {
    if (!unitId || !locationId) return;
    try {
        const { data: siblingUnits } = await supabaseAdmin
            .from('arms_units')
            .select('unit_id')
            .eq('location_id', locationId)
            .eq('active', true)
            .neq('unit_id', unitId);
        const siblingIds = (siblingUnits || []).map((u: any) => u.unit_id);
        if (siblingIds.length === 0) return;

        const { data: siblingCfg } = await supabaseAdmin
            .from('arms_unit_kcb_config')
            .select('account_number, consumer_key, consumer_secret, environment')
            .in('unit_id', siblingIds)
            .eq('active', true)
            .not('account_number', 'is', null)
            .not('consumer_key', 'is', null)
            .not('consumer_secret', 'is', null)
            .limit(1)
            .maybeSingle();

        if (!siblingCfg?.account_number || !siblingCfg?.consumer_key || !siblingCfg?.consumer_secret) return;

        const baseRow = {
            unit_id: unitId,
            account_number: siblingCfg.account_number,
            consumer_key: siblingCfg.consumer_key,
            consumer_secret: siblingCfg.consumer_secret,
            environment: siblingCfg.environment || 'production',
            active: true,
            updated_at: new Date().toISOString(),
        };
        const { error: insErr } = await supabaseAdmin
            .from('arms_unit_kcb_config')
            .insert([{ ...baseRow, is_configured: true }]);
        if (insErr && insErr.code === '428C9') {
            await supabaseAdmin.from('arms_unit_kcb_config').insert([baseRow]);
        }
    } catch {
        // non-fatal
    }
}

// ==================== VACATION MONTHS (Kenyan University) ====================
const VACATION_MONTHS = ['05', '06', '07', '08']; // May, Jun, Jul, Aug

export function isVacationMonth(month: string): boolean {
    const mm = month.slice(5, 7); // extract '05' from '2026-05'
    return VACATION_MONTHS.includes(mm);
}

export function getEffectiveRent(monthlyRent: number, month: string, isOnVacation: boolean): number {
    if (isOnVacation && isVacationMonth(month)) {
        return Math.round((monthlyRent * 0.5) * 100) / 100; // Half rent
    }
    return monthlyRent;
}

// ==================== COMRADE / ROOM SHARING PARSER ====================
export interface ComradeInfo {
    name: string;
    phone: string;
    amount: number;
    start_month?: string; // e.g. "2026-11"
}

export function parseComradesFromNotes(notes?: string | null): ComradeInfo[] {
    if (!notes || !notes.includes('[COMRADES:')) return [];
    const m = notes.match(/\[COMRADES:\s*([\s\S]*?)\]/);
    if (!m) return [];
    const comrades: ComradeInfo[] = [];
    const segments = m[1].split(/\s*\|\s*(?=Comrade \d+:)/);
    segments.forEach((seg: string) => {
        const pure = seg.replace(/^Comrade \d+:\s*/, '');
        const parts = pure.split(/\s*\|\s*/);
        if (parts.length > 0 && parts[0]) {
            const cName = parts[0]?.trim() || '';
            const cPhone = parts[1]?.trim() || '';
            const cAmt = parseFloat(parts[2]?.replace(/[^0-9.]/g, '') || '0') || 0;
            let cStartMonth: string | undefined = undefined;
            for (let i = 2; i < parts.length; i++) {
                const match = parts[i].match(/\d{4}-\d{2}/);
                if (match) { cStartMonth = match[0]; break; }
            }
            comrades.push({
                name: cName,
                phone: cPhone,
                amount: cAmt,
                start_month: cStartMonth,
            });
        }
    });
    return comrades;
}

export interface TenantAdjustment {
    amount: number;
    reason: string;
    month?: string; // e.g. "2026-11"
    rawTag?: string;
}

export function parseAdjustmentsFromNotes(notes?: string | null): TenantAdjustment[] {
    if (!notes || !notes.includes('[ADJUSTMENT:')) return [];
    const regex = /\[ADJUSTMENT:\s*([+-]*\d+(?:\.\d+)?)\s*\|\s*([^|\]]+)(?:\s*\|\s*(\d{4}-\d{2}))?\]/gi;
    const adjustments: TenantAdjustment[] = [];
    let match;
    while ((match = regex.exec(notes)) !== null) {
        const normalizedNum = match[1].replace(/^\+-/, '-').replace(/^\+\+/, '+');
        const amount = parseFloat(normalizedNum);
        if (isNaN(amount)) continue;
        adjustments.push({
            amount,
            reason: match[2]?.trim() || 'Adjustment',
            month: match[3]?.trim() || undefined,
            rawTag: match[0],
        });
    }
    return adjustments;
}

/**
 * Returns structural monthly rent for a tenant in `targetMonth`
 * (base monthly rent plus active [COMRADES:] shared-room surcharges).
 * One-off [ADJUSTMENT: ...] utility charges and balance credits NEVER alter nominal monthly rent.
 */
export function getTenantMonthlyRentForMonth(monthlyRent: number, notes: string | null | undefined, targetMonth: string): number {
    const cleanNotes = stripNonRentAdjustments(notes);
    const comrades = parseComradesFromNotes(cleanNotes);
    let effectiveRent = monthlyRent;
    if (comrades.length > 0) {
        const totalComradeSurcharge = comrades.reduce((s, c) => s + (c.amount || 0), 0);
        const baseRent = Math.max(0, monthlyRent - totalComradeSurcharge);
        const activeAmt = comrades
            .filter(c => !c.start_month || c.start_month <= targetMonth)
            .reduce((s, c) => s + (c.amount || 0), 0);
        effectiveRent = baseRent + activeAmt;
    }
    return effectiveRent;
}

/**
 * Returns net ledger adjustment (+/-) scoped to `targetMonth` from [ADJUSTMENT: ...] tags
 * for arrears balance calculation (without affecting monthly rent or 10% late penalties).
 */
export function getMonthAdjustmentDelta(
    notes: string | null | undefined,
    targetMonth: string,
    fallbackMonth?: string
): number {
    const adjustments = parseAdjustmentsFromNotes(notes);
    let delta = 0;
    for (const adj of adjustments) {
        if (adj.month ? adj.month === targetMonth : fallbackMonth ? targetMonth === fallbackMonth : false) {
            delta += adj.amount;
        }
    }
    return Math.round(delta * 100) / 100;
}

/**
 * Calculates effective rent for a given billing month, applying move-in proration
 * if the tenant was admitted on the 6th or later of their move-in month.
 *
 * Rules:
 * - If billingMonth is the move-in month:
 *     - If moveInDay (1-5): standard full monthly rent.
 *     - If moveInDay (6 onwards): prorated by days from move-in date to month end:
 *         daysInMonth = total days in month
 *         daysStaying = (daysInMonth - moveInDay) + 1
 *         proratedRent = Math.round((monthlyRent / daysInMonth) * daysStaying)
 * - If billingMonth is after the move-in month:
 *     - Standard full monthly rent (strictly only move-in month is prorated)
 */
export function calculateMoveInProratedRent(
    monthlyRent: number,
    billingMonth: string, // 'YYYY-MM'
    moveInDate?: string | null // 'YYYY-MM-DD'
): {
    rentAmount: number;
    isProrated: boolean;
    daysStaying: number;
    daysInMonth: number;
    moveInDay: number;
    dailyRate: number;
} {
    const [year, month] = billingMonth.split('-').map(Number);
    // Number of days in the given month (e.g. Nov = 30, Oct = 31)
    const daysInMonth = new Date(year, month, 0).getDate();
    const dailyRate = daysInMonth > 0 ? monthlyRent / daysInMonth : 0;

    if (!moveInDate || !moveInDate.includes('-')) {
        return {
            rentAmount: monthlyRent,
            isProrated: false,
            daysStaying: daysInMonth,
            daysInMonth,
            moveInDay: 1,
            dailyRate,
        };
    }

    const moveInMonth = moveInDate.slice(0, 7);
    if (billingMonth !== moveInMonth) {
        // Strictly only prorate the month of admission / move-in
        return {
            rentAmount: monthlyRent,
            isProrated: false,
            daysStaying: daysInMonth,
            daysInMonth,
            moveInDay: 1,
            dailyRate,
        };
    }

    const parts = moveInDate.split('-');
    const moveInDay = parseInt(parts[2], 10);

    // If admitted on 1st - 5th: standard full monthly rent applies
    if (isNaN(moveInDay) || moveInDay < 6) {
        return {
            rentAmount: monthlyRent,
            isProrated: false,
            daysStaying: daysInMonth,
            daysInMonth,
            moveInDay: isNaN(moveInDay) ? 1 : moveInDay,
            dailyRate,
        };
    }

    // If admitted on 6th onwards: calculate daily rent multiplied by days to end of month
    const daysStaying = Math.max(1, (daysInMonth - moveInDay) + 1);
    const proratedRent = Math.round(dailyRate * daysStaying);

    return {
        rentAmount: proratedRent,
        isProrated: true,
        daysStaying,
        daysInMonth,
        moveInDay,
        dailyRate,
    };
}

/**
 * Checks whether a bill month is exempt from late payment penalties
 * because the tenant moved in on the 6th or later of that month.
 * Strictly applies only to the move-in / admission month.
 */
export function isExemptFromMoveInPenalty(billMonth: string, moveInDate?: string | null): boolean {
    if (!moveInDate || !moveInDate.includes('-')) return false;
    const moveInMonth = moveInDate.slice(0, 7);
    if (billMonth !== moveInMonth) return false; // Strictly only the move-in month is exempt
    const parts = moveInDate.split('-');
    const moveInDay = parseInt(parts[2], 10);
    return !isNaN(moveInDay) && moveInDay >= 6; // Admitted on 6th onwards -> EXEMPT from penalty!
}

export interface AddTenantChargeParams {
    tenantId: number;
    amount: number;
    type: string;        // 'Water' | 'Electricity' | 'Garbage' | 'Repairs' | 'Roommate' | 'Balance Adjustment' | 'Credit' | 'Other'
    month?: string;      // 'YYYY-MM'
    description?: string;
    recordedBy?: string;
    mode?: 'add' | 'set';
    targetBalance?: number;
    allocationStrategy?: 'fifo' | 'month_first';
}

export async function addTenantCharge({
    tenantId,
    amount,
    type,
    month,
    description = '',
    recordedBy = 'Admin',
    mode = 'add',
    targetBalance,
    allocationStrategy,
}: AddTenantChargeParams): Promise<{ success: boolean; newBalance: number; appliedDelta?: number; billId?: number; message: string }> {
    const hasTarget = mode === 'set' && targetBalance !== undefined && !isNaN(targetBalance);
    if (!tenantId || (!hasTarget && (!amount || isNaN(amount) || amount === 0))) {
        throw new Error('A valid tenant and non-zero amount are required.');
    }

    // Client-side execution routes through secure server API
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/billing/charge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tenantId, amount, type, month, description, recordedBy, mode, targetBalance, allocationStrategy }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to apply charge');
        }
        const json = await res.json();
        invalidateCache('unpaid');
        invalidateCache('payments');
        invalidateCache('tenants');
        invalidateCache('billing');
        invalidateCache('stats');
        return json;
    }

    const nowEat = getNairobiNow();
    const chargeMonth = month || eatMonthStr(nowEat);
    const cleanDesc = description.trim() || type;
    const signedAmt = amount >= 0 ? `+${amount}` : `${amount}`;
    const adjTag = `[ADJUSTMENT: ${signedAmt} | ${type}: ${cleanDesc} | ${chargeMonth}]`;

    // 1. Fetch current tenant using supabaseAdmin
    const { data: tenant, error: tErr } = await supabaseAdmin
        .from('arms_tenants')
        .select('tenant_id, tenant_name, unit_id, location_id, balance, notes, monthly_rent')
        .eq('tenant_id', tenantId)
        .single();
    if (tErr || !tenant) throw new Error(tErr?.message || 'Tenant not found');

    const prevBalance = Number(tenant.balance || 0);
    const newBalance = Math.round((prevBalance + amount) * 100) / 100;
    const existingNotes = tenant.notes ? tenant.notes.trim() : '';
    const updatedNotes = existingNotes ? `${existingNotes} ${adjTag}` : adjTag;

    // 2. Update tenant row
    const { error: tUpErr } = await supabase
        .from('arms_tenants')
        .update({
            balance: newBalance,
            notes: updatedNotes,
            updated_at: new Date().toISOString()
        })
        .eq('tenant_id', tenantId);
    if (tUpErr) throw tUpErr;

    // 3. Update or create bill in arms_billing for that month
    const { data: existingBill } = await supabase
        .from('arms_billing')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('billing_month', chargeMonth)
        .maybeSingle();

    let billId: number | undefined;

    if (existingBill) {
        billId = existingBill.billing_id;
        const currentRent = Number(existingBill.rent_amount || 0);
        const currentPaid = Number(existingBill.amount_paid || 0);
        const currentBillBal = Number(existingBill.balance || 0);

        // Keep base rent_amount pristine so 10% late fee is strictly calculated on monthly rent
        const updatedBillBal = Math.max(0, currentBillBal + amount);
        const updatedStatus = updatedBillBal <= 0 ? 'Paid' : (currentPaid > 0 ? 'Partial' : 'Unpaid');
        const billNote = existingBill.notes
            ? `${existingBill.notes} | [${type}: +${amount} (${cleanDesc})]`
            : `[${type}: +${amount} (${cleanDesc})]`;

        const { error: bUpErr } = await supabase
            .from('arms_billing')
            .update({
                balance: updatedBillBal,
                status: updatedStatus,
                notes: billNote,
                updated_at: new Date().toISOString()
            })
            .eq('billing_id', billId);
        if (bUpErr) console.warn('Could not update bill row:', bUpErr.message);
    } else {
        const rentAmt = Number(tenant.monthly_rent || 0);
        const billBal = Math.max(0, amount);
        const billNote = `[${type}: +${amount} (${cleanDesc})]`;

        const { data: newBill, error: bInsErr } = await supabase
            .from('arms_billing')
            .insert({
                tenant_id: tenant.tenant_id,
                unit_id: tenant.unit_id,
                location_id: tenant.location_id,
                billing_month: chargeMonth,
                billing_date: new Date().toISOString().slice(0, 10),
                due_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
                rent_amount: rentAmt,
                amount_paid: 0,
                balance: billBal,
                status: 'Unpaid',
                notes: billNote,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .select('billing_id')
            .single();
        if (bInsErr) console.warn('Could not insert bill row:', bInsErr.message);
        if (newBill) billId = newBill.billing_id;
    }

    // 4. Invalidate caches
    invalidateCache('unpaid');
    invalidateCache('payments');
    invalidateCache('tenants');
    invalidateCache('billing');
    invalidateCache('stats');

    return {
        success: true,
        newBalance,
        billId,
        message: `Successfully applied ${amount >= 0 ? '+' : ''}KES ${amount.toLocaleString()} to ${tenant.tenant_name}. New balance is KES ${newBalance.toLocaleString()}.`
    };
}

export async function removeTenantAdjustment(
    tenantId: number,
    rawTag: string,
    resyncPenalties = true
): Promise<{ success: boolean; newBalance?: number; message?: string }> {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/adjustments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'revert_adjustment', tenantId, rawTag, resyncPenalties }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.error) {
            throw new Error(json.error || 'Failed to revert adjustment');
        }
        invalidateCache('unpaid');
        invalidateCache('payments');
        invalidateCache('tenants');
        invalidateCache('billing');
        invalidateCache('stats');
        return json;
    }

    const { data: tenant, error: tErr } = await supabaseAdmin
        .from('arms_tenants')
        .select('tenant_id, balance, notes')
        .eq('tenant_id', tenantId)
        .single();
    if (tErr || !tenant) throw new Error(tErr?.message || 'Tenant not found');

    const m = rawTag.match(/\[ADJUSTMENT:\s*([+-]*\d+(?:\.\d+)?)/i);
    const normalizedNum = m ? m[1].replace(/^\+-/, '-').replace(/^\+\+/, '+') : '0';
    const adjAmount = parseFloat(normalizedNum) || 0;
    const newNotes = (tenant.notes || '').replace(rawTag, '').replace(/\s{2,}/g, ' ').trim();
    const newBalance = Math.max(0, Math.round(((tenant.balance || 0) - adjAmount) * 100) / 100);

    const { error: upErr } = await supabaseAdmin
        .from('arms_tenants')
        .update({
            balance: newBalance,
            notes: newNotes || null,
            updated_at: new Date().toISOString()
        })
        .eq('tenant_id', tenantId);
    if (upErr) throw upErr;

    invalidateCache('unpaid');
    invalidateCache('payments');
    invalidateCache('tenants');
    invalidateCache('billing');
    invalidateCache('stats');
    return { success: true, newBalance };
}

// ==================== REPAIR VACATION BILLS ====================
export async function repairVacationBills(): Promise<{ fixed: number; errors: string[] }> {
    const { data: vacTenants } = await supabase
        .from('arms_tenants').select('tenant_id, monthly_rent')
        .eq('is_on_vacation', true).eq('status', 'Active');
    if (!vacTenants?.length) return { fixed: 0, errors: [] };

    let fixed = 0;
    const errors: string[] = [];

    for (const tenant of vacTenants) {
        const halfRent = Math.round((tenant.monthly_rent || 0) * 0.5 * 100) / 100;
        const fullRent = tenant.monthly_rent || 0;

        // Get all bills for this tenant in vacation months that still have full rent
        const { data: bills } = await supabase
            .from('arms_billing').select('*')
            .eq('tenant_id', tenant.tenant_id);

        for (const bill of (bills || [])) {
            const mm = (bill.billing_month || '').slice(5, 7);
            if (!['05', '06', '07', '08'].includes(mm)) continue;
            // Only fix if rent_amount equals full rent (i.e., wasn't already corrected)
            if (Math.abs((bill.rent_amount || 0) - fullRent) < 1) {
                const newBalance = Math.max(0, halfRent - (bill.amount_paid || 0));
                const newStatus = newBalance <= 0 ? 'Paid' : (bill.amount_paid || 0) > 0 ? 'Partial' : 'Unpaid';
                const { error } = await supabase.from('arms_billing').update({
                    rent_amount: halfRent,
                    balance: newBalance,
                    status: newStatus,
                    notes: 'Vacation half-rent (corrected)',
                }).eq('billing_id', bill.billing_id);
                if (error) errors.push(`Bill ${bill.billing_id}: ${error.message}`);
                else fixed++;
            }
        }

        // Recalculate tenant balance from all unpaid bills
        const { data: allBills } = await supabase
            .from('arms_billing').select('balance')
            .eq('tenant_id', tenant.tenant_id).gt('balance', 0);
        const newTotal = (allBills || []).reduce((s, b) => s + (b.balance || 0), 0);
        await supabase.from('arms_tenants').update({
            balance: Math.round(newTotal * 100) / 100,
            updated_at: new Date().toISOString(),
        }).eq('tenant_id', tenant.tenant_id);
    }

    return { fixed, errors };
}

// ==================== TENANT UNITS (Multi-Room) ====================
export async function getTenantUnits(tenantId: number) {
    const { data, error } = await supabase
        .from('arms_tenant_units')
        .select('*, arms_units(unit_name, unit_type, monthly_rent)')
        .eq('tenant_id', tenantId)
        .order('is_primary', { ascending: false });
    if (error) return []; // Table might not exist yet
    return data || [];
}

export async function getAllTenantUnits(tenantIds?: number[]) {
    let query = supabase
        .from('arms_tenant_units')
        .select('*, arms_units(unit_name, unit_type, monthly_rent)')
        .order('is_primary', { ascending: false });
    if (tenantIds && tenantIds.length > 0) {
        query = query.in('tenant_id', tenantIds);
    }
    const { data, error } = await query;
    if (error) return []; // Graceful fallback if table doesn't exist
    return data || [];
}

export async function saveTenantUnits(
    tenantId: number,
    units: { unit_id: number; is_primary: boolean; custom_rent: number }[]
) {
    // Get current units to handle occupancy status changes
    const { data: currentUnits } = await supabase
        .from('arms_tenant_units')
        .select('unit_id')
        .eq('tenant_id', tenantId);

    const currentUnitIds = new Set((currentUnits || []).map(u => u.unit_id));
    const newUnitIds = new Set(units.map(u => u.unit_id));

    // Units being removed → set to Vacant
    for (const cuid of Array.from(currentUnitIds)) {
        if (!newUnitIds.has(cuid)) {
            await supabase.from('arms_units')
                .update({ status: 'Vacant', updated_at: new Date().toISOString() })
                .eq('unit_id', cuid);
        }
    }

    // Delete all existing for this tenant
    await supabase.from('arms_tenant_units').delete().eq('tenant_id', tenantId);

    if (units.length === 0) return;

    // Insert new
    const rows = units.map(u => ({
        tenant_id: tenantId,
        unit_id: u.unit_id,
        is_primary: u.is_primary,
        custom_rent: u.custom_rent,
    }));

    const { error } = await supabase.from('arms_tenant_units').insert(rows);
    if (error) console.error('saveTenantUnits error:', error);

    // Mark all new units as Occupied
    for (const u of units) {
        if (!currentUnitIds.has(u.unit_id)) {
            await supabase.from('arms_units')
                .update({ status: 'Occupied', updated_at: new Date().toISOString() })
                .eq('unit_id', u.unit_id);
        }
    }
}

// ==================== TENANTS ====================
export async function getTenants(locationId?: number, forceRefresh = false) {
    const key = `tenants:${locationId ?? 'all'}`;
    return fetchWithCache(key, 20000, async () => {
        let query = supabase.from('arms_tenants').select('*, arms_units(unit_name, monthly_rent), arms_locations(location_name)').order('tenant_name');
        if (locationId) query = query.eq('location_id', locationId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    }, forceRefresh);
}

export async function getTenantById(id: number) {
    const { data, error } = await supabase.from('arms_tenants').select('*, arms_units(unit_name, monthly_rent), arms_locations(location_name)').eq('tenant_id', id).single();
    if (error) throw error;
    return data;
}

export async function addTenant(tenant: {
    tenant_name: string; phone?: string; email?: string; id_number?: string;
    unit_id: number; location_id: number; monthly_rent: number;
    deposit_paid?: number; move_in_date?: string; billing_start_month?: string;
    notes?: string; emergency_contact?: string; emergency_phone?: string;
    password_hash?: string; mobile_pin?: string;
    is_on_vacation?: boolean; initial_payment?: number;
    additional_units?: { unit_id: number; rent: number }[];
}) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/tenants/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create', tenant }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to add tenant');
        }
        const json = await res.json();
        invalidateCache('tenants');
        invalidateCache('units');
        invalidateCache('unpaid');
        invalidateCache('stats');
        return json.tenant;
    }

    const initialPayment = tenant.initial_payment || 0;
    const isOnVacation = tenant.is_on_vacation || false;
    const additionalUnits = tenant.additional_units || [];
    // Remove non-DB fields before insert
    const { initial_payment: _ip, additional_units: _au, location_name: _ln, ...tenantData } = tenant as any;

    const { data, error } = await supabaseAdmin.from('arms_tenants').insert([{
        ...tenantData,
        monthly_rent: tenant.monthly_rent,
        status: 'Active',
        balance: 0,
        is_on_vacation: isOnVacation,
    }]).select().single();
    if (error) throw error;
    await supabaseAdmin.from('arms_units').update({ status: 'Occupied' }).eq('unit_id', tenant.unit_id);

    // Save multi-room assignments to arms_tenant_units
    const primaryRent = additionalUnits.length > 0
        ? tenant.monthly_rent - additionalUnits.reduce((s, u) => s + (u.rent || 0), 0)
        : tenant.monthly_rent;
    const allUnitAssignments = [
        { unit_id: tenant.unit_id, is_primary: true, custom_rent: primaryRent },
        ...additionalUnits.map(u => ({ unit_id: u.unit_id, is_primary: false, custom_rent: u.rent })),
    ];
    try {
        await saveTenantUnits(data.tenant_id, allUnitAssignments);
    } catch (e) {
        console.error('Failed to save tenant units (table may not exist yet):', e);
    }

    // Mark additional units as Occupied
    for (const au of additionalUnits) {
        await supabase.from('arms_units').update({ status: 'Occupied' }).eq('unit_id', au.unit_id);
    }

    // Use billing_start_month if provided, otherwise fall back to move_in_date
    const rawMoveIn = tenant.billing_start_month || tenant.move_in_date;
    const monthlyRent = tenant.monthly_rent || 0;

    if (rawMoveIn && monthlyRent > 0) {
        const nowLocal = new Date();
        const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
        const earliestMonth = rawMoveIn.slice(0, 7);
        const billsToCreate: any[] = [];
        let totalBalance = 0;

        // Integer month arithmetic — avoids UTC timezone shift from new Date('YYYY-MM-DD')
        let [sy, sm] = earliestMonth.split('-').map(Number);
        const [ey, em] = [nowLocal.getFullYear(), nowLocal.getMonth() + 1];

        while (sy < ey || (sy === ey && sm <= em)) {
            const curM = `${sy}-${String(sm).padStart(2, '0')}`;
            const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curM);
            const effectiveRent = getEffectiveRent(nominalRent, curM, isOnVacation);
            const moveInDateActual = tenant.move_in_date || (rawMoveIn.length === 10 ? rawMoveIn : `${rawMoveIn}-01`);
            const proration = calculateMoveInProratedRent(effectiveRent, curM, moveInDateActual);
            const billRent = proration.rentAmount;

            let billNotes: string | null = null;
            if (proration.isProrated) {
                billNotes = `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})`;
            }
            if (isOnVacation && isVacationMonth(curM)) {
                billNotes = billNotes ? `${billNotes} | Vacation half-rent (50%)` : 'Vacation half-rent (50%)';
            }

            billsToCreate.push({
                tenant_id: data.tenant_id,
                location_id: tenant.location_id,
                unit_id: tenant.unit_id,
                billing_month: curM,
                billing_date: `${curM}-01`,
                due_date: `${curM}-05`,
                rent_amount: billRent,
                amount_paid: 0,
                balance: billRent,
                status: 'Unpaid',
                notes: billNotes,
            });
            totalBalance += billRent;
            sm++;
            if (sm > 12) { sm = 1; sy++; }
        }

        if (billsToCreate.length > 0) {
            await supabase.from('arms_billing').insert(billsToCreate);
            await supabase.from('arms_tenants').update({
                balance: Math.round(totalBalance * 100) / 100,
                updated_at: new Date().toISOString(),
            }).eq('tenant_id', data.tenant_id);

            // Auto-record initial move-in payment if provided
            if (initialPayment > 0) {
                // recordPayment handles FIFO allocation across bills and updates tenant balance
                await recordPayment({
                    tenant_id: data.tenant_id,
                    amount: initialPayment,
                    payment_method: 'Cash',
                    location_id: tenant.location_id,
                    recorded_by: 'Move-In Payment',
                    notes: `Move-in payment`,
                });
                // Return fresh balance after payment allocation
                const { data: freshT } = await supabase.from('arms_tenants').select('balance').eq('tenant_id', data.tenant_id).single();
                invalidateCache('tenants');
                invalidateCache('units');
                invalidateCache('unpaid');
                invalidateCache('stats');
                return { ...data, balance: freshT?.balance || 0 };
            }
            invalidateCache('tenants');
            invalidateCache('units');
            invalidateCache('unpaid');
            invalidateCache('stats');
            return { ...data, balance: Math.round(totalBalance * 100) / 100 };
        }
    }
    invalidateCache('tenants');
    invalidateCache('units');
    invalidateCache('unpaid');
    invalidateCache('stats');
    return data;
}

export async function updateTenant(id: number, updates: any) {
    // Strip fields that don't exist in arms_tenants to avoid schema cache errors
    const {
        initial_payment: _ip,
        location_name: _ln,
        additional_units: _au,
        unit_name: _un,
        arms_units: _arrU,
        arms_locations: _arrL,
        ...safeUpdates
    } = updates;

    if (typeof window !== 'undefined') {
        const res = await fetch('/api/tenants/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update', id, updates: safeUpdates }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update tenant');
        }
        const json = await res.json();
        invalidateCache('tenants');
        invalidateCache('units');
        invalidateCache('unpaid');
        invalidateCache('stats');
        return json.tenant;
    }

    // ── Fetch old tenant data before update ──
    const { data: oldTenant } = await supabase
        .from('arms_tenants')
        .select('unit_id, monthly_rent, location_id, is_on_vacation, notes, move_in_date')
        .eq('tenant_id', id)
        .single();

    // ── Handle room/unit change: update occupancy status ──
    if (safeUpdates.unit_id && oldTenant && oldTenant.unit_id !== safeUpdates.unit_id) {
        // Old unit → Vacant
        await supabase.from('arms_units')
            .update({ status: 'Vacant', updated_at: new Date().toISOString() })
            .eq('unit_id', oldTenant.unit_id);
        // New unit → Occupied
        await supabase.from('arms_units')
            .update({ status: 'Occupied', updated_at: new Date().toISOString() })
            .eq('unit_id', safeUpdates.unit_id);
    }

    const { data, error } = await supabase.from('arms_tenants').update({ ...safeUpdates, updated_at: new Date().toISOString() }).eq('tenant_id', id).select().single();
    if (error) throw error;

    // ── If monthly_rent or notes (comrades) changed, rebuild billing records ──
    const newRent = safeUpdates.monthly_rent;
    const oldRent = oldTenant?.monthly_rent;
    const notesChanged = safeUpdates.notes !== undefined && safeUpdates.notes !== oldTenant?.notes;
    const rentChanged = newRent !== undefined && oldTenant && newRent !== oldRent;

    if (rentChanged || notesChanged) {
        try {
            const nowLocal = new Date();
            const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
            const isOnVacation = safeUpdates.is_on_vacation ?? oldTenant?.is_on_vacation ?? false;
            const locationId = safeUpdates.location_id || oldTenant?.location_id;
            const unitId = safeUpdates.unit_id || oldTenant?.unit_id;
            const currentRent = newRent ?? oldRent ?? 0;

            const activeNotes = safeUpdates.notes !== undefined ? safeUpdates.notes : oldTenant?.notes;
            const comrades = parseComradesFromNotes(activeNotes);
            const totalComradeSurcharge = comrades.reduce((s, c) => s + (c.amount || 0), 0);
            const baseRent = Math.max(0, currentRent - totalComradeSurcharge);

            // Fetch ALL unpaid bills for this tenant
            const { data: unpaidBills } = await supabase
                .from('arms_billing')
                .select('billing_id, billing_month, rent_amount, amount_paid, balance, status')
                .eq('tenant_id', id)
                .neq('status', 'Paid')
                .order('billing_month', { ascending: true });

            const moveInDateActual = safeUpdates.move_in_date || oldTenant?.move_in_date;

            if (unpaidBills && unpaidBills.length > 0) {
                await Promise.all(unpaidBills.map((bill: any) => {
                    const nominalRent = getTenantMonthlyRentForMonth(currentRent, activeNotes, bill.billing_month);
                    const effectiveRent = getEffectiveRent(nominalRent, bill.billing_month, isOnVacation);
                    const proration = calculateMoveInProratedRent(effectiveRent, bill.billing_month, moveInDateActual);
                    const billRent = proration.rentAmount;
                    const isExemptPenalty = isExemptFromMoveInPenalty(bill.billing_month, moveInDateActual);
                    const newBalance = Math.max(0, Math.round((billRent - (bill.amount_paid || 0)) * 100) / 100);
                    const newStatus = newBalance <= 0 ? 'Paid' : (bill.amount_paid || 0) > 0 ? 'Partial' : 'Unpaid';
                    let notes = bill.notes || '';
                    if (proration.isProrated) {
                        notes = `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})`;
                    }
                    return supabase.from('arms_billing').update({
                        rent_amount: billRent,
                        balance: newBalance,
                        status: newStatus,
                        due_date: isExemptPenalty ? moveInDateActual : `${bill.billing_month}-05`,
                        notes,
                        updated_at: new Date().toISOString(),
                    }).eq('billing_id', bill.billing_id);
                }));
            } else {
                // No bill for current month yet — create it
                const nominalRent = getTenantMonthlyRentForMonth(currentRent, activeNotes, currentMonth);
                const effectiveRent = getEffectiveRent(nominalRent, currentMonth, isOnVacation);
                const proration = calculateMoveInProratedRent(effectiveRent, currentMonth, moveInDateActual);
                const isExemptPenalty = isExemptFromMoveInPenalty(currentMonth, moveInDateActual);
                await supabase.from('arms_billing').insert([{
                    tenant_id: id,
                    location_id: locationId,
                    unit_id: unitId,
                    billing_month: currentMonth,
                    billing_date: `${currentMonth}-01`,
                    due_date: isExemptPenalty ? moveInDateActual : `${currentMonth}-05`,
                    rent_amount: proration.rentAmount,
                    amount_paid: 0,
                    balance: proration.rentAmount,
                    status: 'Unpaid',
                    notes: proration.isProrated ? `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})` : null,
                }]);
            }

            // Exemption: Clean up any penalty for move-in month if admitted 6th onwards
            if (moveInDateActual && isExemptFromMoveInPenalty(moveInDateActual.slice(0, 7), moveInDateActual)) {
                await supabase.from('arms_penalties').delete().eq('tenant_id', id).eq('billing_month', moveInDateActual.slice(0, 7));
            }

            // Recalculate Active penalties to reflect updated tenant effective rent (10% flat, preserving comrades/vacation)
            const { data: activePens } = await supabase
                .from('arms_penalties')
                .select('penalty_id, billing_id, billing_month, amount')
                .eq('tenant_id', id)
                .eq('status', 'Active');
            for (const pen of (activePens || [])) {
                const nominalRent = getTenantMonthlyRentForMonth(currentRent, activeNotes, pen.billing_month);
                const effectiveRent = getEffectiveRent(nominalRent, pen.billing_month, isOnVacation);
                const proration = calculateMoveInProratedRent(effectiveRent, pen.billing_month, moveInDateActual);
                const newPenAmt = Math.round(proration.rentAmount * 0.10);
                if (newPenAmt > 0 && newPenAmt !== Number(pen.amount)) {
                    await supabase.from('arms_penalties')
                        .update({ amount: newPenAmt, updated_at: new Date().toISOString() })
                        .eq('penalty_id', pen.penalty_id);
                }
            }

            // Recalculate total balance from all unpaid bills and excess payment credit
            const { data: allBills } = await supabase
                .from('arms_billing')
                .select('balance')
                .eq('tenant_id', id)
                .gt('balance', 0);
            const unpaidRent = (allBills || []).reduce((s: number, b: any) => s + (b.balance || 0), 0);

            let totalBalance = unpaidRent;
            if (unpaidRent === 0) {
                const { data: allTenantPayments } = await supabase.from('arms_payments').select('amount').eq('tenant_id', id);
                const { data: allBilled } = await supabase.from('arms_billing').select('rent_amount').eq('tenant_id', id);
                const totalPaid = (allTenantPayments || []).reduce((s: number, p: any) => s + (p.amount || 0), 0);
                const totalBilled = (allBilled || []).reduce((s: number, b: any) => s + (b.rent_amount || 0), 0);
                const credit = Math.max(0, Math.round((totalPaid - totalBilled) * 100) / 100);
                totalBalance = credit > 0 ? -credit : 0;
            }

            await supabase.from('arms_tenants').update({
                balance: Math.round(totalBalance * 100) / 100,
                updated_at: new Date().toISOString(),
            }).eq('tenant_id', id);
        } catch (e) {
            console.error('updateTenant: failed to rebuild billing after rent change:', e);
        }
    }

    invalidateCache('tenants');
    invalidateCache('units');
    invalidateCache('unpaid');
    invalidateCache('stats');
    return data;
}

// Fetch the move-in payment record for a tenant (recorded at registration)
export async function getMoveInPayment(tenantId: number): Promise<{ payment_id: number; amount: number } | null> {
    const { data, error } = await supabase
        .from('arms_payments')
        .select('payment_id, amount')
        .eq('tenant_id', tenantId)
        .eq('recorded_by', 'Move-In Payment')
        .order('payment_id', { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) return null;
    return data || null;
}

// Update the move-in payment amount for a tenant.
// Also handles move-in date changes: removes bills before new move-in, creates missing bills,
// then re-runs full FIFO allocation across all payments.
export async function updateMoveInPayment(tenantId: number, newAmount: number, locationId: number): Promise<void> {
    if (typeof window !== 'undefined') {
        await callPaymentManageApi({ action: 'update_move_in_payment', tenantId, newAmount, locationId });
        return;
    }
    const existing = await getMoveInPayment(tenantId);

    if (existing) {
        if (newAmount <= 0) {
            // Remove the payment record entirely — reverse its effect
            await supabaseAdmin.from('arms_payments').delete().eq('payment_id', existing.payment_id);
        } else {
            // Update the amount on the record
            await supabaseAdmin.from('arms_payments').update({
                amount: newAmount,
                notes: 'Move-in payment (updated)',
            }).eq('payment_id', existing.payment_id);
        }
    } else if (newAmount > 0) {
        // No prior move-in payment — create one now
        await supabaseAdmin.from('arms_payments').insert([{
            tenant_id: tenantId,
            location_id: locationId,
            amount: newAmount,
            payment_method: 'Cash',
            recorded_by: 'Move-In Payment',
            notes: 'Move-in payment',
            payment_date: new Date().toISOString(),
        }]);
    }

    // ── Read tenant's current data (move_in_date may have just been updated) ──
    const { data: tenant, error: tenantErr } = await supabase
        .from('arms_tenants')
        .select('*')
        .eq('tenant_id', tenantId)
        .single();

    if (tenantErr || !tenant) {
        console.error('updateMoveInPayment: could not read tenant', tenantErr);
        return;
    }

    const monthlyRent = tenant.monthly_rent || 0;
    // billing_start_month is the authoritative billing start; fall back to move_in_date
    const moveInDate = tenant.billing_start_month || tenant.move_in_date;
    const tenantOnVacation = tenant.is_on_vacation || false;
    const nowLocal = new Date();
    const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
    const moveInMonth = moveInDate ? moveInDate.slice(0, 7) : currentMonth;

    // ── Step 1: Delete billing records for months BEFORE the move-in month ──
    // These shouldn't exist since tenant wasn't here yet
    const { data: oldBills } = await supabase
        .from('arms_billing')
        .select('billing_id, billing_month')
        .eq('tenant_id', tenantId)
        .lt('billing_month', moveInMonth);

    if (oldBills && oldBills.length > 0) {
        const oldIds = oldBills.map(b => b.billing_id);
        await supabase.from('arms_billing').delete().in('billing_id', oldIds);
    }

    // ── Step 2: Ensure billing records exist from move-in month to current month ──
    const { data: existingBills } = await supabase
        .from('arms_billing')
        .select('billing_month')
        .eq('tenant_id', tenantId);
    const existingMonths = new Set((existingBills || []).map((b: any) => b.billing_month));

    const billsToCreate: any[] = [];
    if (monthlyRent > 0 && moveInMonth <= currentMonth) {
        let [sy, sm] = moveInMonth.split('-').map(Number);
        const [ey, em] = [nowLocal.getFullYear(), nowLocal.getMonth() + 1];

        while (sy < ey || (sy === ey && sm <= em)) {
            const curM = `${sy}-${String(sm).padStart(2, '0')}`;
            if (!existingMonths.has(curM)) {
                const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curM);
                const effectiveRent = getEffectiveRent(nominalRent, curM, tenantOnVacation);
                const moveInDateActual = tenant.move_in_date || (moveInDate.length === 10 ? moveInDate : `${moveInDate}-01`);
                const proration = calculateMoveInProratedRent(effectiveRent, curM, moveInDateActual);
                const billRent = proration.rentAmount;
                const isExemptPenalty = isExemptFromMoveInPenalty(curM, moveInDateActual);

                let billNotes: string | null = null;
                if (proration.isProrated) {
                    billNotes = `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})`;
                }
                if (tenantOnVacation && isVacationMonth(curM)) {
                    billNotes = billNotes ? `${billNotes} | Vacation half-rent (50%)` : 'Vacation half-rent (50%)';
                }

                billsToCreate.push({
                    tenant_id: tenantId,
                    location_id: tenant.location_id,
                    unit_id: tenant.unit_id,
                    billing_month: curM,
                    billing_date: `${curM}-01`,
                    due_date: isExemptPenalty ? moveInDateActual : `${curM}-05`,
                    rent_amount: billRent,
                    amount_paid: 0,
                    balance: billRent,
                    status: 'Unpaid',
                    notes: billNotes,
                });
            }
            sm++;
            if (sm > 12) { sm = 1; sy++; }
        }
    }

    if (billsToCreate.length > 0) {
        await supabase.from('arms_billing').insert(billsToCreate);
    }

    // If move-in bill already existed, ensure its rent_amount and due_date match proration
    const moveInDateActual = tenant.move_in_date || (moveInDate.length === 10 ? moveInDate : `${moveInDate}-01`);
    if (existingMonths.has(moveInMonth) && moveInDateActual) {
        const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, moveInMonth);
        const effectiveRent = getEffectiveRent(nominalRent, moveInMonth, tenantOnVacation);
        const proration = calculateMoveInProratedRent(effectiveRent, moveInMonth, moveInDateActual);
        const isExemptPenalty = isExemptFromMoveInPenalty(moveInMonth, moveInDateActual);

        let billNotes: string | null = null;
        if (proration.isProrated) {
            billNotes = `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})`;
        }
        if (tenantOnVacation && isVacationMonth(moveInMonth)) {
            billNotes = billNotes ? `${billNotes} | Vacation half-rent (50%)` : 'Vacation half-rent (50%)';
        }

        await supabase.from('arms_billing').update({
            rent_amount: proration.rentAmount,
            due_date: isExemptPenalty ? moveInDateActual : `${moveInMonth}-05`,
            notes: billNotes,
            updated_at: new Date().toISOString(),
        }).eq('tenant_id', tenantId).eq('billing_month', moveInMonth);
    }

    // ── Step 3: Reset ALL remaining bills to unpaid ──
    const { data: allBills } = await supabase
        .from('arms_billing')
        .select('billing_id, rent_amount')
        .eq('tenant_id', tenantId)
        .order('billing_date', { ascending: true });

    if (allBills && allBills.length > 0) {
        await Promise.all(allBills.map(b =>
            supabase.from('arms_billing').update({
                amount_paid: 0,
                balance: b.rent_amount,
                status: 'Unpaid',
                updated_at: new Date().toISOString(),
            }).eq('billing_id', b.billing_id)
        ));
    }

    // ── Step 4: Replay ALL payments in chronological FIFO order ──
    const { data: allPayments } = await supabase
        .from('arms_payments')
        .select('payment_id, amount')
        .eq('tenant_id', tenantId)
        .order('payment_date', { ascending: true });

    for (const pmt of (allPayments || [])) {
        let remaining = Math.round((pmt.amount || 0) * 100) / 100;
        if (remaining <= 0) continue;

        const { data: unpaidBills } = await supabase
            .from('arms_billing')
            .select('billing_id, rent_amount, amount_paid, balance')
            .eq('tenant_id', tenantId)
            .gt('balance', 0)
            .order('billing_date', { ascending: true });

        for (const bill of (unpaidBills || [])) {
            if (remaining <= 0) break;
            const allocAmount = Math.min(remaining, bill.balance);
            const newAmountPaid = Math.round(((bill.amount_paid || 0) + allocAmount) * 100) / 100;
            const newBalance = Math.max(0, Math.round((bill.rent_amount - newAmountPaid) * 100) / 100);
            const newStatus = newBalance <= 0 ? 'Paid' : newAmountPaid > 0 ? 'Partial' : 'Unpaid';
            await supabase.from('arms_billing').update({
                amount_paid: newAmountPaid,
                balance: newBalance,
                status: newStatus,
                updated_at: new Date().toISOString(),
            }).eq('billing_id', bill.billing_id);
            remaining = Math.round((remaining - allocAmount) * 100) / 100;
        }
    }

    // ── Step 5: Recalculate tenant balance from all unpaid bill balances ──
    const { data: remainingBills } = await supabase
        .from('arms_billing')
        .select('balance')
        .eq('tenant_id', tenantId)
        .gt('balance', 0);
    const newTenantBalance = Math.round(
        (remainingBills || []).reduce((s, b) => s + (b.balance || 0), 0) * 100
    ) / 100;
    await supabase.from('arms_tenants').update({
        balance: newTenantBalance,
        updated_at: new Date().toISOString(),
    }).eq('tenant_id', tenantId);

    // If move-in day is 6th onwards, guarantee exemption from penalty on move-in month
    if (moveInDateActual && isExemptFromMoveInPenalty(moveInMonth, moveInDateActual)) {
        await supabase.from('arms_penalties').delete().eq('tenant_id', tenantId).eq('billing_month', moveInMonth);
    }
}

export async function deactivateTenant(id: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/tenants/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'vacate', id }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to deactivate tenant');
        }
        invalidateCache('tenants');
        invalidateCache('units');
        invalidateCache('unpaid');
        invalidateCache('stats');
        return;
    }

    // Safely fetch tenant (may fail if related table has issues)
    let tenant: any = null;
    try {
        tenant = await getTenantById(id);
    } catch (e) {
        console.warn('getTenantById failed (continuing with deactivate):', e);
        // Fall back: query without the join so we still get unit_id
        const { data } = await supabase.from('arms_tenants').select('tenant_id, unit_id').eq('tenant_id', id).single();
        tenant = data;
    }
    // Vacate primary unit
    if (tenant?.unit_id) {
        await supabase.from('arms_units').update({ status: 'Vacant' }).eq('unit_id', tenant.unit_id);
    }
    // Vacate ALL additional units from arms_tenant_units
    try {
        const tenantUnits = await getTenantUnits(id);
        for (const tu of tenantUnits) {
            await supabase.from('arms_units')
                .update({ status: 'Vacant', updated_at: new Date().toISOString() })
                .eq('unit_id', tu.unit_id);
        }
        // Clean up junction table
        await supabase.from('arms_tenant_units').delete().eq('tenant_id', id);
    } catch (e) {
        console.error('Multi-room cleanup (table may not exist):', e);
    }
    const { error } = await supabase.from('arms_tenants').update({
        status: 'Inactive',
        move_out_date: new Date().toISOString().split('T')[0],
        mobile_pin: null,
        updated_at: new Date().toISOString(),
    }).eq('tenant_id', id);
    if (error) throw new Error(`Move-out failed: ${error.message} (code: ${error.code})`);
    invalidateCache('tenants');
    invalidateCache('units');
    invalidateCache('unpaid');
    invalidateCache('stats');
}

export async function deleteTenantPermanently(id: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/tenants/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to delete tenant');
        }
        invalidateCache('tenants');
        invalidateCache('units');
        invalidateCache('unpaid');
        invalidateCache('stats');
        return;
    }

    // 1. Vacate primary unit
    try {
        const { data: tenant } = await supabase.from('arms_tenants').select('tenant_id, unit_id').eq('tenant_id', id).single();
        if (tenant?.unit_id) {
            await supabase.from('arms_units').update({ status: 'Vacant', updated_at: new Date().toISOString() }).eq('unit_id', tenant.unit_id);
        }
    } catch (e) {
        console.warn('Error vacating primary unit:', e);
    }

    // 2. Vacate multi-room units & clean junction
    try {
        const tenantUnits = await getTenantUnits(id);
        for (const tu of tenantUnits) {
            await supabase.from('arms_units').update({ status: 'Vacant', updated_at: new Date().toISOString() }).eq('unit_id', tu.unit_id);
        }
        await supabase.from('arms_tenant_units').delete().eq('tenant_id', id);
    } catch (e) {
        console.warn('Error cleaning tenant units:', e);
    }

    // 3. Delete tenant record (if foreign keys block, deactivate safely)
    const { error } = await supabase.from('arms_tenants').delete().eq('tenant_id', id);
    if (error) {
        console.warn('Delete blocked by foreign key relations, deactivating instead:', error);
        return await deactivateTenant(id);
    }
    invalidateCache('tenants');
    invalidateCache('units');
    invalidateCache('unpaid');
    invalidateCache('stats');
}

// ==================== BILLING ====================
export async function getBilling(filters?: { locationId?: number; month?: string; status?: string; tenantId?: number }) {
    let query = supabase.from('arms_billing').select('*, arms_tenants(tenant_name, phone), arms_units(unit_name), arms_locations(location_name)').order('billing_date', { ascending: false });
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.month) query = query.eq('billing_month', filters.month);
    if (filters?.status) query = query.eq('status', filters.status);
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function generateMonthlyBills(month: string, locationId?: number): Promise<{
    bills: any[]; generated: number; skipped: number; catchUpMonths: number; errors: string[];
}> {
    let query = supabase.from('arms_tenants').select('*').eq('status', 'Active');
    if (locationId) query = query.eq('location_id', locationId);
    const { data: tenants, error } = await query;
    if (error) throw error;
    if (!tenants?.length) return { bills: [], generated: 0, skipped: 0, catchUpMonths: 0, errors: [] };

    const allBills: any[] = [];
    let skipped = 0, catchUpMonths = 0;
    const errors: string[] = [];

    for (const tenant of tenants) {
        try {
            const monthlyRent = tenant.monthly_rent || 0;
            if (monthlyRent <= 0) { skipped++; continue; }

            const moveInDate = tenant.move_in_date || tenant.created_at?.slice(0, 10);
            const earliestMonth = moveInDate ? moveInDate.slice(0, 7) : month;

            if (earliestMonth > month) { skipped++; continue; }

            const { data: existingBills } = await supabase
                .from('arms_billing').select('billing_month')
                .eq('tenant_id', tenant.tenant_id);
            const existingMonths = new Set((existingBills || []).map((b: any) => b.billing_month));

            const newBillsToInsert: any[] = [];
            let balanceIncrease = 0;

            const tenantOnVacation = tenant.is_on_vacation || false;

            // Integer month arithmetic — avoids UTC timezone shift from new Date('YYYY-MM-DD')
            let [sy, sm] = earliestMonth.split('-').map(Number);
            const [ey, em] = month.split('-').map(Number);

            while (sy < ey || (sy === ey && sm <= em)) {
                const curMonth = `${sy}-${String(sm).padStart(2, '0')}`;
                if (!existingMonths.has(curMonth)) {
                    const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curMonth);
                    const effectiveRent = getEffectiveRent(nominalRent, curMonth, tenantOnVacation);
                    newBillsToInsert.push({
                        tenant_id: tenant.tenant_id,
                        location_id: tenant.location_id,
                        unit_id: tenant.unit_id,
                        billing_month: curMonth,
                        billing_date: `${curMonth}-01`,
                        due_date: `${curMonth}-05`,
                        rent_amount: effectiveRent,
                        amount_paid: 0,
                        balance: effectiveRent,
                        status: 'Unpaid',
                        notes: tenantOnVacation && isVacationMonth(curMonth) ? 'Vacation half-rent' : null,
                    });
                    balanceIncrease += effectiveRent;
                    if (curMonth < month) catchUpMonths++;
                }
                sm++;
                if (sm > 12) { sm = 1; sy++; }
            }

            if (newBillsToInsert.length === 0) { skipped++; continue; }

            const { data: inserted, error: insertErr } = await supabase
                .from('arms_billing').insert(newBillsToInsert).select();
            if (insertErr) { errors.push(`${tenant.tenant_name}: ${insertErr.message}`); continue; }
            if (inserted) allBills.push(...inserted);

            // Re-run server FIFO replay if tenant had existing payments/credits so unallocated payments
            // and negative credits are applied automatically to newly generated bills
            let replayed = false;
            if (typeof window !== 'undefined') {
                try {
                    const replayRes = await fetch('/api/admin/replay-fifo', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ tenantId: tenant.tenant_id }),
                    });
                    if (replayRes.ok) replayed = true;
                } catch { /* fallback below */ }
            }

            if (!replayed) {
                const { data: freshTenant } = await supabase
                    .from('arms_tenants').select('balance').eq('tenant_id', tenant.tenant_id).single();
                const newBalance = Math.round(((freshTenant?.balance || 0) + balanceIncrease) * 100) / 100;
                await supabase.from('arms_tenants').update({
                    balance: newBalance,
                    updated_at: new Date().toISOString(),
                }).eq('tenant_id', tenant.tenant_id);
            }

        } catch (err: any) {
            errors.push(`${tenant.tenant_name}: ${err.message}`);
        }
    }

    invalidateCache('unpaid');
    invalidateCache('stats');
    invalidateCache('analytics');
    return { bills: allBills, generated: allBills.length, skipped, catchUpMonths, errors };
}

// ==================== ACCUMULATED ARREARS FOR TENANT ====================
export async function getAccumulatedArrearsForTenant(tenantId: number) {
    // Use local date parts — never toISOString() for month arithmetic (UTC shift bug)
    const nowLocal = new Date();
    const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;

    const { data: tenant, error: tenantErr } = await supabase
        .from('arms_tenants').select('monthly_rent, move_in_date, billing_start_month, created_at, balance, is_on_vacation, notes').eq('tenant_id', tenantId).single();
    if (tenantErr || !tenant) throw tenantErr || new Error('Tenant not found');

    const monthlyRent = Math.round((tenant.monthly_rent || 0) * 100) / 100;
    const rawMoveIn = (tenant as any).billing_start_month || tenant.move_in_date || tenant.created_at?.slice(0, 10);
    const earliestMonth = rawMoveIn ? rawMoveIn.slice(0, 7) : currentMonth;
    const tenantOnVacation = tenant.is_on_vacation || false;

    const { data: allBills, error: billsErr } = await supabase
        .from('arms_billing').select('*').eq('tenant_id', tenantId)
        .order('billing_date', { ascending: true });
    if (billsErr) throw billsErr;

    const billsByMonth = new Map<string, any>((allBills || []).map(b => [b.billing_month, b]));

    const resultBills: any[] = [];
    let arrearsTotal = 0;
    let currentMonthDue = 0;

    // Iterate months using integer arithmetic — no Date timezone issues
    let [sy, sm] = earliestMonth.split('-').map(Number);
    // Bill only up to current month
    let _nmy = nowLocal.getFullYear();
    let _nmm = nowLocal.getMonth() + 1;
    if (_nmm > 12) { _nmm = 1; _nmy++; }
    const [ey, em] = [_nmy, _nmm];

    while (sy < ey || (sy === ey && sm <= em)) {
        const curMonth = `${sy}-${String(sm).padStart(2, '0')}`;
        const bill = billsByMonth.get(curMonth);

        if (bill) {
            const balance = Math.round((bill.balance || 0) * 100) / 100;
            if (balance > 0) {
                resultBills.push({ ...bill, _virtual: false });
                if (curMonth < currentMonth) arrearsTotal += balance;
                else currentMonthDue += balance;
            }
        } else {
            const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curMonth);
            const effectiveRent = getEffectiveRent(nominalRent, curMonth, tenantOnVacation);
            if (effectiveRent > 0) {
                resultBills.push({
                    billing_id: null,
                    tenant_id: tenantId,
                    billing_month: curMonth,
                    billing_date: `${curMonth}-01`,
                    due_date: `${curMonth}-05`,
                    rent_amount: effectiveRent,
                    amount_paid: 0,
                    balance: effectiveRent,
                    status: 'Unbilled',
                    _virtual: true,
                });
                if (curMonth < currentMonth) arrearsTotal += effectiveRent;
                else currentMonthDue += effectiveRent;
            }
        }

        sm++;
        if (sm > 12) { sm = 1; sy++; }
    }

    // ── Adjust for unallocated payments (billing_id IS NULL) & unapplied advance credits ──
    const { data: tenantPmts } = await supabase
        .from('arms_payments')
        .select('amount, billing_id, notes')
        .eq('tenant_id', tenantId);

    const unallocNullSum = (tenantPmts || [])
        .filter((p: any) => p.billing_id === null)
        .reduce((sum: number, p: any) => {
            const penMatch = p.notes?.match(/\[PenaltyCleared:(\d+(?:\.\d+)?)\]/i);
            const pen = penMatch ? parseFloat(penMatch[1]) : 0;
            return sum + Math.max(0, (p.amount || 0) - pen);
        }, 0);

    const linkedCreditTagSum = (tenantPmts || [])
        .filter((p: any) => p.billing_id !== null)
        .reduce((sum: number, p: any) => {
            const crMatch = p.notes?.match(/\[Credit:(\d+(?:\.\d+)?)\]/i);
            return sum + (crMatch ? parseFloat(crMatch[1]) : 0);
        }, 0);

    const hasUnpaidRealBills = (allBills || []).some(b => (b.balance || 0) > 0);
    const dbNegCredit = !hasUnpaidRealBills && (tenant.balance || 0) < 0
        ? Math.abs(tenant.balance)
        : 0;

    let unalloc = Math.round((!hasUnpaidRealBills && dbNegCredit > 0
        ? Math.max(dbNegCredit, unallocNullSum)
        : unallocNullSum + linkedCreditTagSum) * 100) / 100;

    if (unalloc > 0) {
        for (const b of resultBills) {
            if (unalloc <= 0) break;
            const reduce = Math.min(b.balance, unalloc);
            b.balance     = Math.round((b.balance - reduce) * 100) / 100;
            b.amount_paid = Math.round(((b.amount_paid || 0) + reduce) * 100) / 100;
            if (b.balance <= 0)        b.status = 'Paid';
            else if (b.amount_paid > 0) b.status = 'Partial';
            unalloc -= reduce;
        }
    }

    // Recompute totals after unallocated adjustment
    arrearsTotal    = 0;
    currentMonthDue = 0;
    const finalBills = resultBills.filter(b => b.balance > 0);
    for (const b of finalBills) {
        if (b.billing_month < currentMonth) arrearsTotal    += b.balance;
        else                                currentMonthDue += b.balance;
    }

    const totalDue = Math.round((arrearsTotal + currentMonthDue) * 100) / 100;
    const arrearsMonths = finalBills.filter(b => b.billing_month < currentMonth).map(b => b.billing_month);
    const hasVirtualBills = resultBills.some(b => b._virtual);
    const virtualMonths   = resultBills.filter(b => b._virtual).map(b => b.billing_month);

    return {
        bills: finalBills,
        arrearsTotal: Math.round(arrearsTotal * 100) / 100,
        currentMonthDue: Math.round(currentMonthDue * 100) / 100,
        totalDue,
        arrearsMonths,
        hasVirtualBills,
        virtualMonths,
    };
}

// ==================== PAYMENTS ====================
export async function getPayments(filters?: { locationId?: number; tenantId?: number; startDate?: string; endDate?: string; method?: string; limit?: number }, forceRefresh = false) {
    const key = `payments:${filters?.locationId ?? 'all'}:${filters?.tenantId ?? 'all'}:${filters?.method ?? 'all'}:${filters?.startDate ?? ''}:${filters?.endDate ?? ''}:${filters?.limit ?? ''}`;
    return fetchWithCache(key, 15000, async () => {
        let query = supabase.from('arms_payments')
            .select('*, arms_tenants(tenant_name, phone, monthly_rent, balance, id_number, arms_units(unit_name)), arms_locations(location_name), arms_billing(billing_month, balance, rent_amount, status)')
            .order('payment_date', { ascending: false });
        if (filters?.locationId) query = query.eq('location_id', filters.locationId);
        if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
        if (filters?.method) query = query.eq('payment_method', filters.method);
        if (filters?.startDate) query = query.gte('payment_date', filters.startDate);
        if (filters?.endDate) query = query.lte('payment_date', filters.endDate);
        if (filters?.limit) query = query.limit(filters.limit);
        const { data, error } = await query;
        if (error) throw error;
        return (data || []).map(p => ({
            ...p,
            arrears_paid: parseNoteTag(p.notes, 'ArrearsPaid'),
            current_rent_paid: parseNoteTag(p.notes, 'CurrentRentPaid'),
        }));
    }, forceRefresh);
}

function parseNoteTag(notes: string | null, tag: string): number {
    if (!notes) return 0;
    const m = notes.match(new RegExp(`\\[${tag}:(\\d+(?:\\.\\d+)?)\\]`));
    return m ? parseFloat(m[1]) : 0;
}

export async function recordPayment(payment: {
    tenant_id: number; amount: number; payment_method: string;
    mpesa_receipt?: string; mpesa_phone?: string; reference_no?: string;
    recorded_by?: string; notes?: string; location_id?: number;
}): Promise<any> {
    const paymentAmount = Math.round(payment.amount * 100) / 100;
    if (paymentAmount <= 0) throw new Error('Payment amount must be greater than zero');

    // Client-side execution routes through secure server API
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/payments/record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payment),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to record payment');
        }
        const data = await res.json();
        invalidateCache('unpaid');
        invalidateCache('payments');
        invalidateCache('tenants');
        invalidateCache('billing');
        invalidateCache('stats');
        return data.payment ? { ...data.payment, arrearsPaid: data.arrearsPaid, currentRentPaid: data.currentRentPaid } : data;
    }

    const { data: tenant, error: tenantErr } = await supabaseAdmin
        .from('arms_tenants').select('*').eq('tenant_id', payment.tenant_id).single();
    if (tenantErr || !tenant) throw new Error('Tenant not found');

    const nowLocal = new Date();
    const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;

    const moveInDate = tenant.billing_start_month || tenant.move_in_date || tenant.created_at?.slice(0, 10);
    const earliestMonth = moveInDate ? moveInDate.slice(0, 7) : currentMonth;

    const { data: existingBills } = await supabase
        .from('arms_billing').select('billing_month').eq('tenant_id', payment.tenant_id);
    const existingMonths = new Set((existingBills || []).map((b: any) => b.billing_month));

    const billsToCreate: any[] = [];
    let autoBalanceIncrease = 0;

    // Integer month arithmetic — avoids UTC timezone shift
    // Generate bills only up to current month
    let [sy2, sm2] = earliestMonth.split('-').map(Number);
    let _ny = nowLocal.getFullYear(), _nm = nowLocal.getMonth() + 1;
    if (_nm > 12) { _nm = 1; _ny++; }
    const [ey2, em2] = [_ny, _nm];
    while (sy2 < ey2 || (sy2 === ey2 && sm2 <= em2)) {
        const curM = `${sy2}-${String(sm2).padStart(2, '0')}`;
        if (!existingMonths.has(curM) && (tenant.monthly_rent || 0) > 0) {
            const nominalRent = getTenantMonthlyRentForMonth(tenant.monthly_rent, tenant.notes, curM);
            const effectiveRent = getEffectiveRent(nominalRent, curM, tenant.is_on_vacation || false);
            billsToCreate.push({
                tenant_id: payment.tenant_id,
                location_id: tenant.location_id,
                unit_id: tenant.unit_id,
                billing_month: curM, billing_date: `${curM}-01`, due_date: `${curM}-05`,
                rent_amount: effectiveRent, amount_paid: 0,
                balance: effectiveRent, status: 'Unpaid',
                notes: (tenant.is_on_vacation && isVacationMonth(curM)) ? 'Vacation half-rent' : null,
            });
            autoBalanceIncrease += effectiveRent;
        }
        sm2++;
        if (sm2 > 12) { sm2 = 1; sy2++; }
    }
    if (billsToCreate.length > 0) {
        await supabase.from('arms_billing').insert(billsToCreate);
        const { data: freshT } = await supabase.from('arms_tenants').select('balance').eq('tenant_id', payment.tenant_id).single();
        const updatedBal = Math.round(((freshT?.balance || 0) + autoBalanceIncrease) * 100) / 100;
        await supabase.from('arms_tenants').update({ balance: updatedBal, updated_at: new Date().toISOString() }).eq('tenant_id', payment.tenant_id);
    }

    const { data: bills, error: billsErr } = await supabase
        .from('arms_billing').select('*')
        .eq('tenant_id', payment.tenant_id)
        .gt('balance', 0)
        .order('billing_date', { ascending: true });
    if (billsErr) throw billsErr;

    let remaining = paymentAmount;
    let arrearsPaid = 0;
    let currentRentPaid = 0;
    let creditAmount = 0;

    interface Alloc {
        billingId: number; billing_month: string;
        amountAllocated: number;
        newAmountPaid: number; newBalance: number; newStatus: string;
        isArrear: boolean;
    }
    const allocations: Alloc[] = [];

    for (const bill of (bills || [])) {
        if (remaining <= 0) break;
        const billBalance = Math.round((bill.balance || 0) * 100) / 100;
        if (billBalance <= 0) continue;

        const allocAmount = Math.min(remaining, billBalance);
        const newAmountPaid = Math.round(((bill.amount_paid || 0) + allocAmount) * 100) / 100;
        const newBalance = Math.max(0, Math.round((billBalance - allocAmount) * 100) / 100);
        const newStatus: string = newBalance <= 0 ? 'Paid' : newAmountPaid > 0 ? 'Partial' : 'Unpaid';
        const isArrear = bill.billing_month < currentMonth;

        allocations.push({ billingId: bill.billing_id, billing_month: bill.billing_month, amountAllocated: allocAmount, newAmountPaid, newBalance, newStatus, isArrear });

        if (isArrear) arrearsPaid = Math.round((arrearsPaid + allocAmount) * 100) / 100;
        else currentRentPaid = Math.round((currentRentPaid + allocAmount) * 100) / 100;

        remaining = Math.round((remaining - allocAmount) * 100) / 100;
    }

    creditAmount = Math.round(remaining * 100) / 100;

    const nbMonths = allocations.length;
    const arrearsMonths = allocations.filter(a => a.isArrear).map(a => a.billing_month).join(',');
    const metaTags = [
        `[ArrearsPaid:${arrearsPaid}]`,
        `[CurrentRentPaid:${currentRentPaid}]`,
        nbMonths > 0 ? `[BillsCleared:${nbMonths}]` : '',
        arrearsMonths ? `[ArrearMonths:${arrearsMonths}]` : '',
        creditAmount > 0 ? `[Credit:${creditAmount}]` : '',
    ].filter(Boolean).join('');
    const finalNotes = payment.notes ? `${payment.notes} ${metaTags}` : metaTags;

    const { data: paymentRecord, error: payError } = await supabase
        .from('arms_payments').insert([{
            tenant_id: payment.tenant_id,
            billing_id: allocations.length > 0 ? allocations[0].billingId : null,
            location_id: payment.location_id || tenant.location_id,
            amount: paymentAmount,
            payment_method: payment.payment_method,
            mpesa_receipt: payment.mpesa_receipt || null,
            mpesa_phone: payment.mpesa_phone || null,
            reference_no: payment.reference_no || null,
            recorded_by: payment.recorded_by || null,
            notes: finalNotes,
            payment_date: new Date().toISOString(),
        }]).select().single();
    if (payError) throw payError;

    await Promise.all(
        allocations.map(alloc =>
            supabase.from('arms_billing').update({
                amount_paid: alloc.newAmountPaid,
                balance: alloc.newBalance,
                status: alloc.newStatus,
                updated_at: new Date().toISOString(),
            }).eq('billing_id', alloc.billingId)
        )
    );

    // ── Only mark penalties as Paid if payment EXCEEDED rent bills and covered penalties ──
    const rentPaidTotal = (allocations || []).reduce((s, a) => s + (a.amountAllocated || 0), 0);
    const excessForPenalties = Math.max(0, Math.round((paymentAmount - rentPaidTotal) * 100) / 100);
    if (excessForPenalties > 0) {
        await markPenaltiesPaid(payment.tenant_id, undefined, excessForPenalties).catch(() => {});
    }

    const { data: freshTenant } = await supabase
        .from('arms_tenants').select('balance').eq('tenant_id', payment.tenant_id).single();
    const latestBalance = Math.round(((freshTenant?.balance || 0)) * 100) / 100;
    const newTenantBalance = Math.max(0, Math.round((latestBalance - paymentAmount) * 100) / 100);
    await supabase.from('arms_tenants').update({
        balance: newTenantBalance,
        updated_at: new Date().toISOString(),
    }).eq('tenant_id', payment.tenant_id);

    invalidateCache('payments');
    invalidateCache('unpaid');
    invalidateCache('stats');
    invalidateCache('analytics');
    invalidateCache('netRevenue');
    invalidateCache('tenants');

    return {
        ...paymentRecord,
        arrearsPaid,
        currentRentPaid,
        creditAmount,
        billsCleared: allocations.filter(a => a.newStatus === 'Paid').length,
        arrearsMonthsCleared: allocations.filter(a => a.isArrear && a.newStatus === 'Paid').length,
        newTenantBalance,
        allocations,
    };
}

function invalidatePaymentCaches() {
    invalidateCache('payments');
    invalidateCache('unpaid');
    invalidateCache('stats');
    invalidateCache('analytics');
    invalidateCache('netRevenue');
    invalidateCache('tenants');
}

async function callPaymentManageApi(payload: Record<string, any>) {
    const res = await fetch('/api/payments/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(json.error || 'Payment operation failed');
    }
    invalidatePaymentCaches();
    return json;
}

// ==================== DELETE PAYMENT ====================
export async function deletePayment(paymentId: number) {
    if (typeof window !== 'undefined') {
        await callPaymentManageApi({ action: 'delete', paymentId });
        return;
    }
    const { data: payment, error } = await supabaseAdmin.from('arms_payments').select('*').eq('payment_id', paymentId).single();
    if (error || !payment) throw new Error('Payment not found');

    const { error: delErr } = await supabaseAdmin.from('arms_payments').delete().eq('payment_id', paymentId);
    if (delErr) throw delErr;

    const { data: bills } = await supabaseAdmin
        .from('arms_billing').select('*')
        .eq('tenant_id', payment.tenant_id)
        .order('billing_date', { ascending: true });
    const { data: remainingPayments } = await supabaseAdmin
        .from('arms_payments').select('amount, payment_date')
        .eq('tenant_id', payment.tenant_id)
        .order('payment_date', { ascending: true });

    const states = (bills || []).map((b: any) => ({
        billing_id: b.billing_id,
        rent_amount: Number(b.rent_amount) || 0,
        amount_paid: 0,
        balance: Math.max(0, Number(b.rent_amount) || 0),
        status: (Number(b.rent_amount) || 0) <= 0 ? 'Paid' : 'Unpaid',
    }));

    let totalPaid = 0;
    for (const pmt of (remainingPayments || [])) {
        let rem = Math.round((Number(pmt.amount) || 0) * 100) / 100;
        if (rem <= 0) continue;
        totalPaid = Math.round((totalPaid + rem) * 100) / 100;
        for (const b of states) {
            if (rem <= 0) break;
            if (b.balance <= 0) continue;
            const alloc = Math.min(rem, b.balance);
            b.amount_paid = Math.round((b.amount_paid + alloc) * 100) / 100;
            b.balance = Math.max(0, Math.round((b.rent_amount - b.amount_paid) * 100) / 100);
            b.status = b.balance <= 0 ? 'Paid' : b.amount_paid > 0 ? 'Partial' : 'Unpaid';
            rem = Math.round((rem - alloc) * 100) / 100;
        }
    }

    const nowIso = new Date().toISOString();
    await Promise.all(states.map(b =>
        supabaseAdmin.from('arms_billing').update({
            amount_paid: b.amount_paid,
            balance: b.balance,
            status: b.status,
            updated_at: nowIso,
        }).eq('billing_id', b.billing_id)
    ));

    const unpaidDebt = Math.round(states.reduce((s, b) => s + b.balance, 0) * 100) / 100;
    let newBal = unpaidDebt;
    if (unpaidDebt === 0) {
        const totalBilled = Math.round(states.reduce((s, b) => s + b.rent_amount, 0) * 100) / 100;
        const credit = Math.max(0, Math.round((totalPaid - totalBilled) * 100) / 100);
        newBal = credit > 0 ? -credit : 0;
    }
    await supabaseAdmin.from('arms_tenants').update({
        balance: newBal,
        updated_at: nowIso,
    }).eq('tenant_id', payment.tenant_id);

    invalidatePaymentCaches();
}

// ==================== UPDATE PAYMENT (notes only — legacy) ====================
export async function updatePaymentNotes(paymentId: number, updates: { reference_no?: string; notes?: string }) {
    if (typeof window !== 'undefined') {
        const res = await callPaymentManageApi({ action: 'update_notes', paymentId, updates });
        return res.payment;
    }
    const { data, error } = await supabaseAdmin.from('arms_payments').update(updates).eq('payment_id', paymentId).select().single();
    if (error) throw error;
    invalidatePaymentCaches();
    return data;
}

// ==================== UPDATE PAYMENT (FULL — reverses & re-applies FIFO) ====================
export async function updatePaymentFull(
    paymentId: number,
    updates: {
        amount: number;
        payment_method: string;
        payment_month: string; // YYYY-MM — used as the new notes [Month:] tag
        mpesa_receipt?: string;
        mpesa_phone?: string;
        reference_no?: string;
        notes?: string;
        recorded_by?: string;
    }
): Promise<any> {
    const newAmount = Math.round(updates.amount * 100) / 100;
    if (newAmount <= 0) throw new Error('Amount must be greater than zero');

    if (typeof window !== 'undefined') {
        const res = await callPaymentManageApi({ action: 'update_full', paymentId, updates });
        return res.payment;
    }

    // ── 1. Load the existing payment record ──────────────────────────────────
    const { data: oldPayment, error: loadErr } = await supabaseAdmin
        .from('arms_payments').select('*').eq('payment_id', paymentId).single();
    if (loadErr || !oldPayment) throw new Error('Payment not found');

    const tenantId: number = oldPayment.tenant_id;

    // ── 2. Load tenant ────────────────────────────────────────────────────────
    const { data: tenant, error: tenantErr } = await supabase
        .from('arms_tenants').select('*').eq('tenant_id', tenantId).single();
    if (tenantErr || !tenant) throw new Error('Tenant not found');

    // ── 3. Replay ALL payments for this tenant from scratch ───────────────────
    //    Strategy: reset all bills → replay every payment in date order (with new
    //    amount substituted for this paymentId).

    // 3a. Fetch all billing records for this tenant
    const { data: allBills, error: billsErr } = await supabase
        .from('arms_billing').select('*')
        .eq('tenant_id', tenantId)
        .order('billing_date', { ascending: true });
    if (billsErr) throw billsErr;

    // 3b. Reset all bills to unpaid state
    await Promise.all((allBills || []).map(b =>
        supabase.from('arms_billing').update({
            amount_paid: 0,
            balance: b.rent_amount,
            status: 'Unpaid',
            updated_at: new Date().toISOString(),
        }).eq('billing_id', b.billing_id)
    ));

    // 3c. Fetch all payments for this tenant in date order
    const { data: allPayments, error: pmtsErr } = await supabase
        .from('arms_payments').select('payment_id, amount, payment_date, notes')
        .eq('tenant_id', tenantId)
        .order('payment_date', { ascending: true });
    if (pmtsErr) throw pmtsErr;

    const nowLocal = new Date();
    const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;

    // Track what the edited payment allocates (for meta-tags)
    let editedArrearsPaid = 0;
    let editedCurrentRentPaid = 0;
    let editedCreditAmount = 0;

    // 3d. Replay each payment in order
    for (const pmt of (allPayments || [])) {
        const isEdited = pmt.payment_id === paymentId;
        const replayAmount = Math.round((isEdited ? newAmount : (pmt.amount || 0)) * 100) / 100;
        if (replayAmount <= 0) continue;

        // Fetch bills that still have balance > 0
        const { data: unpaidBills } = await supabase
            .from('arms_billing').select('*')
            .eq('tenant_id', tenantId).gt('balance', 0)
            .order('billing_date', { ascending: true });

        let remaining = replayAmount;
        let arrP = 0, currP = 0;

        for (const bill of (unpaidBills || [])) {
            if (remaining <= 0) break;
            const billBal = Math.round((bill.balance || 0) * 100) / 100;
            const allocAmount = Math.min(remaining, billBal);
            const newAmountPaid = Math.round(((bill.amount_paid || 0) + allocAmount) * 100) / 100;
            const newBalance = Math.max(0, Math.round((bill.rent_amount - newAmountPaid) * 100) / 100);
            const newStatus = newBalance <= 0 ? 'Paid' : newAmountPaid > 0 ? 'Partial' : 'Unpaid';
            const isArrear = bill.billing_month < currentMonth;

            await supabase.from('arms_billing').update({
                amount_paid: newAmountPaid,
                balance: newBalance,
                status: newStatus,
                updated_at: new Date().toISOString(),
            }).eq('billing_id', bill.billing_id);

            if (isEdited) {
                if (isArrear) arrP = Math.round((arrP + allocAmount) * 100) / 100;
                else currP = Math.round((currP + allocAmount) * 100) / 100;
            }
            remaining = Math.round((remaining - allocAmount) * 100) / 100;
        }

        if (isEdited) {
            editedArrearsPaid = arrP;
            editedCurrentRentPaid = currP;
            editedCreditAmount = Math.round(remaining * 100) / 100;
        }
    }

    // ── 4. Rebuild tenant balance from all unpaid bill balances ───────────────
    const { data: remainingBills } = await supabase
        .from('arms_billing').select('balance')
        .eq('tenant_id', tenantId).gt('balance', 0);
    const newTenantBalance = Math.round(
        (remainingBills || []).reduce((s, b) => s + (b.balance || 0), 0) * 100
    ) / 100;
    await supabase.from('arms_tenants').update({
        balance: newTenantBalance,
        updated_at: new Date().toISOString(),
    }).eq('tenant_id', tenantId);

    // ── 5. Build updated notes with meta-tags ─────────────────────────────────
    const cleanNotes = (updates.notes || '').replace(/\[Month:[^\]]+\]/g, '').replace(/\[Time:[^\]]+\]/g, '').replace(/\[ArrearsPaid:[^\]]+\]/g, '').replace(/\[CurrentRentPaid:[^\]]+\]/g, '').replace(/\[BillsCleared:[^\]]+\]/g, '').replace(/\[ArrearMonths:[^\]]+\]/g, '').replace(/\[Credit:[^\]]+\]/g, '').trim();
    const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const metaTags = [
        `[Month: ${updates.payment_month}]`,
        `[Time: ${timeStr}]`,
        `[ArrearsPaid:${editedArrearsPaid}]`,
        `[CurrentRentPaid:${editedCurrentRentPaid}]`,
        editedCreditAmount > 0 ? `[Credit:${editedCreditAmount}]` : '',
    ].filter(Boolean).join('');
    const finalNotes = cleanNotes ? `${metaTags} ${cleanNotes}` : metaTags;

    // ── 6. Persist the updated payment record ─────────────────────────────────
    const { data: updated, error: updateErr } = await supabase
        .from('arms_payments').update({
            amount: newAmount,
            payment_method: updates.payment_method,
            mpesa_receipt: updates.mpesa_receipt || null,
            mpesa_phone: updates.mpesa_phone || null,
            reference_no: updates.reference_no || null,
            notes: finalNotes,
            recorded_by: updates.recorded_by || oldPayment.recorded_by,
        }).eq('payment_id', paymentId).select().single();
    if (updateErr) throw updateErr;

    invalidateCache('payments');
    invalidateCache('unpaid');
    invalidateCache('stats');
    invalidateCache('analytics');
    invalidateCache('netRevenue');
    invalidateCache('tenants');

    return {
        ...updated,
        arrearsPaid: editedArrearsPaid,
        currentRentPaid: editedCurrentRentPaid,
        creditAmount: editedCreditAmount,
        newTenantBalance,
    };
}

// ==================== ARREARS PAYMENTS DETAIL ====================
export async function getArrearsPaymentsDetail(locationId?: number, forceRefresh = false) {
    const key = `arrearsDetail:${locationId ?? 'all'}`;
    return fetchWithCache(key, 20000, async () => {
        let query = supabase.from('arms_payments')
            .select('*, arms_tenants(tenant_name, phone, monthly_rent, balance, arms_units(unit_name)), arms_locations(location_name)')
            .ilike('notes', '%ArrearsPaid%')
            .order('payment_date', { ascending: false })
            .limit(100);
        if (locationId) query = query.eq('location_id', locationId);
        const { data, error } = await query;
        if (error) throw error;
        return (data || []).map(p => ({
            ...p,
            arrears_paid: parseNoteTag(p.notes, 'ArrearsPaid'),
            current_rent_paid: parseNoteTag(p.notes, 'CurrentRentPaid'),
        })).filter(p => p.arrears_paid > 0);
    }, forceRefresh);
}

// ==================== M-PESA C2B ====================
export async function getMpesaTransactions(matched?: boolean) {
    let query = supabase.from('arms_mpesa_transactions').select('*, arms_tenants(tenant_name, phone)').order('created_at', { ascending: false });
    if (matched !== undefined) query = query.eq('matched', matched);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function autoMatchMpesa(transactionId: number) {
    const { data: txn } = await supabase.from('arms_mpesa_transactions').select('*').eq('id', transactionId).single();
    if (!txn || txn.matched) return null;

    const phone = txn.msisdn?.replace(/^254/, '0');
    const { data: tenant } = await supabase.from('arms_tenants').select('*').eq('phone', phone).eq('status', 'Active').single();

    if (tenant) {
        const paymentRecord = await recordPayment({
            tenant_id: tenant.tenant_id,
            amount: txn.trans_amount,
            payment_method: 'M-Pesa',
            mpesa_receipt: txn.trans_id,
            mpesa_phone: phone,
            location_id: tenant.location_id,
            recorded_by: 'M-Pesa Auto',
            notes: `Auto-matched from M-Pesa: ${txn.first_name} ${txn.last_name}`
        });

        await supabase.from('arms_mpesa_transactions').update({
            matched: true,
            tenant_id: tenant.tenant_id,
            payment_id: paymentRecord.payment_id,
            matched_at: new Date().toISOString()
        }).eq('id', transactionId);

        return { tenant, paymentRecord };
    }
    return null;
}

export async function autoMatchAllUnmatched() {
    const { data: unmatched } = await supabase.from('arms_mpesa_transactions').select('*').eq('matched', false);
    if (!unmatched) return [];
    const results = [];
    for (const txn of unmatched) {
        const result = await autoMatchMpesa(txn.id);
        if (result) results.push(result);
    }
    return results;
}

// ==================== KCB BUNI STK PUSH ====================
export async function getKcbStkRequests(limit: number = 30) {
    try {
        const { data, error } = await supabase
            .from('arms_kcb_stk_requests')
            .select('*, arms_tenants(tenant_name, phone, arms_units(unit_name), arms_locations(location_name))')
            .order('created_at', { ascending: false })
            .limit(limit);
        if (!error && data) return data;
    } catch { /* fallback to flat query if foreign relations differ */ }

    try {
        const { data, error } = await supabase
            .from('arms_kcb_stk_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) throw error;
        return data || [];
    } catch (err: any) {
        console.error('getKcbStkRequests error:', err.message);
        return [];
    }
}

export async function getKcbBuniPayments(limit: number = 1000) {
    try {
        const { data, error } = await supabase
            .from('arms_payments')
            .select('*, arms_tenants(tenant_name, phone, id_number, monthly_rent, balance, arms_units(unit_name), arms_locations(location_name)), arms_locations(location_name), arms_billing(billing_month, balance, rent_amount, status)')
            .or('payment_method.eq.KCB Buni,payment_method.ilike.%KCB%,notes.ilike.%KCB%')
            .order('payment_date', { ascending: false })
            .limit(limit);
        if (!error && data) {
            return data.map((p: any) => ({
                ...p,
                is_verified: !!(p.notes && (p.notes.includes('[VerifiedBy:') || p.notes.includes('[Verified:true]'))),
                arrears_paid: parseNoteTag(p.notes, 'ArrearsPaid'),
                current_rent_paid: parseNoteTag(p.notes, 'CurrentRentPaid'),
            }));
        }
    } catch { /* fallback */ }

    try {
        const { data, error } = await supabase
            .from('arms_payments')
            .select('*, arms_tenants(tenant_name, phone), arms_locations(location_name)')
            .or('payment_method.eq.KCB Buni,payment_method.ilike.%KCB%,notes.ilike.%KCB%')
            .order('payment_date', { ascending: false })
            .limit(limit);
        if (error) throw error;
        return (data || []).map((p: any) => ({
            ...p,
            is_verified: !!(p.notes && (p.notes.includes('[VerifiedBy:') || p.notes.includes('[Verified:true]'))),
            arrears_paid: parseNoteTag(p.notes, 'ArrearsPaid'),
            current_rent_paid: parseNoteTag(p.notes, 'CurrentRentPaid'),
        }));
    } catch (err: any) {
        console.error('getKcbBuniPayments error:', err.message);
        return [];
    }
}

export async function markPaymentVerified(paymentId: number, verifiedBy: string = 'Manager') {
    try {
        if (typeof window !== 'undefined') {
            return await callPaymentManageApi({ action: 'mark_verified', paymentId, verifiedBy });
        }
        const { data: p } = await supabaseAdmin.from('arms_payments').select('notes').eq('payment_id', paymentId).single();
        const existingNotes = p?.notes || '';
        if (existingNotes.includes('[VerifiedBy:') || existingNotes.includes('[Verified:true]')) {
            return { success: true, notes: existingNotes };
        }
        const tag = ` [VerifiedBy:${verifiedBy}] [VerifiedAt:${new Date().toISOString()}]`;
        const updatedNotes = (existingNotes + tag).trim();
        const { data, error } = await supabaseAdmin.from('arms_payments').update({ notes: updatedNotes }).eq('payment_id', paymentId).select().single();
        if (error) throw error;
        invalidatePaymentCaches();
        return { success: true, data };
    } catch (err: any) {
        console.error('markPaymentVerified error:', err.message);
        return { success: false, error: err.message };
    }
}

// ==================== REPORTS ====================
export async function getTenantStatement(tenantId: number) {
    let penaltiesList: any[] = [];
    try {
        if (typeof window !== 'undefined') {
            const penRes = await fetch(`/api/penalties?tenantId=${tenantId}`).then(r => r.json()).catch(() => null);
            penaltiesList = penRes?.active_penalties || [];
        } else if (typeof supabaseAdmin !== 'undefined') {
            const { data } = await supabaseAdmin.from('arms_penalties')
                .select('*')
                .eq('tenant_id', tenantId)
                .order('penalty_date', { ascending: true });
            penaltiesList = data || [];
        }
    } catch {
        // non-fatal
    }

    const [tenant, bills, payments] = await Promise.all([
        getTenantById(tenantId),
        getBilling({ tenantId }),
        getPayments({ tenantId }),
    ]);
    return { tenant, bills, payments, penalties: penaltiesList };
}

// ==================== PREPAYMENTS & ADVANCE RENT ====================
export async function getPrepayments(locationId?: number | null) {
    try {
        const url = locationId ? `/api/prepayments?locationId=${locationId}` : '/api/prepayments';
        const res = await fetch(url);
        if (!res.ok) throw new Error('Failed to load prepayments data');
        const json = await res.json();
        return json;
    } catch (err: any) {
        console.error('getPrepayments error:', err);
        return {
            success: false,
            records: [],
            advanceBills: [],
            creditRecords: [],
            metrics: {
                totalPrepaymentSum: 0,
                totalAdvanceBillsAmount: 0,
                totalCreditAmount: 0,
                totalTenantsCount: 0,
                fullyPaidMonthsCount: 0,
                partialAdvanceCount: 0,
                decemberTotal: 0,
                decemberCount: 0,
                decemberFullyPaid: 0,
            },
        };
    }
}

export async function getTenantPrepaymentStatus(tenantId: number) {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const [cy, cm] = currentMonth.split('-').map(Number);
    const ny = cm === 12 ? cy + 1 : cy;
    const nm = cm === 12 ? 1 : cm + 1;
    const nextMonth = `${ny}-${String(nm).padStart(2, '0')}`;

    try {
        // Strictly future months (> currentMonth) count as Advance Rent Prepayment
        const { data: bills } = await supabase
            .from('arms_billing')
            .select('billing_id, tenant_id, billing_month, rent_amount, amount_paid, balance, status')
            .eq('tenant_id', tenantId)
            .gt('billing_month', currentMonth)
            .gt('amount_paid', 0)
            .order('billing_month', { ascending: true });

        const [{ data: tenant }, { data: curBills }] = await Promise.all([
            supabase
                .from('arms_tenants')
                .select('balance, monthly_rent, move_in_date, billing_start_month, is_on_vacation')
                .eq('tenant_id', tenantId)
                .single(),
            supabase
                .from('arms_billing')
                .select('billing_month, balance')
                .eq('tenant_id', tenantId)
                .lte('billing_month', currentMonth),
        ]);

        // Subtract any unbilled/unpaid debt up through currentMonth from negative credit so consumed current-month rent never reads as ahead
        let latestCredit = 0;
        if (tenant && tenant.balance !== null && Number(tenant.balance) < 0) {
            const realDebt = (curBills || []).reduce((s: number, b: any) => s + Math.max(0, Number(b.balance) || 0), 0);
            if (realDebt <= 0) {
                const billedSet = new Set((curBills || []).map((b: any) => b.billing_month));
                const rent = Number(tenant.monthly_rent) || 0;
                const rawStart = (tenant as any).billing_start_month || tenant.move_in_date;
                const startM = rawStart ? String(rawStart).slice(0, 7) : currentMonth;
                let unbilledSum = 0;
                if (rent > 0 && startM <= currentMonth) {
                    let [sy, sm] = startM.split('-').map(Number);
                    while (sy < cy || (sy === cy && sm <= cm)) {
                        const mStr = `${sy}-${String(sm).padStart(2, '0')}`;
                        if (!billedSet.has(mStr)) {
                            unbilledSum += getEffectiveRent(rent, mStr, Boolean(tenant.is_on_vacation));
                        }
                        sm++;
                        if (sm > 12) { sm = 1; sy++; }
                    }
                }
                latestCredit = Math.max(0, Math.abs(Number(tenant.balance)) - unbilledSum);
            }
        }

        const advanceSum = (bills || []).reduce((sum: number, b: any) => sum + (b.amount_paid || 0), 0);
        const totalAdvance = advanceSum + latestCredit;
        const advanceMonths = (bills || []).map((b: any) => ({
            month: b.billing_month,
            paid: b.amount_paid,
            balance: b.balance,
            status: b.status,
            rent: b.rent_amount,
        }));

        const nextBill = (bills || []).find((b: any) => b.billing_month === nextMonth);
        const nextMonthCovered = Boolean(nextBill && nextBill.status === 'Paid');

        return {
            hasAdvance: totalAdvance > 0,
            totalAdvance,
            advanceSum,
            latestCredit,
            advanceMonths,
            nextMonth,
            nextMonthCovered,
            nextMonthPaidAmount: nextBill?.amount_paid || 0,
            nextMonthRentAmount: nextBill?.rent_amount || 0,
            nextMonthBalance: nextBill?.balance || 0,
            isDecCovered: nextMonthCovered,
            decPaidAmount: nextBill?.amount_paid || 0,
            decRentAmount: nextBill?.rent_amount || 0,
            decBalance: nextBill?.balance || 0,
        };
    } catch {
        return {
            hasAdvance: false,
            totalAdvance: 0,
            advanceSum: 0,
            latestCredit: 0,
            advanceMonths: [],
            nextMonth,
            nextMonthCovered: false,
            nextMonthPaidAmount: 0,
            nextMonthRentAmount: 0,
            nextMonthBalance: 0,
            isDecCovered: false,
            decPaidAmount: 0,
            decRentAmount: 0,
            decBalance: 0,
        };
    }
}

export async function getLocationSummary(locationId?: number) {
    let tenantQuery = supabase.from('arms_tenants').select('*');
    let unitQuery = supabase.from('arms_units').select('*').eq('active', true);
    if (locationId) {
        tenantQuery = tenantQuery.eq('location_id', locationId);
        unitQuery = unitQuery.eq('location_id', locationId);
    }
    const [{ data: tenants }, { data: units }] = await Promise.all([tenantQuery, unitQuery]);
    const activeTenants = tenants?.filter(t => t.status === 'Active') || [];
    const totalUnits = units?.length || 0;
    const occupiedUnits = units?.filter(u => u.status === 'Occupied').length || 0;
    const totalArrears = activeTenants.reduce((sum, t) => sum + (t.balance || 0), 0);
    const expectedRevenue = activeTenants.reduce((sum, t) => sum + (t.monthly_rent || 0), 0);
    const maxExpectedRevenue = (units || []).reduce((sum, u) => sum + (u.monthly_rent || 0), 0);
    return { totalUnits, occupiedUnits, vacantUnits: totalUnits - occupiedUnits, activeTenants: activeTenants.length, totalArrears, expectedRevenue, maxExpectedRevenue };
}

// ==================== DASHBOARD STATS ====================
export async function getDashboardStats(locationId?: number, forceRefresh = false) {
    const key = `stats:${locationId ?? 'all'}`;
    return fetchWithCache(key, 20000, async () => {
        const currentMonth = new Date().toISOString().slice(0, 7);
        const todayStr = new Date().toISOString().split('T')[0];

        let billQuery = supabase.from('arms_billing').select('rent_amount').eq('billing_month', currentMonth);
        if (locationId) billQuery = billQuery.eq('location_id', locationId);

        let paymentQuery = supabase.from('arms_payments').select('amount').gte('payment_date', `${currentMonth}-01`);
        if (locationId) paymentQuery = paymentQuery.eq('location_id', locationId);

        let allPayQuery = supabase.from('arms_payments').select('notes').not('notes', 'is', null);
        if (locationId) allPayQuery = allPayQuery.eq('location_id', locationId);

        let todayQ = supabase.from('arms_tenants').select('tenant_id', { count: 'exact', head: true }).eq('status', 'Active').gte('move_in_date', todayStr).lte('move_in_date', todayStr);
        if (locationId) todayQ = todayQ.eq('location_id', locationId);

        const [summary, billsRes, paymentsRes, allPaymentsRes, todayCountRes] = await Promise.all([
            getLocationSummary(locationId),
            billQuery,
            paymentQuery,
            allPayQuery,
            todayQ
        ]);

        const bills = billsRes.data || [];
        const payments = paymentsRes.data || [];
        const allPayments = allPaymentsRes.data || [];
        const tenantsNewToday = todayCountRes.count || 0;

        const totalArrearsPaid = allPayments.reduce((sum, p) => sum + parseNoteTag(p.notes, 'ArrearsPaid'), 0);
        const totalCurrentRentPaid = allPayments.reduce((sum, p) => sum + parseNoteTag(p.notes, 'CurrentRentPaid'), 0);

        const monthlyCollected = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
        const monthlyBilled = bills.reduce((sum, b) => sum + (b.rent_amount || 0), 0);
        const collectionRate = monthlyBilled > 0 ? Math.round((monthlyCollected / monthlyBilled) * 100) : 0;

        return { ...summary, monthlyCollected, monthlyBilled, collectionRate, totalArrearsPaid, totalCurrentRentPaid, tenantsNewToday };
    }, forceRefresh);
}

export async function getRecentPayments(limit = 10, locationId?: number) {
    let query = supabase.from('arms_payments').select('*, arms_tenants(tenant_name, phone), arms_locations(location_name)').order('payment_date', { ascending: false }).limit(limit);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function getOverdueTenants(locationId?: number) {
    let query = supabase.from('arms_tenants').select('*, arms_units(unit_name), arms_locations(location_name)').eq('status', 'Active').gt('balance', 0).order('balance', { ascending: false });
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

// ==================== GLOBAL ACTIVE PENALTIES CACHE ====================
let cachedPenaltiesMap: Record<number, { penalty_days: number; total_penalty: number; total_debt: number }> | null = null;

export async function getActivePenaltiesMap(forceRefresh = false): Promise<Record<number, { penalty_days: number; total_penalty: number; total_debt: number }>> {
    if (cachedPenaltiesMap && !forceRefresh) return cachedPenaltiesMap;
    try {
        if (typeof window !== 'undefined') {
            const res = await fetch('/api/penalties');
            const data = await res.json();
            const map: Record<number, any> = {};
            if (data?.tenants && Array.isArray(data.tenants)) {
                data.tenants.forEach((t: any) => {
                    if (t.total_penalty > 0) {
                        map[t.tenant_id] = {
                            penalty_days: t.penalty_days || 0,
                            total_penalty: t.total_penalty || 0,
                            total_debt: t.overall_arrears || (t.rent_balance + t.total_penalty),
                        };
                    }
                });
            }
            cachedPenaltiesMap = map;
            return map;
        }
    } catch {
        // non-fatal
    }
    return {};
}

// ==================== UNPAID RENT CALCULATOR ====================
export async function calculateUnpaidRent(locationId?: number, forceRefresh = false) {
    const key = `unpaid:${locationId ?? 'all'}`;
    return fetchWithCache(key, 20000, async () => {
        let tenantQuery = supabase.from('arms_tenants')
            .select('*, arms_units(unit_name, monthly_rent), arms_locations(location_name)')
            .eq('status', 'Active')
            .order('tenant_name');
        if (locationId) tenantQuery = tenantQuery.eq('location_id', locationId);
        const { data: tenants, error: tErr } = await tenantQuery;
        if (tErr) throw tErr;

        const activeTenants = (tenants || []).filter(t => {
            if (!t.move_out_date) return true;
            return new Date(t.move_out_date) > new Date();
        });

        if (activeTenants.length === 0) return [];

        const tenantIds = activeTenants.map(t => t.tenant_id);
        const { data: allPayments } = await supabase.from('arms_payments')
            .select('tenant_id, amount, payment_date, created_at')
            .in('tenant_id', tenantIds);

        // Fetch active penalties from arms_penalties table if accessible
        let penMap: Record<number, number> = {};
        try {
            if (typeof supabaseAdmin !== 'undefined') {
                const { data: pData } = await supabaseAdmin
                    .from('arms_penalties')
                    .select('tenant_id, amount')
                    .eq('status', 'Active')
                    .limit(10000);
                (pData || []).forEach(p => {
                    penMap[p.tenant_id] = (penMap[p.tenant_id] || 0) + Number(p.amount);
                });
            }
        } catch {
            // fallback handled per-tenant below
        }

        const paymentsList = allPayments || [];
        const nowLocal = new Date(Date.now() + 3 * 60 * 60 * 1000);
        const currentMonth = `${nowLocal.getUTCFullYear()}-${String(nowLocal.getUTCMonth() + 1).padStart(2, '0')}`;
        const currentDay = nowLocal.getUTCDate();

        const results = activeTenants.map(tenant => {
            // billing_start_month is authoritative; fall back to move_in_date
            const moveIn = tenant.billing_start_month || tenant.move_in_date || tenant.created_at?.slice(0, 10);
            if (!moveIn) return null;

            // Parse month directly from the string — never use new Date(dateStr) for month arithmetic
            const moveInMonth = moveIn.slice(0, 7); // "2026-05"
            const monthlyRent = tenant.monthly_rent || tenant.arms_units?.monthly_rent || 0;

            const expectedMonths: string[] = [];
            let [sy, sm] = moveInMonth.split('-').map(Number);
            // Bill only up to current month in Nairobi EAT
            let nextMonthYear = nowLocal.getUTCFullYear();
            let nextMonth = nowLocal.getUTCMonth() + 1;
            if (nextMonth > 12) { nextMonth = 1; nextMonthYear++; }
            const [ey, em] = [nextMonthYear, nextMonth];
            while (sy < ey || (sy === ey && sm <= em)) {
                expectedMonths.push(`${sy}-${String(sm).padStart(2, '0')}`);
                sm++;
                if (sm > 12) { sm = 1; sy++; }
            }

            const tenantPayments = paymentsList.filter(p => p.tenant_id === tenant.tenant_id);
            const totalPaidAllTime = tenantPayments.reduce((s, p) => s + (p.amount || 0), 0);

            // ── FIFO allocation: compute paid/balance per month from raw payments ──
            // Structural baseRent (for 10% late penalties) stays strictly free of one-off [ADJUSTMENT:] charges/credits,
            // while per-month ledger adjustments update debt obligations accurately.
            const monthRents = expectedMonths.map(month => {
                const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, month);
                const baseRent = getEffectiveRent(nominalRent, month, tenant.is_on_vacation || false);
                const adjDelta = getMonthAdjustmentDelta(tenant.notes, month, currentMonth);
                const debtRent = Math.max(0, Math.round((baseRent + adjDelta) * 100) / 100);
                const isVac = (tenant.is_on_vacation || false) && isVacationMonth(month);
                return { month, rent: debtRent, baseRent, isVacation: isVac };
            });

            // Sort payments by date for FIFO
            const sortedPayments = [...tenantPayments].sort((a, b) =>
                (a.payment_date || a.created_at || '').localeCompare(b.payment_date || b.created_at || '')
            );

            // Allocate payments to months in chronological order (FIFO)
            const monthAllocations = monthRents.map(m => ({ ...m, paid: 0, balance: m.rent }));
            for (const pmt of sortedPayments) {
                let remaining = Math.round((pmt.amount || 0) * 100) / 100;
                if (remaining <= 0) continue;
                for (const ma of monthAllocations) {
                    if (remaining <= 0) break;
                    if (ma.balance <= 0) continue;
                    const alloc = Math.min(remaining, ma.balance);
                    ma.paid = Math.round((ma.paid + alloc) * 100) / 100;
                    ma.balance = Math.round((ma.balance - alloc) * 100) / 100;
                    remaining = Math.round((remaining - alloc) * 100) / 100;
                }
            }

            let totalUnpaid = 0;
            const unpaidMonths: { month: string; rent: number; paid: number; balance: number; penalty: number; status: string }[] = [];
            const allMonths: { month: string; rent: number; paid: number; balance: number; isVacation: boolean; status: string }[] = [];

            const dbPenalty = penMap[tenant.tenant_id] || 0;

            for (const ma of monthAllocations) {
                const status = ma.balance <= 0 ? 'Paid' : ma.paid > 0 ? 'Partial' : 'Unpaid';
                allMonths.push({
                    month: ma.month,
                    rent: ma.rent,
                    paid: ma.paid,
                    balance: ma.balance,
                    isVacation: ma.isVacation,
                    status,
                });

                if (ma.balance > 0) {
                    const isCurrent = ma.month === currentMonth;
                    const exemptCurrent = isExemptFromMoveInPenalty(currentMonth, tenant.move_in_date);
                    // 10% flat monthly late penalty starting on 6th EAT on structural rent only (only when not move-in exempt)
                    const autoCurPenalty =
                        currentDay >= 6 && !exemptCurrent
                            ? Math.round(Number(ma.baseRent || monthlyRent || 0) * 0.10)
                            : 0;
                    const monthPenalty = isCurrent ? (dbPenalty > 0 ? dbPenalty : autoCurPenalty) : 0;

                    unpaidMonths.push({
                        month: ma.month,
                        rent: ma.rent,
                        paid: ma.paid,
                        balance: ma.balance,
                        penalty: monthPenalty,
                        status,
                    });
                    totalUnpaid += ma.balance;
                }
            }

            // Accurate total penalty: prefer authoritative DB active penalties; fallback only when currentMonth is genuinely unpaid past 5th EAT and not exempt
            const curMonthUnpaid = unpaidMonths.some((u) => u.month === currentMonth && u.balance > 1);
            const curBaseRent = monthRents.find((m) => m.month === currentMonth)?.baseRent ?? monthlyRent;
            const exemptCurrent = isExemptFromMoveInPenalty(currentMonth, tenant.move_in_date);
            const autoCurPenalty =
                currentDay >= 6 && !exemptCurrent ? Math.round(Number(curBaseRent || 0) * 0.10) : 0;
            const totalPenalty = dbPenalty > 0 ? dbPenalty : curMonthUnpaid ? autoCurPenalty : 0;

            return {
                ...tenant,
                allMonths,
                unpaidMonths,
                totalUnpaid,
                totalPenalty,
                totalOwed: totalUnpaid + totalPenalty,
                monthsOwed: unpaidMonths.length,
                totalPaidAllTime,
            };
        }).filter(r => r !== null) as any[];

        return results;
    }, forceRefresh);
}

// ==================== 12-MONTH ANALYTICS ====================
export async function get12MonthAnalytics(locationId?: number, forceRefresh = false) {
    const key = `analytics12:${locationId ?? 'all'}`;
    return fetchWithCache(key, 30000, async () => {
        const months: string[] = [];
        const now = new Date();
        for (let i = 11; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push(d.toISOString().slice(0, 7));
        }

        const startMonth = months[0];
        const endMonth = months[months.length - 1];
        let billQ = supabase.from('arms_billing').select('billing_month, rent_amount, status, balance').gte('billing_month', startMonth).lte('billing_month', endMonth);
        let payQ = supabase.from('arms_payments').select('payment_date, amount, payment_method, recorded_by').gte('payment_date', `${startMonth}-01`);
        if (locationId) { billQ = billQ.eq('location_id', locationId); payQ = payQ.eq('location_id', locationId); }
        const [{ data: allBills }, { data: allPayments }] = await Promise.all([billQ, payQ]);

        const analytics = months.map(month => {
            const monthBills = allBills?.filter(b => b.billing_month === month) || [];
            const monthPayments = allPayments?.filter(p => p.payment_date?.startsWith(month)) || [];
            const billed = monthBills.reduce((s, b) => s + (b.rent_amount || 0), 0);
            const collected = monthPayments.reduce((s, p) => s + (p.amount || 0), 0);
            const cashCollected = monthPayments.filter(p => p.payment_method === 'Cash').reduce((s, p) => s + (p.amount || 0), 0);
            const mpesaCollected = monthPayments.filter(p =>
                p.payment_method === 'M-Pesa' ||
                p.payment_method === 'KCB Buni' ||
                p.payment_method === 'KCB' ||
                p.payment_method?.startsWith('KCB') ||
                p.payment_method?.startsWith('M-Pesa') ||
                p.payment_method === 'Jenga IPN' ||
                p.recorded_by === 'KCB Buni STK Auto'
            ).reduce((s, p) => s + (p.amount || 0), 0);
            const unpaid = monthBills.filter(b => b.status !== 'Paid').reduce((s, b) => s + (b.balance || 0), 0);
            const paidCount = monthBills.filter(b => b.status === 'Paid').length;
            const unpaidCount = monthBills.filter(b => b.status !== 'Paid').length;
            const label = new Date(month + '-01').toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
            return { month, label, billed, collected, cashCollected, mpesaCollected, unpaid, paidCount, unpaidCount, rate: billed > 0 ? Math.round((collected / billed) * 100) : 0 };
        });
        return analytics;
    }, forceRefresh);
}

export async function getCurrentMonthGrid(locationId?: number) {
    const currentMonth = new Date().toISOString().slice(0, 7);
    let query = supabase.from('arms_billing').select('*, arms_tenants(tenant_name, phone), arms_units(unit_name), arms_locations(location_name)').eq('billing_month', currentMonth);
    if (locationId) query = query.eq('location_id', locationId);
    const { data } = await query;
    const paid = data?.filter(b => b.status === 'Paid') || [];
    const unpaid = data?.filter(b => b.status !== 'Paid') || [];
    const totalDue = unpaid.reduce((s, b) => s + (b.balance || 0), 0);
    const totalPaid = paid.reduce((s, b) => s + (b.amount_paid || 0), 0);
    return { paid, unpaid, totalDue, totalPaid, currentMonth };
}

// ==================== SETTINGS ====================
export async function getSettings() {
    const { data, error } = await supabase.from('arms_settings').select('*');
    if (error) throw error;
    return data || [];
}

export async function updateSetting(key: string, value: string) {
    const { error } = await supabase.from('arms_settings').upsert({ setting_key: key, setting_value: value }, { onConflict: 'setting_key' });
    if (error) throw error;
}

// ==================== EXPENSES ====================
export async function getExpenses(filters?: { locationId?: number; category?: string; startDate?: string; endDate?: string }) {
    let query = supabase.from('arms_expenses').select('*, arms_locations(location_name)').order('expense_date', { ascending: false });
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.category) query = query.eq('category', filters.category);
    if (filters?.startDate) query = query.gte('expense_date', filters.startDate);
    if (filters?.endDate) query = query.lte('expense_date', filters.endDate);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addExpense(expense: { location_id?: number; expense_date: string; category: string; description?: string; amount: number; payment_method?: string; vendor?: string; receipt_number?: string; recorded_by?: string; recurring?: boolean; recurring_interval?: string; notes?: string }) {
    const { data, error } = await supabase.from('arms_expenses').insert(expense).select().single();
    if (error) throw error;
    invalidateCache('netRevenue');
    invalidateCache('stats');
    return data;
}

export async function updateExpense(id: number, updates: Record<string, any>) {
    const { data, error } = await supabase.from('arms_expenses').update(updates).eq('expense_id', id).select().single();
    if (error) throw error;
    invalidateCache('netRevenue');
    invalidateCache('stats');
    return data;
}

export async function deleteExpense(id: number) {
    const { error } = await supabase.from('arms_expenses').delete().eq('expense_id', id);
    if (error) throw error;
    invalidateCache('netRevenue');
    invalidateCache('stats');
}

export async function getExpenseCategories() {
    const { data, error } = await supabase.from('arms_expenses').select('category');
    if (error) throw error;
    const cats = Array.from(new Set(data?.map(d => d.category) || []));
    return cats.sort();
}

// ==================== NET REVENUE SUMMARY ====================
export async function getNetRevenueSummary(locationId?: number, forceRefresh = false) {
    const key = `netRevenue:${locationId ?? 'all'}`;
    return fetchWithCache(key, 20000, async () => {
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0]; // e.g. "2026-10-29"

        // Week start (Monday)
        const dayOfWeek = now.getDay();
        const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek);
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() + diffToMon);
        const weekStartStr = weekStart.toISOString().split('T')[0];

        const monthStr = now.toISOString().slice(0, 7);
        const yearStr = now.getFullYear().toString();
        const yearStartStr = `${yearStr}-01-01`;

        // Use server-side date range filtering per period — avoids JS date string parsing bugs
        const buildPayQ = (from: string, to?: string) => {
            let q = supabase.from('arms_payments').select('amount')
                .gte('payment_date', `${from}T00:00:00.000Z`);
            if (to) q = q.lte('payment_date', `${to}T23:59:59.999Z`);
            if (locationId) q = q.eq('location_id', locationId);
            return q;
        };
        const buildExpQ = (from: string, to?: string) => {
            let q = supabase.from('arms_expenses').select('amount')
                .gte('expense_date', from);
            if (to) q = q.lte('expense_date', to);
            if (locationId) q = q.eq('location_id', locationId);
            return q;
        };

        const [
            { data: todayPay  }, { data: weekPay  }, { data: monthPay  }, { data: yearPay  },
            { data: todayExp  }, { data: weekExp  }, { data: monthExp  }, { data: yearExp  },
        ] = await Promise.all([
            buildPayQ(todayStr, todayStr),
            buildPayQ(weekStartStr, todayStr),
            buildPayQ(`${monthStr}-01`),
            buildPayQ(yearStartStr),
            buildExpQ(todayStr, todayStr),
            buildExpQ(weekStartStr, todayStr),
            buildExpQ(`${monthStr}-01`),
            buildExpQ(yearStartStr),
        ]);

        const sum = (rows: any[] | null) => (rows || []).reduce((s, r) => s + (r.amount || 0), 0);

        return {
            today: { collected: sum(todayPay), expenses: sum(todayExp), net: sum(todayPay) - sum(todayExp) },
            week:  { collected: sum(weekPay),  expenses: sum(weekExp),  net: sum(weekPay)  - sum(weekExp)  },
            month: { collected: sum(monthPay), expenses: sum(monthExp), net: sum(monthPay) - sum(monthExp) },
            year:  { collected: sum(yearPay),  expenses: sum(yearExp),  net: sum(yearPay)  - sum(yearExp)  },
        };
    }, forceRefresh);
}

export async function getExpenseSummary(locationId?: number) {
    const expenses = await getExpenses(locationId ? { locationId } : undefined);
    const totalAmount = expenses.reduce((s, e) => s + (e.amount || 0), 0);
    const byCategory: Record<string, number> = {};
    expenses.forEach(e => { byCategory[e.category] = (byCategory[e.category] || 0) + (e.amount || 0); });
    const byLocation: Record<string, number> = {};
    expenses.forEach(e => { const loc = e.arms_locations?.location_name || 'Unknown'; byLocation[loc] = (byLocation[loc] || 0) + (e.amount || 0); });
    const thisMonth = expenses.filter(e => e.expense_date?.startsWith(new Date().toISOString().slice(0, 7)));
    const thisMonthTotal = thisMonth.reduce((s, e) => s + (e.amount || 0), 0);
    return { totalAmount, byCategory, byLocation, thisMonthTotal, count: expenses.length };
}

// ==================== UTILITY BILLING ====================
export async function getUtilityTypes() {
    const { data, error } = await supabase.from('arms_utility_types').select('*').eq('is_active', true).order('utility_name');
    if (error) throw error;
    return data || [];
}

export async function getMeterReadings(filters?: { unitId?: number; utilityTypeId?: number; locationId?: number }) {
    let query = supabase.from('arms_meter_readings').select('*, arms_units(unit_name), arms_utility_types(utility_name, unit_of_measure)').order('reading_date', { ascending: false });
    if (filters?.unitId) query = query.eq('unit_id', filters.unitId);
    if (filters?.utilityTypeId) query = query.eq('utility_type_id', filters.utilityTypeId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addMeterReading(reading: { unit_id: number; utility_type_id: number; location_id?: number; previous_reading: number; current_reading: number; reading_date?: string; reading_type?: string; read_by?: string; notes?: string }) {
    const { data, error } = await supabase.from('arms_meter_readings').insert(reading).select().single();
    if (error) throw error;
    return data;
}

export async function getLatestReading(unitId: number, utilityTypeId: number) {
    const { data, error } = await supabase.from('arms_meter_readings')
        .select('current_reading').eq('unit_id', unitId).eq('utility_type_id', utilityTypeId)
        .order('reading_date', { ascending: false }).limit(1);
    if (error) throw error;
    return data?.[0]?.current_reading || 0;
}

export async function getUtilityBills(filters?: { tenantId?: number; locationId?: number; month?: string; utilityTypeId?: number }) {
    let query = supabase.from('arms_utility_bills').select('*, arms_tenants(tenant_name, phone), arms_units(unit_name), arms_utility_types(utility_name, unit_of_measure), arms_locations(location_name)').order('billing_month', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.month) query = query.eq('billing_month', filters.month);
    if (filters?.utilityTypeId) query = query.eq('utility_type_id', filters.utilityTypeId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function generateUtilityBills(month: string, utilityTypeId: number, locationId?: number) {
    let rateQuery = supabase.from('arms_utility_rates').select('*').eq('utility_type_id', utilityTypeId).eq('is_active', true);
    if (locationId) rateQuery = rateQuery.eq('location_id', locationId);
    const { data: rates } = await rateQuery;
    const rate = rates?.[0];
    if (!rate) throw new Error('No utility rate configured for this type');

    let unitQuery = supabase.from('arms_units').select('*, arms_tenants!inner(tenant_id, tenant_name, phone, status), arms_locations(location_name)').eq('status', 'Occupied').eq('active', true);
    if (locationId) unitQuery = unitQuery.eq('location_id', locationId);
    const { data: units } = await unitQuery;
    if (!units?.length) return { generated: 0, bills: [] };

    const bills: any[] = [];
    for (const unit of units) {
        const tenant = Array.isArray(unit.arms_tenants) ? unit.arms_tenants[0] : unit.arms_tenants;
        if (!tenant || tenant.status !== 'Active') continue;

        const { data: existing } = await supabase.from('arms_utility_bills').select('utility_bill_id')
            .eq('tenant_id', tenant.tenant_id).eq('utility_type_id', utilityTypeId).eq('billing_month', month);
        if (existing && existing.length > 0) continue;

        const latestReading = await getLatestReading(unit.unit_id, utilityTypeId);
        const previousReading = 0;

        const consumption = latestReading - previousReading;
        const totalAmount = (consumption * rate.rate_per_unit) + rate.fixed_charge;

        const { data: bill, error } = await supabase.from('arms_utility_bills').insert({
            tenant_id: tenant.tenant_id,
            unit_id: unit.unit_id,
            location_id: unit.location_id,
            utility_type_id: utilityTypeId,
            billing_month: month,
            previous_reading: previousReading,
            current_reading: latestReading,
            consumption,
            rate_per_unit: rate.rate_per_unit,
            fixed_charge: rate.fixed_charge,
            total_amount: totalAmount,
            balance: totalAmount,
            due_date: `${month}-10`,
            status: 'Unpaid',
        }).select().single();
        if (!error && bill) bills.push(bill);
    }
    return { generated: bills.length, bills };
}

export async function getUtilityRates(locationId?: number) {
    let query = supabase.from('arms_utility_rates').select('*, arms_utility_types(utility_name, unit_of_measure), arms_locations(location_name)').eq('is_active', true);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addPrepaidToken(token: { tenant_id: number; unit_id: number; location_id?: number; utility_type_id: number; amount_paid: number; units_purchased: number; rate_per_unit: number; meter_number?: string; receipt_number?: string; notes?: string }) {
    const { data, error } = await supabase.from('arms_prepaid_tokens').insert(token).select().single();
    if (error) throw error;
    return data;
}

export async function getPrepaidTokens(filters?: { tenantId?: number; locationId?: number }) {
    let query = supabase.from('arms_prepaid_tokens').select('*, arms_tenants(tenant_name, phone), arms_units(unit_name)').order('purchase_date', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

// ==================== CARETAKER MANAGEMENT ====================
export async function getCaretakers(locationId?: number) {
    let query = supabase.from('arms_caretakers').select('*, arms_locations(location_name)').eq('is_active', true).order('caretaker_name');
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addCaretaker(caretaker: { caretaker_name: string; phone: string; email?: string; id_number?: string; location_id?: number; role?: string; monthly_salary?: number; notes?: string }) {
    const { data, error } = await supabase.from('arms_caretakers').insert(caretaker).select().single();
    if (error) throw error;
    return data;
}

export async function updateCaretaker(id: number, updates: any) {
    const { data, error } = await supabase.from('arms_caretakers').update({ ...updates, updated_at: new Date().toISOString() }).eq('caretaker_id', id).select().single();
    if (error) throw error;
    return data;
}

export async function getCaretakerSalaries(filters?: { caretakerId?: number; locationId?: number; payPeriod?: string }) {
    let query = supabase.from('arms_caretaker_salaries').select('*, arms_caretakers(caretaker_name, phone, role), arms_locations(location_name)').order('payment_date', { ascending: false });
    if (filters?.caretakerId) query = query.eq('caretaker_id', filters.caretakerId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.payPeriod) query = query.eq('pay_period', filters.payPeriod);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function recordCaretakerSalary(salary: { caretaker_id: number; location_id?: number; pay_period: string; basic_salary?: number; allowances?: number; deductions?: number; net_pay: number; payment_method?: string; mpesa_receipt?: string; paid_by?: string; notes?: string }) {
    const { data, error } = await supabase.from('arms_caretaker_salaries').insert({ ...salary, status: 'Paid', payment_date: new Date().toISOString().split('T')[0] }).select().single();
    if (error) throw error;
    return data;
}

export async function getPettyCash(filters?: { locationId?: number; startDate?: string; endDate?: string }) {
    let query = supabase.from('arms_petty_cash').select('*, arms_locations(location_name), arms_caretakers(caretaker_name)').order('transaction_date', { ascending: false });
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.startDate) query = query.gte('transaction_date', filters.startDate);
    if (filters?.endDate) query = query.lte('transaction_date', filters.endDate);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addPettyCash(entry: { location_id?: number; transaction_type: string; amount: number; description?: string; category?: string; receipt_number?: string; recorded_by?: string; caretaker_id?: number; notes?: string }) {
    const { data, error } = await supabase.from('arms_petty_cash').insert(entry).select().single();
    if (error) throw error;
    return data;
}

// ==================== SMS & COMMUNICATION ====================
// ─────────────────────────────────────────────────────────────
// FIX: getSMSConfig now reads from BOTH tables.
// Priority: arms_sms_config (legacy) → arms_settings (new settings page)
// This ensures the Settings page and Messaging Hub always stay in sync.
// ─────────────────────────────────────────────────────────────
export async function getSMSConfig() {
    // 1. Try arms_sms_config first (legacy table)
    const { data: configData } = await supabase
        .from('arms_sms_config')
        .select('*')
        .eq('is_active', true)
        .limit(1);

    // 2. Also read from arms_settings (new Settings page saves here)
    const { data: settingsData } = await supabase
        .from('arms_settings')
        .select('setting_key, setting_value')
        .in('setting_key', ['sms_api_key', 'sms_username', 'sms_sender_id', 'sms_enabled', 'sms_provider', 'sms_is_sandbox']);

    const settingsMap: Record<string, string> = {};
    (settingsData || []).forEach((s: any) => { settingsMap[s.setting_key] = s.setting_value; });

    const settingsApiKey = settingsMap['sms_api_key'] || '';
    const settingsUsername = settingsMap['sms_username'] || '';
    const settingsSenderId = settingsMap['sms_sender_id'] || '';
    const settingsEnabled = settingsMap['sms_enabled'] === 'true';
    const settingsIsSandbox = settingsMap['sms_is_sandbox'] === 'true';

    // 3. If arms_settings has credentials, use them (they are more recent — saved by the UI)
    //    Merge: arms_settings wins over arms_sms_config when both exist and arms_settings has values
    if (settingsEnabled && settingsApiKey && settingsUsername) {
        return {
            config_id: configData?.[0]?.config_id || null,
            provider: 'AfricasTalking',
            api_key: settingsApiKey,
            username: settingsUsername,
            sender_id: settingsSenderId || '',
            is_active: true,
            is_sandbox: settingsIsSandbox,
            created_at: configData?.[0]?.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };
    }

    // 4. Fall back to arms_sms_config if arms_settings is empty
    if (configData && configData.length > 0) {
        return configData[0];
    }

    return null;
}

// ─────────────────────────────────────────────────────────────
// FIX: updateSMSConfig now saves to BOTH tables simultaneously
// so that getSMSConfig always finds the credentials regardless
// of which table it checks first.
// ─────────────────────────────────────────────────────────────
export async function updateSMSConfig(config: {
    api_key: string;
    username: string;
    sender_id?: string;
    short_code?: string;
    is_sandbox?: boolean;
}) {
    // ── 1. Save to arms_sms_config (legacy table used by messaging hub) ──────
    const { data: existing } = await supabase
        .from('arms_sms_config')
        .select('config_id')
        .eq('is_active', true)
        .limit(1);

    if (existing && existing.length > 0) {
        await supabase
            .from('arms_sms_config')
            .update({ ...config, updated_at: new Date().toISOString() })
            .eq('config_id', existing[0].config_id);
    } else {
        await supabase
            .from('arms_sms_config')
            .insert({ ...config, is_active: true });
    }

    // ── 2. Also save to arms_settings (used by the Settings page UI) ─────────
    const settingsToSync = [
        { key: 'sms_api_key',   value: config.api_key },
        { key: 'sms_username',  value: config.username },
        { key: 'sms_sender_id', value: config.sender_id || '' },
        { key: 'sms_enabled',   value: 'true' },
        { key: 'sms_provider',  value: 'AfricasTalking' },
        { key: 'sms_is_sandbox', value: config.is_sandbox ? 'true' : 'false' },
    ];

    for (const field of settingsToSync) {
        await supabase
            .from('arms_settings')
            .upsert({ setting_key: field.key, setting_value: field.value }, { onConflict: 'setting_key' });
    }

    // ── 3. Return the merged config so the UI can update immediately ──────────
    return getSMSConfig();
}

export async function getWhatsAppConfig() {
    const { data, error } = await supabase.from('arms_whatsapp_config').select('*').eq('is_active', true).limit(1);
    if (error) throw error;
    return data?.[0] || null;
}

export async function updateWhatsAppConfig(config: { business_phone_number: string; access_token: string; phone_number_id?: string; business_account_id?: string; webhook_verify_token?: string; is_sandbox?: boolean }) {
    const { data: existing } = await supabase.from('arms_whatsapp_config').select('config_id').eq('is_active', true).limit(1);
    if (existing && existing.length > 0) {
        const { data, error } = await supabase.from('arms_whatsapp_config').update({ ...config, updated_at: new Date().toISOString() }).eq('config_id', existing[0].config_id).select().single();
        if (error) throw error;
        return data;
    }
    const { data, error } = await supabase.from('arms_whatsapp_config').insert(config).select().single();
    if (error) throw error;
    return data;
}

export async function getSMSLogs(filters?: { tenantId?: number; locationId?: number; messageType?: string; limit?: number }) {
    let query = supabase.from('arms_sms_logs').select('*, arms_tenants(tenant_name, phone), arms_locations(location_name)').order('created_at', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.messageType) query = query.eq('message_type', filters.messageType);
    if (filters?.limit) query = query.limit(filters.limit);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function logSMS(sms: { recipient_phone: string; recipient_name?: string; message: string; message_type?: string; tenant_id?: number; location_id?: number; provider?: string; status?: string; cost?: number; sent_by?: string }) {
    const { data, error } = await supabase.from('arms_sms_logs').insert(sms).select().single();
    if (error) throw error;
    return data;
}

export async function getReminderRules(locationId?: number) {
    let query = supabase.from('arms_reminder_rules').select('*').order('days_offset');
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function addReminderRule(rule: { rule_name: string; trigger_type: string; days_offset?: number; message_template: string; location_id?: number }) {
    const { data, error } = await supabase.from('arms_reminder_rules').insert(rule).select().single();
    if (error) throw error;
    return data;
}

export async function updateReminderRule(id: number, updates: any) {
    const { data, error } = await supabase.from('arms_reminder_rules').update(updates).eq('rule_id', id).select().single();
    if (error) throw error;
    return data;
}

// ==================== DEMAND LETTERS ====================
export async function getDemandLetters(filters?: { tenantId?: number; locationId?: number; letterType?: string; status?: string }) {
    let query = supabase.from('arms_demand_letters').select('*, arms_tenants(tenant_name, phone, balance, arms_units(unit_name)), arms_locations(location_name), arms_units(unit_name)').order('issued_date', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.letterType) query = query.eq('letter_type', filters.letterType);
    if (filters?.status) query = query.eq('status', filters.status);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function createDemandLetter(letter: { tenant_id: number; location_id?: number; unit_id?: number; letter_type: string; subject: string; body: string; amount_owed?: number; deadline_date?: string; delivery_method?: string; issued_by?: string }) {
    const { data, error } = await supabase.from('arms_demand_letters').insert({ ...letter, status: 'Issued' }).select().single();
    if (error) throw error;
    return data;
}

export async function updateDemandLetter(id: number, updates: any) {
    const { data, error } = await supabase.from('arms_demand_letters').update({ ...updates, updated_at: new Date().toISOString() }).eq('letter_id', id).select().single();
    if (error) throw error;
    return data;
}

// ==================== CHECKLISTS ====================
export async function getChecklists(filters?: { tenantId?: number; unitId?: number; checklistType?: string }) {
    let query = supabase.from('arms_checklists').select('*, arms_tenants(tenant_name), arms_units(unit_name), arms_locations(location_name)').order('checklist_date', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.unitId) query = query.eq('unit_id', filters.unitId);
    if (filters?.checklistType) query = query.eq('checklist_type', filters.checklistType);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function getChecklistTemplates(type?: string) {
    let query = supabase.from('arms_checklist_templates').select('*').eq('is_active', true).order('sort_order');
    if (type) query = query.eq('template_type', type);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function createChecklist(checklist: { checklist_type: string; tenant_id: number; unit_id: number; location_id?: number; overall_condition?: string; notes?: string; completed_by?: string; items: { item_name: string; category?: string; condition?: string; notes?: string }[] }) {
    const { items, ...checklistData } = checklist;
    const { data: created, error } = await supabase.from('arms_checklists').insert(checklistData).select().single();
    if (error) throw error;
    if (items && items.length > 0) {
        await supabase.from('arms_checklist_items').insert(items.map(item => ({ ...item, checklist_id: created.checklist_id })));
    }
    return created;
}

export async function getChecklistItems(checklistId: number) {
    const { data, error } = await supabase.from('arms_checklist_items').select('*').eq('checklist_id', checklistId);
    if (error) throw error;
    return data || [];
}

export async function updateChecklistItem(id: number, updates: any) {
    const { data, error } = await supabase.from('arms_checklist_items').update(updates).eq('item_id', id).select().single();
    if (error) throw error;
    return data;
}

export async function completeChecklist(id: number, completedBy: string) {
    const { data, error } = await supabase.from('arms_checklists').update({ is_completed: true, completed_by: completedBy }).eq('checklist_id', id).select().single();
    if (error) throw error;
    return data;
}

// ==================== TENANT ISSUES ====================
export async function getTenantIssues(filters?: { tenantId?: number; locationId?: number; status?: string; issueType?: string }) {
    let query = supabase.from('arms_tenant_issues').select('*, arms_tenants(tenant_name, phone), arms_units(unit_name), arms_locations(location_name)').order('reported_at', { ascending: false });
    if (filters?.tenantId) query = query.eq('tenant_id', filters.tenantId);
    if (filters?.locationId) query = query.eq('location_id', filters.locationId);
    if (filters?.status) query = query.eq('status', filters.status);
    if (filters?.issueType) query = query.eq('issue_type', filters.issueType);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function createTenantIssue(issue: { tenant_id: number; unit_id?: number; location_id?: number; issue_type: string; subject: string; description: string; priority?: string; photo_url?: string }) {
    const { data, error } = await supabase.from('arms_tenant_issues').insert(issue).select().single();
    if (error) throw error;
    return data;
}

export async function updateTenantIssue(id: number, updates: any) {
    const { data, error } = await supabase.from('arms_tenant_issues').update({ ...updates, updated_at: new Date().toISOString() }).eq('issue_id', id).select().single();
    if (error) throw error;
    return data;
}

// ==================== ACCESS CONTROL ====================
export async function getRolePermissions() {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users?type=roles');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to fetch roles');
        return json.roles || [];
    }
    const { data, error } = await supabaseAdmin.from('arms_role_permissions').select('*').order('role_name');
    if (error) throw error;
    return data || [];
}

export async function updateRolePermissions(roleName: string, updates: any) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update_role_perms', roleName, permissions: updates }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to update role permissions');
        return json;
    }
    const { data, error } = await supabaseAdmin.from('arms_role_permissions').update(updates).eq('role_name', roleName).select().single();
    if (error) throw error;
    return data;
}

export async function getUserPermissions(userId: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch(`/api/users?userId=${userId}`);
        const json = await res.json();
        if (!res.ok) return null;
        return json.custom_permissions;
    }
    const { data: user, error } = await supabaseAdmin.from('arms_users').select('user_role, allowed_location_ids').eq('user_id', userId).single();
    if (error || !user) return null;
    const { data: role } = await supabaseAdmin.from('arms_role_permissions').select('*').eq('role_name', user.user_role || 'admin').single();
    return { ...role, allowed_location_ids: user.allowed_location_ids || [] };
}

export async function getARMSUsers() {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to fetch users');
        return json.users || [];
    }
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .select('user_id, user_name, name, email, phone, user_type, user_role, active, is_super_admin, created_at, updated_at, last_login: updated_at')
        .order('name');
    if (error) throw error;
    return data || [];
}

export async function createARMSUser(user: {
    user_name: string; password_hash: string; name: string;
    email?: string; phone?: string; user_type?: string; user_role?: string;
    allowed_location_ids?: number[];
    mobile_pin?: string;
}) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(user),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to create user');
        return json.data;
    }
    // Always hash the password before storing
    const hashed = await hashPassword(user.password_hash);
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .insert([{ ...user, password_hash: hashed, active: true, is_super_admin: false }])
        .select()
        .single();
    if (error) throw error;
    return data;
}

export async function updateARMSUser(userId: number, updates: {
    name?: string; email?: string; phone?: string;
    user_role?: string; active?: boolean; password_hash?: string;
    allowed_location_ids?: number[];
    mobile_pin?: string;
}) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, ...updates }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to update user');
        return json.data;
    }
    const { is_super_admin: _, ...safeUpdates } = updates as any;
    // Hash the new password if one was provided
    if (safeUpdates.password_hash) {
        safeUpdates.password_hash = await hashPassword(safeUpdates.password_hash);
    }
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .update({ ...safeUpdates, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .select()
        .single();
    if (error) throw error;
    return data;
}

export async function deactivateARMSUser(userId: number) {
    if (typeof window !== 'undefined') {
        const res = await fetch(`/api/users?userId=${userId}`, { method: 'DELETE' });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to deactivate user');
        return;
    }
    const { data: user } = await supabaseAdmin
        .from('arms_users')
        .select('is_super_admin')
        .eq('user_id', userId)
        .single();
    if (user?.is_super_admin) {
        throw new Error('The Super Admin account cannot be deactivated');
    }
    const { error } = await supabaseAdmin
        .from('arms_users')
        .update({ active: false, updated_at: new Date().toISOString() })
        .eq('user_id', userId);
    if (error) throw error;
}

// ── Per-user custom permission overrides ─────────────────────
// Fetches a user's custom_permissions (if any) merged with their role defaults
export async function getUserCustomPermissions(userId: number): Promise<Record<string, boolean> | null> {
    if (typeof window !== 'undefined') {
        const res = await fetch(`/api/users?userId=${userId}`);
        const json = await res.json();
        if (!res.ok) return null;
        return json.custom_permissions || null;
    }
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .select('user_role, custom_permissions')
        .eq('user_id', userId)
        .single();
    if (error || !data) return null;
    return data.custom_permissions || null;
}

// Saves per-user custom permission overrides (null = revert to role defaults)
export async function updateUserCustomPermissions(userId: number, permissions: Record<string, boolean> | null) {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update_custom_perms', userId, permissions }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to update custom permissions');
        return json.data;
    }
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .update({ custom_permissions: permissions, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .select('user_id, custom_permissions')
        .single();
    if (error) throw error;
    return data;
}

// Fetch all users with their custom_permissions for the admin UI
export async function getARMSUsersWithPermissions() {
    if (typeof window !== 'undefined') {
        const res = await fetch('/api/users');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to fetch users');
        return json.users || [];
    }
    const { data, error } = await supabaseAdmin
        .from('arms_users')
        .select('user_id, user_name, name, email, phone, user_type, user_role, active, is_super_admin, custom_permissions, allowed_location_ids, created_at, updated_at')
        .order('name');
    if (error) throw error;
    return data || [];
}

// ==================== PORTAL USERS ====================
export async function createPortalUser(portalUser: { tenant_id: number; username: string; password_hash: string }) {
    // Hash the password before storing
    const hashed = await hashPassword(portalUser.password_hash);
    const { data, error } = await supabase
        .from('arms_portal_users')
        .insert({ ...portalUser, password_hash: hashed })
        .select()
        .single();
    if (error) throw error;
    return data;
}

export async function loginPortalUser(username: string, password: string) {
    const { data, error } = await supabase
        .from('arms_portal_users')
        .select('*, arms_tenants(*)')
        .eq('username', username)
        .eq('is_active', true)
        .single();
    if (error || !data) return null;

    const valid = await verifyPassword(password, data.password_hash);
    if (!valid) return null;

    // Auto-upgrade legacy plain-text password to bcrypt on successful login
    if (!data.password_hash.startsWith('$2')) {
        const hashed = await hashPassword(password);
        await supabase
            .from('arms_portal_users')
            .update({ password_hash: hashed })
            .eq('portal_user_id', data.portal_user_id);
    }

    await supabase
        .from('arms_portal_users')
        .update({ last_login: new Date().toISOString(), login_count: (data.login_count || 0) + 1 })
        .eq('portal_user_id', data.portal_user_id);

    return data;
}

// ==================== ADVANCED ANALYTICS ====================
export async function getProfitAndLoss(locationId?: number, months: number = 12) {
    const now = new Date();
    const startMonth = new Date(now.getFullYear(), now.getMonth() - months + 1, 1).toISOString().slice(0, 7);

    let revQuery = supabase.from('arms_payments').select('amount, payment_date, location_id').gte('payment_date', `${startMonth}-01`);
    if (locationId) revQuery = revQuery.eq('location_id', locationId);
    const { data: payments } = await revQuery;

    let expQuery = supabase.from('arms_expenses').select('amount, expense_date, category, location_id').gte('expense_date', `${startMonth}-01`);
    if (locationId) expQuery = expQuery.eq('location_id', locationId);
    const { data: expenses } = await expQuery;

    const monthlyPnL: Record<string, { revenue: number; expenses: number; profit: number; expenseBreakdown: Record<string, number> }> = {};

    (payments || []).forEach(p => {
        const m = p.payment_date?.slice(0, 7);
        if (!m) return;
        if (!monthlyPnL[m]) monthlyPnL[m] = { revenue: 0, expenses: 0, profit: 0, expenseBreakdown: {} };
        monthlyPnL[m].revenue += p.amount || 0;
    });

    (expenses || []).forEach(e => {
        const m = e.expense_date?.slice(0, 7);
        if (!m) return;
        if (!monthlyPnL[m]) monthlyPnL[m] = { revenue: 0, expenses: 0, profit: 0, expenseBreakdown: {} };
        monthlyPnL[m].expenses += e.amount || 0;
        monthlyPnL[m].expenseBreakdown[e.category] = (monthlyPnL[m].expenseBreakdown[e.category] || 0) + (e.amount || 0);
    });

    Object.keys(monthlyPnL).forEach(m => {
        monthlyPnL[m].profit = monthlyPnL[m].revenue - monthlyPnL[m].expenses;
    });

    const totalRevenue = Object.values(monthlyPnL).reduce((s, v) => s + v.revenue, 0);
    const totalExpenses = Object.values(monthlyPnL).reduce((s, v) => s + v.expenses, 0);

    return { monthly: monthlyPnL, totalRevenue, totalExpenses, totalProfit: totalRevenue - totalExpenses };
}

export async function getCashFlowStatement(locationId?: number, months: number = 12) {
    const pnl = await getProfitAndLoss(locationId, months);
    const now = new Date();
    const startMonth = new Date(now.getFullYear(), now.getMonth() - months + 1, 1).toISOString().slice(0, 7);

    let revQuery = supabase.from('arms_payments').select('amount, payment_method, payment_date, recorded_by').gte('payment_date', `${startMonth}-01`);
    if (locationId) revQuery = revQuery.eq('location_id', locationId);
    const { data: payments } = await revQuery;

    const cashInflows = (payments || []).filter(p => p.payment_method === 'Cash').reduce((s, p) => s + (p.amount || 0), 0);
    const mpesaInflows = (payments || []).filter(p =>
        p.payment_method === 'M-Pesa' ||
        p.payment_method === 'KCB Buni' ||
        p.payment_method === 'KCB' ||
        p.payment_method?.startsWith('KCB') ||
        p.payment_method?.startsWith('M-Pesa') ||
        p.payment_method === 'Jenga IPN' ||
        p.recorded_by === 'KCB Buni STK Auto'
    ).reduce((s, p) => s + (p.amount || 0), 0);

    let billQ = supabase.from('arms_billing').select('balance').gt('balance', 0);
    if (locationId) billQ = billQ.eq('location_id', locationId);
    const { data: unpaidBills } = await billQ;
    const outstandingReceivables = (unpaidBills || []).reduce((s, b) => s + (b.balance || 0), 0);

    return {
        ...pnl,
        cashInflows,
        mpesaInflows,
        totalInflows: cashInflows + mpesaInflows,
        outstandingReceivables,
        netCashFromOps: pnl.totalRevenue - pnl.totalExpenses,
    };
}

export async function getOccupancyAndROI(locationId?: number) {
    let unitQuery = supabase.from('arms_units').select('*').eq('active', true);
    if (locationId) unitQuery = unitQuery.eq('location_id', locationId);
    const { data: units } = await unitQuery;

    let tenantQuery = supabase.from('arms_tenants').select('*').eq('status', 'Active');
    if (locationId) tenantQuery = tenantQuery.eq('location_id', locationId);
    const { data: tenants } = await tenantQuery;

    const totalUnits = units?.length || 0;
    const occupiedUnits = units?.filter(u => u.status === 'Occupied').length || 0;
    const vacantUnits = totalUnits - occupiedUnits;
    const occupancyRate = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;

    const totalMonthlyRent = (tenants || []).reduce((s, t) => s + (t.monthly_rent || 0), 0);
    const vacancyCost = (units || []).filter(u => u.status === 'Vacant').reduce((s, u) => s + (u.monthly_rent || 0), 0);

    const annualRevenue = totalMonthlyRent * 12;
    let expQuery = supabase.from('arms_expenses').select('amount');
    if (locationId) expQuery = expQuery.eq('location_id', locationId);
    const { data: expenses } = await expQuery;
    const annualExpenses = (expenses || []).reduce((s, e) => s + (e.amount || 0), 0) * 12;

    const locationROI: Record<string, { revenue: number; vacancyCost: number; units: number; occupied: number }> = {};
    (units || []).forEach(u => {
        const locName = u.arms_locations?.location_name || 'Unknown';
        if (!locationROI[locName]) locationROI[locName] = { revenue: 0, vacancyCost: 0, units: 0, occupied: 0 };
        locationROI[locName].units++;
        if (u.status === 'Occupied') {
            locationROI[locName].occupied++;
            locationROI[locName].revenue += u.monthly_rent || 0;
        } else {
            locationROI[locName].vacancyCost += u.monthly_rent || 0;
        }
    });

    return {
        totalUnits, occupiedUnits, vacantUnits, occupancyRate,
        totalMonthlyRent, vacancyCost, annualRevenue,
        roi: annualRevenue > 0 ? Math.round(((annualRevenue - annualExpenses) / annualRevenue) * 100) : 0,
        locationROI,
    };
}

// ==================== MESSAGING HELPERS ====================

/** Get all messaging config (SMS + WhatsApp) from arms_settings */
export async function getMessagingConfig(): Promise<{
    sms: { enabled: boolean; apiKey: string; username: string; senderId: string; isSandbox: boolean } | null;
    whatsapp: { enabled: boolean; phoneNumberId: string; accessToken: string; businessAccountId: string } | null;
}> {
    const { data } = await supabase.from('arms_settings').select('setting_key, setting_value');
    const map: Record<string, string> = {};
    (data || []).forEach((s: any) => { map[s.setting_key] = s.setting_value; });

    // Also check arms_sms_config for legacy credentials
    const smsConfig = await getSMSConfig();

    const smsEnabled = map['sms_enabled'] === 'true' || !!smsConfig?.api_key;
    const waEnabled = map['whatsapp_enabled'] === 'true';

    return {
        sms: smsEnabled ? {
            enabled: true,
            apiKey: map['sms_api_key'] || smsConfig?.api_key || '',
            username: map['sms_username'] || smsConfig?.username || '',
            senderId: map['sms_sender_id'] || smsConfig?.sender_id || '',
            isSandbox: smsConfig?.is_sandbox ?? false,
        } : null,
        whatsapp: waEnabled ? {
            enabled: true,
            phoneNumberId: map['whatsapp_phone_number_id'] || '',
            accessToken: map['whatsapp_access_token'] || '',
            businessAccountId: map['whatsapp_business_account_id'] || '',
        } : null,
    };
}

/** Log a WhatsApp message to arms_sms_logs (reuses same table with provider='WhatsApp') */
export async function logWhatsApp(msg: {
    recipient_phone: string;
    recipient_name?: string;
    message: string;
    message_type?: string;
    tenant_id?: number;
    location_id?: number;
    status?: string;
    provider_message_id?: string;
    sent_by?: string;
}) {
    const { data, error } = await supabase.from('arms_sms_logs').insert({
        ...msg,
        provider: 'WhatsApp',
        status: msg.status || 'Sent',
        sent_at: new Date().toISOString(),
    }).select().single();
    if (error) throw error;
    return data;
}

/** Normalize phone to 254XXXXXXXXX format */
export function normalizePhoneKE(phone: string): string {
    const cleaned = phone.replace(/\s+/g, '').replace(/[^0-9+]/g, '');
    if (cleaned.startsWith('254') && cleaned.length === 12) return cleaned;
    if (cleaned.startsWith('0') && cleaned.length === 10) return '254' + cleaned.slice(1);
    if (cleaned.startsWith('+254') && cleaned.length === 13) return cleaned.slice(1);
    return cleaned;
}

/** Build a WhatsApp deep link (fallback when API not configured) */
export function buildWhatsAppDeepLink(phone: string, message: string): string {
    const normalized = normalizePhoneKE(phone);
    return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/** Replace message template placeholders */
export function fillTemplate(template: string, vars: Record<string, string>): string {
    return template
        .replace(/\{name\}/g, vars.name || '')
        .replace(/\{unit\}/g, vars.unit || '')
        .replace(/\{balance\}/g, vars.balance || '0')
        .replace(/\{location\}/g, vars.location || '')
        .replace(/\{month\}/g, vars.month || '')
        .replace(/\{due_date\}/g, vars.due_date || '5th')
        .replace(/\{phone\}/g, vars.phone || '');
}

// ============================================================
// PENALTIES — 10% of monthly rent after 5th of month if unpaid
// ============================================================

function localDateStr(d: Date = new Date()): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function localMonthStr(d: Date = new Date()): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Generate 10% flat monthly rent penalties for every unpaid/partial tenant past the 5th.
 *  ONLY applies to the current month onwards (November 2026+).
 *  Safe to call repeatedly — unique constraint prevents duplicates. */
export async function generatePenalties(locationId?: number): Promise<{ generated: number; skipped: number }> {
    const today = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const todayDay = today.getUTCDate();
    const currentMonth = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}`;

    // No penalties on or before the 5th of the month EAT (5th is the payment due date grace)
    if (todayDay < 6) return { generated: 0, skipped: 0 };

    // Only look at CURRENT month bills (November 2026 onwards by nature of running now)
    let q = supabaseAdmin.from('arms_billing')
        .select(`
            billing_id, tenant_id, location_id, rent_amount, balance, status, billing_month,
            arms_tenants(move_in_date)
        `)
        .eq('billing_month', currentMonth)
        .in('status', ['Unpaid', 'Partial'])
        .gt('balance', 0);
    if (locationId) q = (q as any).eq('location_id', locationId);
    const { data: bills } = await q;
    if (!bills || bills.length === 0) return { generated: 0, skipped: 0 };

    // Build one 10% flat penalty row per overdue tenant (dated 6th of the month)
    // EXEMPTION: Tenants who moved in on the 6th or later of currentMonth are never penalized on their move-in month
    const eligibleBills = bills.filter((b: any) => !isExemptFromMoveInPenalty(currentMonth, b.arms_tenants?.move_in_date));
    const rows = eligibleBills.map((bill: any) => {
        const rent = Number(bill.rent_amount) || 0;
        const penaltyAmt = Math.round(rent * 0.10);
        return {
            tenant_id:     bill.tenant_id,
            billing_id:    bill.billing_id,
            billing_month: currentMonth,
            penalty_date:  `${currentMonth}-06`,
            amount:        penaltyAmt,
            status:        'Active',
            reason:        `Late payment penalty (10% flat) — ${currentMonth} (after 5th)`,
        };
    }).filter(r => r.amount > 0);

    // Upsert in batches of 200 — conflict = skip (safe to call repeatedly)
    let generated = 0, skipped = 0;
    for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200);
        const { data, error } = await supabaseAdmin.from('arms_penalties')
            .upsert(batch, { onConflict: 'tenant_id,billing_month,penalty_date', ignoreDuplicates: true })
            .select('penalty_id');
        if (!error) generated += (data?.length || 0);
        else skipped += batch.length;
    }
    return { generated, skipped };
}

/** Fetch penalties with optional filters. Returns full tenant/location info. */
export async function getPenalties(opts: {
    locationId?: number;
    tenantId?: number;
    month?: string;
    status?: string;
    page?: number;
    pageSize?: number;
} = {}): Promise<{ rows: any[]; total: number; summary: { active: number; waived: number; paid: number; totalActive: number } }> {
    const { locationId, tenantId, month, status, page = 1, pageSize = 50 } = opts;
    const offset = (page - 1) * pageSize;

    let q = supabaseAdmin.from('arms_penalties')
        .select(`
            penalty_id, tenant_id, billing_id, billing_month, penalty_date,
            amount, status, reason, waived_by, waived_at, waive_reason, created_at,
            arms_tenants!inner(tenant_name, phone, unit_id,
                arms_units(unit_name,
                    arms_locations(location_id, location_name)))
        `, { count: 'exact' })
        .order('penalty_date', { ascending: false })
        .order('tenant_id', { ascending: true })
        .range(offset, offset + pageSize - 1);

    if (tenantId) q = (q as any).eq('tenant_id', tenantId);
    if (month)    q = (q as any).eq('billing_month', month);
    if (status)   q = (q as any).eq('status', status);
    if (locationId) {
        // filter via nested location
        q = (q as any).eq('arms_tenants.arms_units.arms_locations.location_id', locationId);
    }

    const { data, count, error } = await q;
    if (error) { console.error('[getPenalties]', error.message); return { rows: [], total: 0, summary: { active: 0, waived: 0, paid: 0, totalActive: 0 } }; }

    // Compute summary from ALL (not just page) — separate lightweight query
    let sq = supabaseAdmin.from('arms_penalties').select('status, amount').limit(10000);
    if (tenantId) sq = (sq as any).eq('tenant_id', tenantId);
    if (month)    sq = (sq as any).eq('billing_month', month);
    const { data: all } = await sq;
    const summary = (all || []).reduce((acc: any, r: any) => {
        const s = (r.status || '').toLowerCase();
        if (s === 'active')  { acc.active++; acc.totalActive += Number(r.amount); }
        if (s === 'waived')  { acc.waived++; }
        if (s === 'paid')    { acc.paid++; }
        return acc;
    }, { active: 0, waived: 0, paid: 0, totalActive: 0 });

    return { rows: data || [], total: count || 0, summary };
}

/** Waive a single penalty */
export async function waivePenalty(penaltyId: number, waivedBy: string, reason: string): Promise<void> {
    const { error } = await supabaseAdmin.from('arms_penalties').update({
        status:       'Waived',
        waived_by:    waivedBy,
        waived_at:    new Date().toISOString(),
        waive_reason: reason,
        updated_at:   new Date().toISOString(),
    }).eq('penalty_id', penaltyId);
    if (error) throw error;
}

/** Waive ALL active penalties for a tenant in a given month */
export async function waiveTenantPenalties(tenantId: number, month: string, waivedBy: string, reason: string): Promise<number> {
    const { data, error } = await supabaseAdmin.from('arms_penalties').update({
        status:       'Waived',
        waived_by:    waivedBy,
        waived_at:    new Date().toISOString(),
        waive_reason: reason,
        updated_at:   new Date().toISOString(),
    }).eq('tenant_id', tenantId).eq('billing_month', month).eq('status', 'Active').select('penalty_id');
    if (error) throw error;
    return data?.length || 0;
}

/** Mark active penalties for a tenant as Paid up to an explicit excess payment amount (called after payment recorded) */
export async function markPenaltiesPaid(tenantId: number, month?: string, amount?: number): Promise<void> {
    try {
        if (typeof window !== 'undefined') {
            await fetch('/api/penalties', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'mark_paid', tenantId, month, amount }),
            });
            return;
        }
    } catch {
        // fallback to direct admin if server-side
    }

    try {
        let q = supabaseAdmin.from('arms_penalties')
            .select('penalty_id, amount')
            .eq('tenant_id', tenantId)
            .eq('status', 'Active')
            .order('penalty_date', { ascending: true });
        if (month) q = q.eq('billing_month', month);
        const { data: activePens } = await q;

        if (!activePens || activePens.length === 0) return;

        let pensToClear: number[] = [];
        if (typeof amount === 'number') {
            if (amount <= 0) return; // zero excess, do NOT clear
            let rem = amount;
            for (const p of activePens) {
                const cost = p.amount || 100;
                if (rem >= cost) {
                    pensToClear.push(p.penalty_id);
                    rem -= cost;
                } else {
                    break;
                }
            }
        } else {
            // If amount omitted, do NOT clear silently
            return;
        }

        if (pensToClear.length > 0) {
            await supabaseAdmin.from('arms_penalties').update({
                status:     'Paid',
                updated_at: new Date().toISOString(),
            }).in('penalty_id', pensToClear);
        }
    } catch {
        // non-fatal
    }
}

/** Get total active penalty balance for a tenant (for payment page) */
export async function getTenantPenaltyBalance(tenantId: number): Promise<{ total: number; count: number; months: string[] }> {
    try {
        if (typeof window !== 'undefined') {
            const res = await fetch(`/api/penalties?tenantId=${tenantId}`).then(r => r.json()).catch(() => null);
            if (res && typeof res.total_penalty === 'number') {
                return {
                    total: res.total_penalty,
                    count: res.penalty_days || 0,
                    months: Array.from(new Set((res.active_penalties || []).map((p: any) => p.billing_month || ''))),
                };
            }
        }
    } catch {}

    const { data } = await supabaseAdmin.from('arms_penalties')
        .select('amount, billing_month')
        .eq('tenant_id', tenantId)
        .eq('status', 'Active');
    const rows = data || [];
    return {
        total:  rows.reduce((s: number, r: any) => s + Number(r.amount), 0),
        count:  rows.length,
        months: Array.from(new Set(rows.map((r: any) => r.billing_month as string))),
    };
}

/** Standard message templates */
export const MESSAGE_TEMPLATES = {
    rent_reminder: `Dear {name}, your rent for {unit} of KES {balance} is due by the {due_date}. Please pay promptly to avoid penalties. - ARMS`,
    overdue_notice: `Dear {name}, your rent for {unit} is OVERDUE. Outstanding balance: KES {balance}. Please pay immediately to avoid further action. - ARMS`,
    payment_received: `Dear {name}, we have received your payment of KES {balance} for {unit}. Thank you! - ARMS`,
    demand_notice: `Dear {name}, FINAL NOTICE: KES {balance} is outstanding for {unit} at {location}. Settle within 48hrs to avoid legal action. - ARMS`,
    welcome: `Welcome {name}! You are now registered as a tenant at {unit}, {location}. Your mobile app PIN is the last 6 digits of your phone number. - ARMS`,
    move_out: `Dear {name}, your tenancy at {unit} has been concluded. Thank you for staying with us. Please contact us for deposit refund details. - ARMS`,
    penalty_notice: `Dear {name}, a late payment penalty has been applied to your account for {unit}. Total outstanding: KES {balance}. - ARMS`,
};


