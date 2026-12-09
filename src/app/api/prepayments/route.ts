import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url);
        const locationIdParam = searchParams.get('locationId');
        const locationId = locationIdParam && locationIdParam !== 'all' ? parseInt(locationIdParam, 10) : null;

        // Strictly future months (> currentMonth) count as Advance Rent Prepayments
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const futureCutoff = currentMonth;
        const [cy, cm] = currentMonth.split('-').map(Number);
        const ny = cm === 12 ? cy + 1 : cy;
        const nm = cm === 12 ? 1 : cm + 1;
        const nextMonth = `${ny}-${String(nm).padStart(2, '0')}`;

        // 1. Fetch advance bills strictly for future months (> currentMonth) with amount_paid > 0
        const billsQuery = supabaseAdmin
            .from('arms_billing')
            .select('billing_id, tenant_id, billing_month, rent_amount, amount_paid, balance, status, created_at')
            .gt('billing_month', futureCutoff)
            .gt('amount_paid', 0)
            .order('billing_month', { ascending: true });

        // 2. Fetch active tenants & bills up to currentMonth to ensure consumed virtual rent isn't mislabeled as unused credit
        let tenantsQuery = supabaseAdmin
            .from('arms_tenants')
            .select('tenant_id, tenant_name, phone, monthly_rent, balance, move_in_date, billing_start_month, is_on_vacation, location_id, unit_id, arms_units(unit_name), arms_locations(location_name)')
            .eq('status', 'Active');

        if (locationId) {
            tenantsQuery = tenantsQuery.eq('location_id', locationId);
        }

        const curAndPastBillsQuery = supabaseAdmin
            .from('arms_billing')
            .select('tenant_id, billing_month, balance, status')
            .lte('billing_month', currentMonth);

        // 3. Fetch recent payments to attach payment details (receipt, method, date)
        let paymentsQuery = supabaseAdmin
            .from('arms_payments')
            .select('payment_id, tenant_id, amount, payment_method, mpesa_receipt, reference_no, payment_date, notes, location_id')
            .order('payment_date', { ascending: false })
            .limit(1000);

        if (locationId) {
            paymentsQuery = paymentsQuery.eq('location_id', locationId);
        }

        const [billsRes, tenantsRes, paymentsRes, pastBillsRes] = await Promise.all([
            billsQuery,
            tenantsQuery,
            paymentsQuery,
            curAndPastBillsQuery,
        ]);

        if (billsRes.error) throw billsRes.error;
        if (tenantsRes.error) throw tenantsRes.error;
        if (paymentsRes.error) throw paymentsRes.error;

        // Track existing real bills per tenant through currentMonth to detect unbilled virtual months
        const billedMonthsByTenant = new Map<number, Set<string>>();
        const unpaidRealDebtByTenant = new Map<number, number>();
        (pastBillsRes.data || []).forEach((b: any) => {
            if (!billedMonthsByTenant.has(b.tenant_id)) billedMonthsByTenant.set(b.tenant_id, new Set());
            billedMonthsByTenant.get(b.tenant_id)!.add(b.billing_month);
            if ((Number(b.balance) || 0) > 0) {
                unpaidRealDebtByTenant.set(
                    b.tenant_id,
                    (unpaidRealDebtByTenant.get(b.tenant_id) || 0) + Number(b.balance)
                );
            }
        });

        // Compute unbilled virtual rent obligation up to currentMonth per tenant
        const unbilledDueByTenant = new Map<number, number>();
        (tenantsRes.data || []).forEach((t: any) => {
            const rent = Number(t.monthly_rent) || 0;
            if (rent <= 0) return;
            const rawStart = t.billing_start_month || t.move_in_date;
            const startM = rawStart ? String(rawStart).slice(0, 7) : currentMonth;
            if (startM > currentMonth) return;
            const billedSet = billedMonthsByTenant.get(t.tenant_id) || new Set<string>();
            let unbilledSum = 0;
            let [sy, sm] = startM.split('-').map(Number);
            while (sy < cy || (sy === cy && sm <= cm)) {
                const mStr = `${sy}-${String(sm).padStart(2, '0')}`;
                if (!billedSet.has(mStr)) {
                    const isVac = t.is_on_vacation && ['05', '06', '07', '08'].includes(mStr.slice(5, 7));
                    unbilledSum += isVac ? Math.round(rent * 0.5 * 100) / 100 : rent;
                }
                sm++;
                if (sm > 12) { sm = 1; sy++; }
            }
            if (unbilledSum > 0) unbilledDueByTenant.set(t.tenant_id, unbilledSum);
        });

        const tenantMap = new Map<number, any>();
        tenantsRes.data?.forEach(t => tenantMap.set(t.tenant_id, t));

        // Group payments by tenant
        const tenantPaymentsMap = new Map<number, any[]>();
        paymentsRes.data?.forEach(p => {
            const list = tenantPaymentsMap.get(p.tenant_id) || [];
            list.push(p);
            tenantPaymentsMap.set(p.tenant_id, list);
        });

        // Parse advance bills into enriched records
        const advanceRecords: any[] = [];
        const seenTenantAdvance = new Set<number>();

        (billsRes.data || []).forEach(b => {
            const tenant = tenantMap.get(b.tenant_id);
            if (!tenant) return; // If filtered by location or inactive

            seenTenantAdvance.add(b.tenant_id);
            const tenantPayments = tenantPaymentsMap.get(b.tenant_id) || [];
            // Find payment that might correspond to this month or latest payment
            const matchedPay = tenantPayments.find(p => p.notes?.includes(b.billing_month)) || tenantPayments[0];

            advanceRecords.push({
                type: 'advance_bill',
                record_id: `bill_${b.billing_id}`,
                billing_id: b.billing_id,
                tenant_id: b.tenant_id,
                tenant_name: tenant.tenant_name,
                phone: tenant.phone || '',
                unit_name: tenant.arms_units?.unit_name || '-',
                location_name: tenant.arms_locations?.location_name || '-',
                location_id: tenant.location_id,
                monthly_rent: tenant.monthly_rent || b.rent_amount,
                advance_paid: b.amount_paid,
                advance_balance_remaining: b.balance,
                target_month: b.billing_month,
                status: b.status, // 'Paid' | 'Partial'
                current_tenant_balance: tenant.balance || 0,
                receipt_code: matchedPay?.mpesa_receipt || matchedPay?.reference_no || '-',
                payment_method: matchedPay?.payment_method || 'Cash',
                payment_date: matchedPay?.payment_date || b.created_at,
                notes: matchedPay?.notes || '',
                raw_payment_id: matchedPay?.payment_id || null,
            });
        });

        // 4. Only surface unallocated credits when net tenant balance is strictly negative
        //    AND still negative after subtracting any unbilled current/past virtual rent!
        const creditRecords: any[] = [];
        const seenCreditTenants = new Set<number>();
        (paymentsRes.data || []).forEach(p => {
            if (!p.notes || !p.notes.includes('[Credit:')) return;
            const m = p.notes.match(/\[Credit:(\d+(?:\.\d+)?)\]/);
            if (!m) return;
            const creditAmt = parseFloat(m[1]);
            if (creditAmt <= 0) return;

            const tenant = tenantMap.get(p.tenant_id);
            if (!tenant || seenCreditTenants.has(p.tenant_id)) return;
            if (tenant.balance === null || Number(tenant.balance) >= 0) return;

            const realDebt = unpaidRealDebtByTenant.get(p.tenant_id) || 0;
            const virtualDebt = unbilledDueByTenant.get(p.tenant_id) || 0;
            if (realDebt > 0) return; // Cannot have unallocated credit while real bills remain unpaid

            const netAvailableCredit = Math.max(0, Math.abs(Number(tenant.balance)) - virtualDebt);
            const effectiveCredit = Math.min(creditAmt, netAvailableCredit);
            if (effectiveCredit <= 0) return;
            seenCreditTenants.add(p.tenant_id);

            creditRecords.push({
                type: 'overpayment_credit',
                record_id: `pay_${p.payment_id}`,
                payment_id: p.payment_id,
                tenant_id: p.tenant_id,
                tenant_name: tenant.tenant_name,
                phone: tenant.phone || '',
                unit_name: tenant.arms_units?.unit_name || '-',
                location_name: tenant.arms_locations?.location_name || '-',
                location_id: tenant.location_id,
                monthly_rent: tenant.monthly_rent,
                advance_paid: effectiveCredit,
                advance_balance_remaining: 0,
                target_month: 'Credit Overpayment',
                status: 'Credit',
                current_tenant_balance: tenant.balance || 0,
                receipt_code: p.mpesa_receipt || p.reference_no || '-',
                payment_method: p.payment_method || 'Cash',
                payment_date: p.payment_date,
                notes: p.notes,
                raw_payment_id: p.payment_id,
            });
        });

        // Combined records
        const allPrepaymentRecords = [...advanceRecords, ...creditRecords];

        // Overall Metrics
        const totalAdvanceBillsAmount = advanceRecords.reduce((sum, r) => sum + (r.advance_paid || 0), 0);
        const totalCreditAmount = creditRecords.reduce((sum, r) => sum + (r.advance_paid || 0), 0);
        const totalPrepaymentSum = totalAdvanceBillsAmount + totalCreditAmount;

        const uniqueAdvanceTenants = new Set(allPrepaymentRecords.map(r => r.tenant_id));
        const fullyPaidMonthsCount = advanceRecords.filter(r => r.status === 'Paid').length;
        const partialAdvanceCount = advanceRecords.filter(r => r.status === 'Partial').length;

        // Specific next-month advance metrics (e.g. January 2027 when currentMonth is 2026-12)
        const nextMonthRecords = advanceRecords.filter(r => r.target_month === nextMonth);
        const nextMonthTotal = nextMonthRecords.reduce((sum, r) => sum + (r.advance_paid || 0), 0);
        const nextMonthFullyPaid = nextMonthRecords.filter(r => r.status === 'Paid').length;

        return NextResponse.json({
            success: true,
            records: allPrepaymentRecords,
            advanceBills: advanceRecords,
            creditRecords,
            metrics: {
                totalPrepaymentSum,
                totalAdvanceBillsAmount,
                totalCreditAmount,
                totalTenantsCount: uniqueAdvanceTenants.size,
                fullyPaidMonthsCount,
                partialAdvanceCount,
                currentMonth,
                nextMonth,
                nextMonthTotal,
                nextMonthCount: nextMonthRecords.length,
                nextMonthFullyPaid,
                decemberTotal: nextMonthTotal,
                decemberCount: nextMonthRecords.length,
                decemberFullyPaid: nextMonthFullyPaid,
            },
        });
    } catch (err: any) {
        console.error('Error fetching prepayments:', err);
        return NextResponse.json({ success: false, error: err.message }, { status: 500 });
    }
}
