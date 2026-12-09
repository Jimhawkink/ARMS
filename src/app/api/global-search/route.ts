import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export interface GlobalSearchResultItem {
    id: string;
    category:
        | 'tenant'
        | 'payment'
        | 'kcb_stk'
        | 'unit'
        | 'location'
        | 'penalty'
        | 'expense'
        | 'caretaker';
    title: string;
    subtitle: string;
    badge: string;
    tone: 'blue' | 'emerald' | 'purple' | 'amber' | 'rose' | 'cyan';
    href: string;
    requiredPerm: string | null;
}

const fmt = (n: number) => `KES ${(Number(n) || 0).toLocaleString('en-KE')}`;

/**
 * Unified omnibox search API across tenants, payments, KCB STK prompts,
 * units, estates, late penalties, operating expenses, and caretakers.
 */
export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url);
        const rawQ = (searchParams.get('q') || '').trim();
        const locationIdParam = searchParams.get('locationId');
        const locationId = locationIdParam ? Number(locationIdParam) : null;

        if (!rawQ || rawQ.length < 2) {
            return NextResponse.json({ results: [], counts: {} });
        }

        // Sanitize PostgREST .or() filter punctuation cleanly
        const q = rawQ.replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!q) {
            return NextResponse.json({ results: [], counts: {} });
        }
        const like = `%${q}%`;

        let tenQ = supabaseAdmin
            .from('arms_tenants')
            .select('tenant_id, tenant_name, phone, email, id_number, balance, status, location_id, arms_units(unit_name), arms_locations(location_name)')
            .or(`tenant_name.ilike.${like},phone.ilike.${like},email.ilike.${like},id_number.ilike.${like}`)
            .limit(8);

        let payQ = supabaseAdmin
            .from('arms_payments')
            .select('payment_id, amount, payment_method, mpesa_receipt, mpesa_phone, reference_no, payment_date, notes, location_id, arms_tenants(tenant_name, phone, arms_units(unit_name)), arms_locations(location_name)')
            .or(`mpesa_receipt.ilike.${like},reference_no.ilike.${like},mpesa_phone.ilike.${like},payment_method.ilike.${like},notes.ilike.${like}`)
            .order('payment_date', { ascending: false })
            .limit(8);

        let stkQ = supabaseAdmin
            .from('arms_kcb_stk_requests')
            .select('checkout_request_id, invoice_number, mpesa_receipt, phone, amount, amount_paid, status, result_desc, created_at, location_id, arms_tenants(tenant_name, arms_units(unit_name))')
            .or(`checkout_request_id.ilike.${like},invoice_number.ilike.${like},mpesa_receipt.ilike.${like},phone.ilike.${like},result_desc.ilike.${like}`)
            .order('created_at', { ascending: false })
            .limit(6);

        let unitQ = supabaseAdmin
            .from('arms_units')
            .select('unit_id, unit_name, unit_type, floor_number, monthly_rent, status, location_id, arms_locations(location_name)')
            .eq('active', true)
            .or(`unit_name.ilike.${like},unit_type.ilike.${like},floor_number.ilike.${like}`)
            .limit(8);

        const locQ = supabaseAdmin
            .from('arms_locations')
            .select('location_id, location_name, address, description')
            .eq('active', true)
            .or(`location_name.ilike.${like},address.ilike.${like},description.ilike.${like}`)
            .limit(6);

        let penQ = supabaseAdmin
            .from('arms_penalties')
            .select('penalty_id, tenant_id, billing_month, amount, status, reason, penalty_date, location_id, arms_tenants(tenant_name, phone, arms_units(unit_name))')
            .or(`billing_month.ilike.${like},reason.ilike.${like},status.ilike.${like}`)
            .order('penalty_date', { ascending: false })
            .limit(6);

        let expQ = supabaseAdmin
            .from('arms_expenses')
            .select('expense_id, category, description, vendor, receipt_number, amount, expense_date, location_id, arms_locations(location_name)')
            .or(`category.ilike.${like},description.ilike.${like},vendor.ilike.${like},receipt_number.ilike.${like}`)
            .order('expense_date', { ascending: false })
            .limit(5);

        let ctQ = supabaseAdmin
            .from('arms_caretakers')
            .select('caretaker_id, caretaker_name, phone, role, location_id, arms_locations(location_name)')
            .eq('is_active', true)
            .or(`caretaker_name.ilike.${like},phone.ilike.${like},role.ilike.${like}`)
            .limit(5);

        if (locationId && !Number.isNaN(locationId)) {
            tenQ = tenQ.eq('location_id', locationId);
            payQ = payQ.eq('location_id', locationId);
            stkQ = stkQ.eq('location_id', locationId);
            unitQ = unitQ.eq('location_id', locationId);
            penQ = penQ.eq('location_id', locationId);
            expQ = expQ.eq('location_id', locationId);
            ctQ = ctQ.eq('location_id', locationId);
        }

        const [tenRes, payRes, stkRes, unitRes, locRes, penRes, expRes, ctRes] = await Promise.all([
            tenQ,
            payQ,
            stkQ,
            unitQ,
            locQ,
            penQ,
            expQ,
            ctQ,
        ]);

        // Also include recent payments & KCB STK telemetry for matched tenants cleanly
        const matchedTenantIds = (tenRes.data || []).map((t: any) => t.tenant_id).filter(Boolean);
        let tenantPayRows: any[] = [];
        let tenantStkRows: any[] = [];
        if (matchedTenantIds.length > 0) {
            let tPayQ = supabaseAdmin
                .from('arms_payments')
                .select('payment_id, amount, payment_method, mpesa_receipt, mpesa_phone, reference_no, payment_date, notes, location_id, arms_tenants(tenant_name, phone, arms_units(unit_name)), arms_locations(location_name)')
                .in('tenant_id', matchedTenantIds)
                .order('payment_date', { ascending: false })
                .limit(6);

            let tStkQ = supabaseAdmin
                .from('arms_kcb_stk_requests')
                .select('checkout_request_id, invoice_number, mpesa_receipt, phone, amount, amount_paid, status, result_desc, created_at, location_id, arms_tenants(tenant_name, arms_units(unit_name))')
                .in('tenant_id', matchedTenantIds)
                .order('created_at', { ascending: false })
                .limit(5);

            if (locationId && !Number.isNaN(locationId)) {
                tPayQ = tPayQ.eq('location_id', locationId);
                tStkQ = tStkQ.eq('location_id', locationId);
            }

            const [tPayRes, tStkRes] = await Promise.all([tPayQ, tStkQ]);
            tenantPayRows = tPayRes.data || [];
            tenantStkRows = tStkRes.data || [];
        }

        const mergedPayments: any[] = [];
        const seenPayIds = new Set<number>();
        for (const p of [...(payRes.data || []), ...tenantPayRows]) {
            if (!seenPayIds.has(p.payment_id)) {
                seenPayIds.add(p.payment_id);
                mergedPayments.push(p);
            }
        }

        const mergedStks: any[] = [];
        const seenStkIds = new Set<string>();
        for (const s of [...(stkRes.data || []), ...tenantStkRows]) {
            const key = String(s.checkout_request_id || '');
            if (key && !seenStkIds.has(key)) {
                seenStkIds.add(key);
                mergedStks.push(s);
            }
        }

        const results: GlobalSearchResultItem[] = [];

        // 1. Tenants
        for (const t of tenRes.data || []) {
            const bal = Number((t as any).balance || 0);
            const unit = (t as any).arms_units?.unit_name || 'No Unit';
            const loc = (t as any).arms_locations?.location_name || 'Estate';
            results.push({
                id: `tenant-${t.tenant_id}`,
                category: 'tenant',
                title: t.tenant_name || `Tenant #${t.tenant_id}`,
                subtitle: `${unit} · ${loc} · ${t.phone || 'No phone'}`,
                badge: bal > 0 ? `Due ${fmt(bal)}` : bal < 0 ? `Credit ${fmt(Math.abs(bal))}` : 'Paid Up',
                tone: bal > 0 ? 'rose' : 'emerald',
                href: `/dashboard/tenants?search=${encodeURIComponent(t.tenant_name || '')}`,
                requiredPerm: 'can_manage_tenants',
            });
        }

        // 2. Payments & Receipts
        for (const p of mergedPayments.slice(0, 10)) {
            const tenant = (p as any).arms_tenants;
            const rec = p.mpesa_receipt || p.reference_no || `PAY-${p.payment_id}`;
            const isKcb =
                String(p.payment_method || '').toLowerCase().includes('kcb') ||
                String(p.notes || '').toLowerCase().includes('kcb');
            const targetBase = isKcb ? '/dashboard/kcb-transactions' : '/dashboard/payments';
            const datePart = p.payment_date ? `${String(p.payment_date).slice(0, 10)} · ` : '';
            results.push({
                id: `pay-${p.payment_id}`,
                category: 'payment',
                title: `${rec} · ${fmt(p.amount)}`,
                subtitle: `${datePart}${tenant?.tenant_name || 'Tenant'} (${tenant?.arms_units?.unit_name || '—'}) · ${p.payment_method || 'Payment'}`,
                badge: isKcb ? 'KCB Buni' : p.payment_method || 'Receipt',
                tone: isKcb ? 'cyan' : 'emerald',
                href: `${targetBase}?search=${encodeURIComponent(rec)}`,
                requiredPerm: 'can_record_payments',
            });
        }

        // 3. KCB STK Push Telemetry
        for (const s of mergedStks.slice(0, 8)) {
            const tenant = (s as any).arms_tenants;
            const searchTerm = s.mpesa_receipt || s.checkout_request_id || s.phone || rawQ;
            const st = String(s.status || 'Pending').toLowerCase();
            const datePart = s.created_at ? `${String(s.created_at).slice(0, 10)} · ` : '';
            results.push({
                id: `stk-${s.checkout_request_id}`,
                category: 'kcb_stk',
                title: `STK: ${s.mpesa_receipt || s.checkout_request_id?.slice(0, 18) || s.phone}`,
                subtitle: `${datePart}${tenant?.tenant_name || s.phone || 'Tenant'} · ${s.result_desc || s.status || 'Pending'}`,
                badge: `${s.status || 'Pending'} · ${fmt(s.amount_paid || s.amount || 0)}`,
                tone: st === 'completed' || st === 'success' ? 'emerald' : st === 'failed' ? 'rose' : 'blue',
                href: `/dashboard/kcb-transactions?search=${encodeURIComponent(searchTerm)}`,
                requiredPerm: 'can_record_payments',
            });
        }

        // 4. Units & Rooms
        for (const u of unitRes.data || []) {
            const loc = (u as any).arms_locations?.location_name || 'Estate';
            const occ = String(u.status || '').toLowerCase() === 'occupied';
            results.push({
                id: `unit-${u.unit_id}`,
                category: 'unit',
                title: `Room / Unit ${u.unit_name}`,
                subtitle: `${loc} · ${u.unit_type || 'Standard'} · Rent ${fmt(u.monthly_rent)}`,
                badge: u.status || (occ ? 'Occupied' : 'Vacant'),
                tone: occ ? 'blue' : 'amber',
                href: `/dashboard/units?search=${encodeURIComponent(u.unit_name || '')}`,
                requiredPerm: 'can_manage_units',
            });
        }

        // 5. Locations / Estates
        for (const l of locRes.data || []) {
            results.push({
                id: `loc-${l.location_id}`,
                category: 'location',
                title: l.location_name,
                subtitle: l.address || l.description || 'Property Estate',
                badge: 'Estate',
                tone: 'purple',
                href: `/dashboard/locations?search=${encodeURIComponent(l.location_name || '')}`,
                requiredPerm: 'can_manage_units',
            });
        }

        // 6. Penalties
        for (const pen of penRes.data || []) {
            const tenant = (pen as any).arms_tenants;
            const searchTarget = tenant?.tenant_name || pen.billing_month || rawQ;
            results.push({
                id: `pen-${pen.penalty_id}`,
                category: 'penalty',
                title: `${tenant?.tenant_name || `Tenant #${pen.tenant_id}`} · +${fmt(pen.amount)}`,
                subtitle: `${pen.billing_month || ''} · ${pen.reason || '10% Late Rent Penalty'}`,
                badge: pen.status || 'Active',
                tone: String(pen.status || '').toLowerCase() === 'paid' ? 'emerald' : 'rose',
                href: `/dashboard/penalties?search=${encodeURIComponent(searchTarget)}`,
                requiredPerm: 'can_view_reports',
            });
        }

        // 7. Expenses
        for (const ex of expRes.data || []) {
            const loc = (ex as any).arms_locations?.location_name || 'Portfolio';
            results.push({
                id: `exp-${ex.expense_id}`,
                category: 'expense',
                title: `${ex.category || 'Expense'}: ${fmt(ex.amount)}`,
                subtitle: `${loc} · ${ex.description || ex.vendor || ex.expense_date}`,
                badge: ex.receipt_number || 'Expense',
                tone: 'amber',
                href: `/dashboard/expenses?search=${encodeURIComponent(ex.description || ex.category || rawQ)}`,
                requiredPerm: 'can_manage_expenses',
            });
        }

        // 8. Caretakers & Staff
        for (const ct of ctRes.data || []) {
            const loc = (ct as any).arms_locations?.location_name || 'Estate Staff';
            results.push({
                id: `ct-${ct.caretaker_id}`,
                category: 'caretaker',
                title: ct.caretaker_name,
                subtitle: `${ct.role || 'Caretaker'} · ${loc} · ${ct.phone || ''}`,
                badge: 'Staff',
                tone: 'purple',
                href: `/dashboard/caretakers?search=${encodeURIComponent(ct.caretaker_name || '')}`,
                requiredPerm: 'can_manage_caretakers',
            });
        }

        return NextResponse.json({
            query: rawQ,
            results,
            total: results.length,
        });
    } catch (err: any) {
        console.error('[Global Search API] Error:', err?.message || err);
        return NextResponse.json({ error: err?.message || 'Search failed', results: [] }, { status: 500 });
    }
}
