import { NextRequest, NextResponse } from 'next/server';
import {
    supabaseAdmin,
    isExemptFromMoveInPenalty,
    getTenantMonthlyRentForMonth,
    getEffectiveRent,
    calculateMoveInProratedRent,
} from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Always compute dates in Nairobi time (EAT = UTC+3)
function getNairobiNow(): Date {
    const now = new Date();
    return new Date(now.getTime() + 3 * 60 * 60 * 1000);
}
function localMonthStr(d: Date = getNairobiNow()) {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function parseTagNumber(notes: string | null | undefined, tag: string): number {
    if (!notes) return 0;
    const m = notes.match(new RegExp(`\\[${tag}:(\\d+(?:\\.\\d+)?)\\]`, 'i'));
    return m ? parseFloat(m[1]) : 0;
}

function stripNonRentAdjustments(notes: string | null | undefined): string {
    if (!notes) return '';
    return notes.replace(/\[ADJUSTMENT:[^\]]+\]/gi, '').trim();
}

/** Parses payment timestamp in UTC ms using Kenya local time for bare YYYY-MM-DD strings. */
function getPaymentMs(paymentDate: string | null | undefined): number {
    if (!paymentDate) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
        return new Date(`${paymentDate}T12:00:00+03:00`).getTime();
    }
    const ms = new Date(paymentDate).getTime();
    return isNaN(ms) ? 0 : ms;
}

function computeExpectedRentForTenant(t: any, month: string): { rentAmount: number; expectedPenalty: number; isShared: boolean } {
    const tenantMonthlyRent = Number(t.monthly_rent) || 0;
    const unitMonthlyRent = Number(t.arms_units?.monthly_rent) || 0;
    const rentOnlyNotes = stripNonRentAdjustments(t.notes);
    const nominalRent = getTenantMonthlyRentForMonth(tenantMonthlyRent, rentOnlyNotes, month);
    const effRent = getEffectiveRent(nominalRent, month, Boolean(t.is_on_vacation));
    const proration = calculateMoveInProratedRent(effRent, month, t.move_in_date);
    const isExempt = isExemptFromMoveInPenalty(month, t.move_in_date);
    const expectedPenalty = isExempt ? 0 : Math.round(proration.rentAmount * 0.10);
    const isShared = Boolean(
        (t.notes && t.notes.includes('[COMRADES:')) ||
        (unitMonthlyRent > 0 && tenantMonthlyRent > 0 && tenantMonthlyRent !== unitMonthlyRent)
    );
    return { rentAmount: proration.rentAmount, expectedPenalty, isShared };
}

/**
 * Unified, audit-grade 10% late penalty sync for a given billing month.
 * Handles:
 *  - Active tenants WITH or WITHOUT materialized arms_billing rows (virtual bills)
 *  - Tenants who still owe rent after the 5th grace deadline
 *  - Tenants who paid rent late ON or AFTER the 6th (status = Paid on bill, yet paid past 5th!)
 *  - Move-in exemptions (>= 6th of move-in month), vacation 50%, and shared/comrade rent
 *  - Safe ignoreDuplicates so Waived / Paid / Edited penalties are never clobbered
 */
async function syncPenaltiesForMonth(opts: {
    targetMonth: string;
    locationId?: number;
    tenantId?: number;
}): Promise<{ generated: number; skipped: number; exemptCleaned: number; message?: string }> {
    const { targetMonth, locationId, tenantId } = opts;

    const today = getNairobiNow();
    const todayDay = today.getUTCDate();
    const currentMonth = localMonthStr(today);

    if (targetMonth < '2026-11') {
        return { generated: 0, skipped: 0, exemptCleaned: 0, message: '10% penalty policy applies from November 2026 onwards.' };
    }

    if (targetMonth > currentMonth) {
        return { generated: 0, skipped: 0, exemptCleaned: 0, message: 'Future month — no penalties due.' };
    }

    // Rent is due by 5th midnight EAT. Grace period active 1st..5th for currentMonth.
    if (targetMonth === currentMonth && todayDay < 6) {
        let cleanQ = supabaseAdmin
            .from('arms_penalties')
            .delete()
            .eq('billing_month', targetMonth)
            .lt('penalty_date', `${targetMonth}-06`);
        if (tenantId) cleanQ = cleanQ.eq('tenant_id', tenantId);
        await cleanQ;

        return {
            generated: 0,
            skipped: 0,
            exemptCleaned: 0,
            message: 'Before 6th — grace period active until 5th midnight. No penalties yet.',
        };
    }

    // Also remove any accidental penalties dated before 6th for targetMonth
    let pre6Q = supabaseAdmin
        .from('arms_penalties')
        .delete()
        .eq('billing_month', targetMonth)
        .lt('penalty_date', `${targetMonth}-06`);
    if (tenantId) pre6Q = pre6Q.eq('tenant_id', tenantId);
    await pre6Q;

    // 1. Fetch ALL Active tenants in scope (including unbilled / virtual rent tenants & 6th-of-month payers)
    let tQ = supabaseAdmin
        .from('arms_tenants')
        .select('tenant_id, tenant_name, phone, monthly_rent, balance, status, location_id, unit_id, notes, is_on_vacation, move_in_date, move_out_date, billing_start_month, created_at, arms_units(unit_id, unit_name, monthly_rent)')
        .eq('status', 'Active')
        .limit(10000);
    if (tenantId) tQ = tQ.eq('tenant_id', tenantId);
    if (locationId) tQ = tQ.eq('location_id', locationId);

    const { data: allTenants, error: tErr } = await tQ;
    if (tErr) throw tErr;
    if (!allTenants || allTenants.length === 0) {
        return { generated: 0, skipped: 0, exemptCleaned: 0 };
    }

    const activeTenants = allTenants.filter((t: any) => {
        if (t.move_out_date && t.move_out_date.slice(0, 7) < targetMonth) return false;
        const rawStart = t.billing_start_month || t.move_in_date || t.created_at?.slice(0, 10);
        const startMonth = rawStart ? rawStart.slice(0, 7) : targetMonth;
        return startMonth <= targetMonth && (Number(t.monthly_rent) || 0) > 0;
    });

    if (activeTenants.length === 0) {
        return { generated: 0, skipped: 0, exemptCleaned: 0 };
    }

    const activeIds = activeTenants.map((t: any) => t.tenant_id);

    // 2. Fetch existing penalties, bills, and payments for these tenants in chunks
    const existingPenMap = new Map<number, any[]>();
    const billsByTenant = new Map<number, any[]>();
    const paymentsByTenant = new Map<number, any[]>();

    for (let i = 0; i < activeIds.length; i += 200) {
        const chunk = activeIds.slice(i, i + 200);
        const [pRes, bRes, payRes] = await Promise.all([
            supabaseAdmin
                .from('arms_penalties')
                .select('penalty_id, tenant_id, billing_id, billing_month, penalty_date, amount, status')
                .eq('billing_month', targetMonth)
                .in('tenant_id', chunk),
            supabaseAdmin
                .from('arms_billing')
                .select('billing_id, tenant_id, billing_month, rent_amount, amount_paid, balance, status')
                .in('tenant_id', chunk),
            supabaseAdmin
                .from('arms_payments')
                .select('payment_id, tenant_id, billing_id, amount, payment_date, notes')
                .in('tenant_id', chunk),
        ]);

        (pRes.data || []).forEach((r: any) => {
            if (!existingPenMap.has(r.tenant_id)) existingPenMap.set(r.tenant_id, []);
            existingPenMap.get(r.tenant_id)!.push(r);
        });
        (bRes.data || []).forEach((b: any) => {
            if (!billsByTenant.has(b.tenant_id)) billsByTenant.set(b.tenant_id, []);
            billsByTenant.get(b.tenant_id)!.push(b);
        });
        (payRes.data || []).forEach((pmt: any) => {
            if (!paymentsByTenant.has(pmt.tenant_id)) paymentsByTenant.set(pmt.tenant_id, []);
            paymentsByTenant.get(pmt.tenant_id)!.push(pmt);
        });
    }

    // Cutoff is exact midnight entering the 6th in Nairobi EAT (+03:00)
    const graceCutoffMs = new Date(`${targetMonth}-06T00:00:00+03:00`).getTime();
    const nextMonthStartMs = (() => {
        const [y, m] = targetMonth.split('-').map(Number);
        const ny = m === 12 ? y + 1 : y;
        const nm = m === 12 ? 1 : m + 1;
        return new Date(`${ny}-${String(nm).padStart(2, '0')}-01T00:00:00+03:00`).getTime();
    })();

    const exemptTenantIds: number[] = [];
    const rowsToInsert: any[] = [];
    let skippedExisting = 0;

    for (const t of activeTenants) {
        // Check move-in exemption (day >= 6 in targetMonth)
        if (isExemptFromMoveInPenalty(targetMonth, t.move_in_date)) {
            exemptTenantIds.push(t.tenant_id);
            continue;
        }

        // Never duplicate or clobber ANY existing penalty row (Active, Waived, Paid, or custom edited) for targetMonth
        const existingForMonth = existingPenMap.get(t.tenant_id) || [];
        if (existingForMonth.length > 0) {
            skippedExisting++;
            continue;
        }

        const { rentAmount: baseRentForMonth, expectedPenalty } = computeExpectedRentForTenant(t, targetMonth);
        if (expectedPenalty <= 0 || baseRentForMonth <= 0) continue;

        const tBills = billsByTenant.get(t.tenant_id) || [];
        const tPayments = paymentsByTenant.get(t.tenant_id) || [];

        const targetBill = tBills.find((b: any) => b.billing_month === targetMonth);
        const curBillBalance = targetBill ? Math.max(0, Number(targetBill.balance) || 0) : baseRentForMonth;
        const curBillPaid = targetBill ? Math.max(0, Number(targetBill.amount_paid) || 0) : 0;

        // Payments made strictly ON or AFTER the 6th (>= targetMonth-06 00:00 EAT)
        // Subtract any Advance bills paid for months > targetMonth so early next-month prepayments don't look like late rent!
        const advPaidBeyondTarget = tBills
            .filter((b: any) => b.billing_month > targetMonth)
            .reduce((s: number, b: any) => s + Math.max(0, Number(b.amount_paid) || 0), 0);

        const latePaymentsList = tPayments.filter((p: any) => {
            const ms = getPaymentMs(p.payment_date);
            // Ignore payments from months AFTER targetMonth unless we are auditing targetMonth directly;
            // specifically count payments made from 6th of targetMonth through end of targetMonth (or later if clearing targetMonth)
            return ms >= graceCutoffMs;
        });

        let rawLateRentPaid = 0;
        let explicitLatePenaltyPaid = 0;
        let advanceTaggedLatePaid = 0;

        for (const p of latePaymentsList) {
            const pAmt = Math.max(0, Number(p.amount) || 0);
            const penClr = Math.min(pAmt, parseTagNumber(p.notes, 'PenaltyCleared'));
            const monthMatch = p.notes?.match(/\[Month: (\d{4}-\d{2})\]/);
            const taggedFutureMonth = Boolean(monthMatch && monthMatch[1] > targetMonth);

            explicitLatePenaltyPaid += penClr;
            const rentPart = Math.max(0, pAmt - penClr);

            // If this payment was explicitly for a future month AND targetMonth is not missing payments prior to cutoff
            if (taggedFutureMonth && getPaymentMs(p.payment_date) >= nextMonthStartMs) {
                continue;
            }
            if (taggedFutureMonth) {
                advanceTaggedLatePaid += rentPart;
            } else {
                rawLateRentPaid += rentPart;
            }
        }

        // Net rent payments received on/after 6th of targetMonth that applied up through targetMonth
        const lateRentAppliedThroughTarget = Math.max(
            0,
            rawLateRentPaid - Math.max(0, advPaidBeyondTarget - advanceTaggedLatePaid)
        );

        // Determine if tenant WAS unpaid (or underpaid on base rent) at the 5th grace cutoff:
        // Case A: Still owes rent balance on targetMonth right now (and didn't already pay full baseRent before the 6th!)
        //   e.g. Paid baseRent before 6th and later added utility charges -> paidBeforeCutoffCoveredBaseRent!
        // Case B: Bill balance is 0 right now (Status = 'Paid'), YET rent was cleared using payment(s) made ON or AFTER 6th!
        const paidBeforeCutoffTotal = tPayments
            .filter((p: any) => getPaymentMs(p.payment_date) < graceCutoffMs)
            .reduce((s: number, p: any) => {
                const pAmt = Math.max(0, Number(p.amount) || 0);
                const penClr = Math.min(pAmt, parseTagNumber(p.notes, 'PenaltyCleared'));
                return s + Math.max(0, pAmt - penClr);
            }, 0);

        // Compute total rent paid for targetMonth BEFORE the 6th:
        // Amount currently settled on targetMonth MINUS late payments that fell on/after 6th (for months <= targetMonth)
        const unpaidPriorMonthsNow = tBills
            .filter((b: any) => b.billing_month < targetMonth && (Number(b.balance) || 0) > 0)
            .reduce((s: number, b: any) => s + (Number(b.balance) || 0), 0);

        // How much of targetMonth's rent (baseRentForMonth) remained unpaid at 00:00 EAT on the 6th?
        // Notice: at 6th 00:00, remaining unpaid = curBillBalance + portion of curBillPaid covered by late payments!
        const settledBefore6thOnTargetBill = Math.max(0, curBillPaid - lateRentAppliedThroughTarget);
        const unpaidAtGraceOnTarget = Math.max(0, baseRentForMonth - settledBefore6thOnTargetBill);

        // Also respect pure cumulative ledger when tenant has NO billing rows yet (virtual months)
        const hasUnbilledOnly = !targetBill;
        let isEligibleLate = false;

        if (unpaidAtGraceOnTarget > 1) {
            // Double check: if tenant has a pre-6th overpayment/credit not yet applied to virtual curBillPaid
            if (hasUnbilledOnly) {
                const rawStart = t.billing_start_month || t.move_in_date || t.created_at?.slice(0, 10);
                const startM = rawStart ? rawStart.slice(0, 7) : targetMonth;
                let totalExpectedThroughTarget = 0;
                const billMap = new Map(tBills.map((b: any) => [b.billing_month, b]));
                let [sy, sm] = startM.split('-').map(Number);
                const [ey, em] = targetMonth.split('-').map(Number);
                while (sy < ey || (sy === ey && sm <= em)) {
                    const mKey = `${sy}-${String(sm).padStart(2, '0')}`;
                    const bRow = billMap.get(mKey);
                    if (bRow) {
                        totalExpectedThroughTarget += Math.max(0, (Number(bRow.amount_paid) || 0) + (Number(bRow.balance) || 0));
                    } else {
                        totalExpectedThroughTarget += computeExpectedRentForTenant(t, mKey).rentAmount;
                    }
                    sm++;
                    if (sm > 12) { sm = 1; sy++; }
                }
                const unpaidCumulativeAtGrace = Math.max(0, totalExpectedThroughTarget - paidBeforeCutoffTotal);
                isEligibleLate = unpaidCumulativeAtGrace > 1;
            } else {
                // Existing real bill on targetMonth: verify they weren't paid up before 6th!
                // Wait: what if payment happened on 5th (settledBefore6thOnTargetBill >= baseRentForMonth)? Then unpaidAtGraceOnTarget <= 1 -> false!
                // What if tenant paid full rent on 6th? Then lateRentAppliedThroughTarget >= baseRentForMonth -> settledBefore6thOnTargetBill = 0 -> unpaidAtGraceOnTarget = baseRentForMonth -> TRUE!
                // What if tenant still has curBillBalance > 0 and no pre-6th payment covered baseRentForMonth -> TRUE!
                isEligibleLate = curBillBalance > 1 || (lateRentAppliedThroughTarget > 1 && unpaidPriorMonthsNow === 0) || (lateRentAppliedThroughTarget > 1 && unpaidAtGraceOnTarget > 1);
            }
        }

        if (!isEligibleLate) continue;

        // Check if tenant ALREADY paid enough extra beyond ALL rent bills to cover the 10% penalty!
        const totalUnpaidAcrossAllBills = tBills.reduce(
            (s: number, b: any) => s + Math.max(0, Number(b.balance) || 0),
            0
        );
        const lateCreditTags = latePaymentsList.reduce(
            (s: number, p: any) => s + parseTagNumber(p.notes, 'Credit'),
            0
        );
        const negativeCredit = totalUnpaidAcrossAllBills <= 1 ? Math.max(0, -(Number(t.balance) || 0)) : 0;
        const alreadyPaidWithPenalty =
            explicitLatePenaltyPaid >= expectedPenalty - 1 ||
            (totalUnpaidAcrossAllBills <= 1 && Math.max(lateCreditTags, negativeCredit) >= expectedPenalty - 1);

        rowsToInsert.push({
            tenant_id: t.tenant_id,
            billing_id: targetBill?.billing_id || null,
            billing_month: targetMonth,
            penalty_date: `${targetMonth}-06`,
            amount: expectedPenalty,
            status: alreadyPaidWithPenalty ? 'Paid' : 'Active',
            reason: alreadyPaidWithPenalty
                ? `Late rent penalty (10% flat — settled after 5th) — ${targetMonth}`
                : curBillBalance <= 1
                ? `Late rent penalty (10% flat — rent paid after 5th grace period) — ${targetMonth}`
                : `Late rent penalty (10% flat) — ${targetMonth} (after 5th grace period)`,
        });
    }

    // Delete any exempt move-in penalty rows safely
    let exemptCleaned = 0;
    if (exemptTenantIds.length > 0) {
        const { data: delRes } = await supabaseAdmin
            .from('arms_penalties')
            .delete()
            .in('tenant_id', exemptTenantIds)
            .eq('billing_month', targetMonth)
            .select('penalty_id');
        exemptCleaned = delRes?.length || 0;
    }

    // Safe insert (ignoreDuplicates: true preserves Paid / Waived / edited penalties!)
    let generated = 0;
    for (let i = 0; i < rowsToInsert.length; i += 200) {
        const batch = rowsToInsert.slice(i, i + 200);
        const { data, error } = await supabaseAdmin
            .from('arms_penalties')
            .upsert(batch, {
                onConflict: 'tenant_id,billing_month,penalty_date',
                ignoreDuplicates: true,
            })
            .select('penalty_id');
        if (!error) generated += data?.length || 0;
    }

    return {
        generated,
        skipped: skippedExisting,
        exemptCleaned,
    };
}

// ─── POST /api/penalties  → generate penalties starting from 6th (10% flat monthly rent) ──────
export async function POST(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}));
        const locationId: number | undefined = body.locationId ? Number(body.locationId) : undefined;
        const tenantId: number | undefined = body.tenantId ? Number(body.tenantId) : undefined;
        const targetMonth: string = body.month || localMonthStr(getNairobiNow());

        const result = await syncPenaltiesForMonth({ targetMonth, locationId, tenantId });

        if (result.message && result.generated === 0) {
            return NextResponse.json({
                generated: 0,
                skipped: result.skipped,
                message: result.message,
            });
        }

        return NextResponse.json({
            generated: result.generated,
            skipped: result.skipped,
            exempt_cleaned: result.exemptCleaned,
            month: targetMonth,
            penalty_rate: '10%',
            penalty_date: `${targetMonth}-06`,
        });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

// ─── GET /api/penalties  → Intelligent Tenant Penalty Rollup ───────────────────
export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url);
        const tenantId = searchParams.get('tenantId') ? Number(searchParams.get('tenantId')) : undefined;
        const today = getNairobiNow();
        const todayDay = today.getUTCDate();
        const currentMonth = localMonthStr(today);

        // ── Single Tenant Mode (e.g. for Pay Rent Modal) ──────────────────────
        if (tenantId) {
            try {
                if (currentMonth > '2026-11') {
                    await syncPenaltiesForMonth({ targetMonth: '2026-11', tenantId });
                }
                if (todayDay >= 6) {
                    await syncPenaltiesForMonth({ targetMonth: currentMonth, tenantId });
                }
            } catch {
                // non-fatal
            }

            const { data: tenantPens, error: penErr } = await supabaseAdmin
                .from('arms_penalties')
                .select('*')
                .eq('tenant_id', tenantId)
                .order('penalty_date', { ascending: true });

            if (penErr) return NextResponse.json({ error: penErr.message }, { status: 500 });

            const allPens = tenantPens || [];
            const activePensRaw = allPens.filter((p) => p.status === 'Active');
            if (activePensRaw.length > 0) {
                const { data: tenantRow } = await supabaseAdmin
                    .from('arms_tenants')
                    .select('tenant_id, monthly_rent, notes, is_on_vacation, move_in_date, arms_units(monthly_rent)')
                    .eq('tenant_id', tenantId)
                    .maybeSingle();

                if (tenantRow) {
                    for (const pen of activePensRaw) {
                        if (isExemptFromMoveInPenalty(pen.billing_month, tenantRow.move_in_date)) {
                            await supabaseAdmin.from('arms_penalties').delete().eq('penalty_id', pen.penalty_id);
                            pen.status = 'Deleted';
                            continue;
                        }
                        const { expectedPenalty } = computeExpectedRentForTenant(tenantRow, pen.billing_month);
                        // Only auto-align auto-generated flat fee rows (not manually overridden custom penalties)
                        if (
                            expectedPenalty > 0 &&
                            expectedPenalty !== Number(pen.amount) &&
                            (!pen.reason || pen.reason.startsWith('Late'))
                        ) {
                            pen.amount = expectedPenalty;
                            await supabaseAdmin
                                .from('arms_penalties')
                                .update({ amount: expectedPenalty, updated_at: new Date().toISOString() })
                                .eq('penalty_id', pen.penalty_id);
                        }
                    }
                }
            }

            const activePens = allPens.filter((p) => p.status === 'Active');
            const penTotal = activePens.reduce((s, p) => s + Number(p.amount), 0);
            const penDays = activePens.length;
            const penDates = activePens.map((p) => p.penalty_date);

            return NextResponse.json({
                tenant_id: tenantId,
                penalty_days: penDays,
                total_penalty: penTotal,
                penalty_dates: penDates,
                active_penalties: activePens,
                penalties: allPens.filter((p) => p.status !== 'Deleted'),
                penalty_rate: '10%',
                daily_rate: 0,
            });
        }

        const hasExplicitMonth = Boolean(searchParams.get('month'));
        const month = searchParams.get('month') || currentMonth;
        const locationId = searchParams.get('locationId') ? Number(searchParams.get('locationId')) : undefined;

        // 1. Auto-sync penalties seamlessly for the requested month (if eligible: >= Nov 2026 & past 5th)
        if (month >= '2026-11' && (month < currentMonth || (month === currentMonth && todayDay >= 6))) {
            try {
                await syncPenaltiesForMonth({ targetMonth: month, locationId });
            } catch (syncErr) {
                console.error('Error auto-syncing penalties:', syncErr);
            }
        }

        // 2. Fetch all penalties for this month (or all Active >= Nov 2026 when querying global summary without ?month=)
        let billQ = supabaseAdmin
            .from('arms_billing')
            .select('billing_id, tenant_id, location_id, unit_id, rent_amount, amount_paid, balance, status, billing_month')
            .eq('billing_month', month)
            .limit(10000);
        if (locationId) billQ = (billQ as any).eq('location_id', locationId);

        let penQ = supabaseAdmin
            .from('arms_penalties')
            .select('penalty_id, tenant_id, billing_month, penalty_date, amount, status, reason, waived_by, waived_at, waive_reason')
            .limit(10000);
        penQ = hasExplicitMonth
            ? (penQ as any).eq('billing_month', month)
            : (penQ as any).gte('billing_month', '2026-11');

        let activeTQ = supabaseAdmin
            .from('arms_tenants')
            .select('tenant_id, tenant_name, phone, monthly_rent, balance, status, location_id, unit_id, notes, is_on_vacation, move_in_date, move_out_date, billing_start_month, created_at, arms_units(unit_id, unit_name, monthly_rent, arms_locations(location_id, location_name))')
            .eq('status', 'Active')
            .limit(10000);
        if (locationId) activeTQ = (activeTQ as any).eq('location_id', locationId);

        const [billsRes, pensRes, activeTRes] = await Promise.all([billQ, penQ, activeTQ]);
        if (billsRes.error) return NextResponse.json({ error: billsRes.error.message }, { status: 500 });
        if (pensRes.error) return NextResponse.json({ error: pensRes.error.message }, { status: 500 });

        const bills = billsRes.data || [];
        const penalties = pensRes.data || [];

        const penByTenant: Record<number, any[]> = {};
        penalties.forEach((p) => {
            if (!penByTenant[p.tenant_id]) penByTenant[p.tenant_id] = [];
            penByTenant[p.tenant_id].push(p);
        });

        const billByTenant: Record<number, any> = {};
        bills.forEach((b) => {
            billByTenant[b.tenant_id] = b;
        });

        const tenantMap: Record<number, any> = {};
        (activeTRes.data || []).forEach((t: any) => {
            tenantMap[t.tenant_id] = t;
        });

        // Also load any non-Active/extra tenants referenced in bills or penalties (e.g. recently archived)
        const extraIds = Array.from(
            new Set([
                ...bills.map((b) => b.tenant_id),
                ...penalties.map((p) => p.tenant_id),
            ])
        ).filter((id) => !tenantMap[id]);

        for (let i = 0; i < extraIds.length; i += 200) {
            const { data: extraData } = await supabaseAdmin
                .from('arms_tenants')
                .select('tenant_id, tenant_name, phone, monthly_rent, balance, status, location_id, unit_id, notes, is_on_vacation, move_in_date, move_out_date, billing_start_month, created_at, arms_units(unit_id, unit_name, monthly_rent, arms_locations(location_id, location_name))')
                .in('tenant_id', extraIds.slice(i, i + 200));
            (extraData || []).forEach((t: any) => {
                tenantMap[t.tenant_id] = t;
            });
        }

        // Unified set of all candidate tenants: bills UNION penalties UNION active tenants due for month
        const candidateTenantIds = Array.from(
            new Set([
                ...bills.map((b) => b.tenant_id),
                ...penalties.map((p) => p.tenant_id),
                ...(activeTRes.data || [])
                    .filter((t: any) => {
                        if (t.move_out_date && t.move_out_date.slice(0, 7) < month) return false;
                        const rawStart = t.billing_start_month || t.move_in_date || t.created_at?.slice(0, 10);
                        const startM = rawStart ? rawStart.slice(0, 7) : month;
                        return startM <= month && (Number(t.monthly_rent) || 0) > 0;
                    })
                    .map((t: any) => t.tenant_id),
            ])
        );

        let totalPenaltiesAccrued = 0;
        let totalRentOwed = 0;
        let totalWaived = 0;
        let totalPaid = 0;
        let activePenalizedTenantsCount = 0;

        const tenantRows: any[] = [];

        for (const tid of candidateTenantIds) {
            const t = tenantMap[tid];
            if (!t) continue;
            const b = billByTenant[tid];

            if (locationId && t.location_id !== locationId && b?.location_id !== locationId) continue;

            const tPens = penByTenant[tid] || [];
            const activePens = tPens.filter((p) => p.status === 'Active');
            const waivedPens = tPens.filter((p) => p.status === 'Waived');
            const paidPens = tPens.filter((p) => p.status === 'Paid');

            const activePenaltyAmt = activePens.reduce((sum, p) => sum + Number(p.amount), 0);
            const waivedPenaltyAmt = waivedPens.reduce((sum, p) => sum + Number(p.amount), 0);
            const paidPenaltyAmt = paidPens.reduce((sum, p) => sum + Number(p.amount), 0);

            const {
                rentAmount: effectiveTenantRent,
                expectedPenalty: expectedTenantPenalty,
                isShared,
            } = computeExpectedRentForTenant(t, month);

            // If no bill row exists yet, show unbilled virtual balance only if active & overdue (has active penalty or past start)
            const hasBill = Boolean(b);
            const rentBalance = hasBill
                ? Math.max(0, Number(b.balance) || 0)
                : activePens.length > 0
                ? effectiveTenantRent
                : 0;
            const rentAmount = hasBill ? Number(b.rent_amount) || effectiveTenantRent : effectiveTenantRent;
            const rentPaid = hasBill ? Number(b.amount_paid) || 0 : 0;
            const isPenaltyMismatched = activePens.length > 0 && activePenaltyAmt !== expectedTenantPenalty;

            const totalDue = rentBalance + activePenaltyAmt;
            const overallArrears = Math.max(Number(t.balance) || 0, rentBalance) + activePenaltyAmt;

            // Paid late on/after 6th: rentBalance is 0, yet Active penalty exists!
            const paidLateAfterGrace = rentBalance <= 0 && activePens.length > 0;

            if (activePens.length > 0) activePenalizedTenantsCount++;
            totalPenaltiesAccrued += activePenaltyAmt;
            totalRentOwed += rentBalance;
            totalWaived += waivedPenaltyAmt;
            totalPaid += paidPenaltyAmt;

            if (activePens.length > 0 || rentBalance > 0 || waivedPens.length > 0 || paidPens.length > 0) {
                tenantRows.push({
                    tenant_id: tid,
                    tenant_name: t.tenant_name || 'Unknown',
                    phone: t.phone || '',
                    unit_name: t.arms_units?.unit_name || (b?.unit_id ? `Unit ${b.unit_id}` : '—'),
                    location_name: t.arms_units?.arms_locations?.location_name || 'General',
                    location_id: t.location_id || b?.location_id,
                    monthly_rent: rentAmount,
                    tenant_monthly_rent: Number(t.monthly_rent) || 0,
                    unit_monthly_rent: Number(t.arms_units?.monthly_rent) || 0,
                    expected_tenant_penalty: expectedTenantPenalty,
                    is_shared: isShared,
                    is_penalty_mismatched: isPenaltyMismatched,
                    paid_late_after_grace: paidLateAfterGrace,
                    rent_paid: rentPaid,
                    rent_balance: rentBalance,
                    billing_status: b?.status || (activePens.length > 0 ? 'Unbilled' : 'Unpaid'),
                    penalty_days: activePens.length,
                    penalty_rate: '10%',
                    total_penalty: activePenaltyAmt,
                    total_rent_plus_penalty: totalDue,
                    overall_arrears: overallArrears,
                    penalty_status:
                        activePens.length > 0
                            ? 'Active'
                            : paidPens.length > 0
                            ? 'Paid'
                            : waivedPens.length > 0
                            ? 'Waived'
                            : 'Clear',
                    penalty_dates: activePens.map((p) => p.penalty_date).sort(),
                    active_penalties: activePens,
                    waived_penalties: waivedPens,
                    paid_penalties: paidPens,
                    waived_amount: waivedPenaltyAmt,
                    paid_amount: paidPenaltyAmt,
                });
            }
        }

        tenantRows.sort((a, b) => b.total_rent_plus_penalty - a.total_rent_plus_penalty);

        const daysElapsed = month === currentMonth ? (todayDay >= 6 ? todayDay - 6 + 1 : 0) : 25;
        const totalDebtWithPenalties = tenantRows.reduce((sum, t) => sum + Number(t.overall_arrears || 0), 0);

        return NextResponse.json({
            tenants: tenantRows,
            total: tenantRows.length,
            summary: {
                total_tenants_penalized: activePenalizedTenantsCount,
                total_penalty_accrued: totalPenaltiesAccrued,
                total_rent_owed: totalRentOwed,
                grand_total_due: totalRentOwed + totalPenaltiesAccrued,
                total_debt_accrued: totalDebtWithPenalties,
                days_elapsed: daysElapsed,
                total_waived_amount: totalWaived,
                total_paid_amount: totalPaid,
                month,
                penalty_rate: '10%',
                daily_rate: 0,
                grace_period_until: '5th',
            },
        });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

// ─── PATCH /api/penalties  → waive single/bulk, update amount, mark paid, or recalculate ─────
export async function PATCH(req: NextRequest) {
    try {
        const body = await req.json();
        const { action, penaltyId, tenantId, month, waivedBy, reason } = body;
        const now = new Date().toISOString();

        if (action === 'mark_paid') {
            if (!tenantId) return NextResponse.json({ error: 'tenantId is required' }, { status: 400 });
            const amountToPay = typeof body.amount === 'number' ? body.amount : null;

            if (amountToPay !== null) {
                if (amountToPay <= 0) {
                    return NextResponse.json({ ok: true, count: 0, message: 'No excess payment amount to cover penalties' });
                }
                let q = supabaseAdmin
                    .from('arms_penalties')
                    .select('penalty_id, amount')
                    .eq('tenant_id', Number(tenantId))
                    .eq('status', 'Active')
                    .order('penalty_date', { ascending: true });
                if (month) q = (q as any).eq('billing_month', month);
                const { data: activePens, error: fetchErr } = await q;
                if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });

                let penRem = amountToPay;
                const paidIds: number[] = [];
                for (const p of activePens || []) {
                    const cost = p.amount || 100;
                    if (penRem >= cost) {
                        paidIds.push(p.penalty_id);
                        penRem -= cost;
                    } else {
                        break;
                    }
                }
                if (paidIds.length > 0) {
                    const { error } = await supabaseAdmin
                        .from('arms_penalties')
                        .update({ status: 'Paid', updated_at: now })
                        .in('penalty_id', paidIds);
                    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
                }
                return NextResponse.json({ ok: true, count: paidIds.length, amountCovered: amountToPay - penRem });
            }

            if (body.force === true) {
                let q = supabaseAdmin
                    .from('arms_penalties')
                    .update({ status: 'Paid', updated_at: now })
                    .eq('tenant_id', Number(tenantId))
                    .eq('status', 'Active');
                if (month) q = (q as any).eq('billing_month', month);
                const { data, error } = await q.select('penalty_id');
                if (error) return NextResponse.json({ error: error.message }, { status: 500 });
                return NextResponse.json({ ok: true, count: data?.length || 0 });
            }

            return NextResponse.json({ ok: true, count: 0, message: 'Amount required to mark penalties paid' });
        }

        if (action === 'waive_single') {
            const { error } = await supabaseAdmin
                .from('arms_penalties')
                .update({
                    status: 'Waived',
                    waived_by: waivedBy || 'Admin',
                    waived_at: now,
                    waive_reason: reason || 'Administrative waiver',
                    updated_at: now,
                })
                .eq('penalty_id', penaltyId);
            if (error) return NextResponse.json({ error: error.message }, { status: 500 });
            return NextResponse.json({ ok: true });
        }

        if (action === 'waive_bulk' || action === 'waive_tenant') {
            const { data, error } = await supabaseAdmin
                .from('arms_penalties')
                .update({
                    status: 'Waived',
                    waived_by: waivedBy || 'Admin',
                    waived_at: now,
                    waive_reason: reason || 'Administrative waiver',
                    updated_at: now,
                })
                .eq('tenant_id', tenantId)
                .eq('billing_month', month || localMonthStr(getNairobiNow()))
                .eq('status', 'Active')
                .select('penalty_id');

            if (error) return NextResponse.json({ error: error.message }, { status: 500 });
            return NextResponse.json({ ok: true, count: data?.length || 0 });
        }

        if (action === 'update_amount') {
            const tid = Number(tenantId);
            const targetMonth = month || localMonthStr(getNairobiNow());
            const newAmount = Math.round(Number(body.amount));
            if (!tid || isNaN(newAmount) || newAmount < 0) {
                return NextResponse.json({ error: 'Valid tenantId and amount >= 0 required' }, { status: 400 });
            }

            const { data: activePens, error: fErr } = await supabaseAdmin
                .from('arms_penalties')
                .select('penalty_id')
                .eq('tenant_id', tid)
                .eq('billing_month', targetMonth)
                .eq('status', 'Active')
                .order('penalty_id', { ascending: true });
            if (fErr) return NextResponse.json({ error: fErr.message }, { status: 500 });

            if (newAmount === 0) {
                const { error } = await supabaseAdmin
                    .from('arms_penalties')
                    .delete()
                    .eq('tenant_id', tid)
                    .eq('billing_month', targetMonth)
                    .eq('status', 'Active');
                if (error) return NextResponse.json({ error: error.message }, { status: 500 });
                return NextResponse.json({ ok: true, amount: 0 });
            }

            if (activePens && activePens.length > 0) {
                const keepId = penaltyId ? Number(penaltyId) : activePens[0].penalty_id;
                const { error } = await supabaseAdmin
                    .from('arms_penalties')
                    .update({
                        amount: newAmount,
                        reason: reason || `Adjusted late fee (${targetMonth})`,
                        updated_at: now,
                    })
                    .eq('penalty_id', keepId);
                if (error) return NextResponse.json({ error: error.message }, { status: 500 });

                const extraIds = activePens.filter((p) => p.penalty_id !== keepId).map((p) => p.penalty_id);
                if (extraIds.length > 0) {
                    await supabaseAdmin.from('arms_penalties').delete().in('penalty_id', extraIds);
                }
            } else {
                const { data: bill } = await supabaseAdmin
                    .from('arms_billing')
                    .select('billing_id')
                    .eq('tenant_id', tid)
                    .eq('billing_month', targetMonth)
                    .maybeSingle();

                const { error } = await supabaseAdmin.from('arms_penalties').insert([
                    {
                        tenant_id: tid,
                        billing_id: bill?.billing_id || null,
                        billing_month: targetMonth,
                        penalty_date: `${targetMonth}-06`,
                        amount: newAmount,
                        status: 'Active',
                        reason: reason || `Manual penalty adjustment (${targetMonth})`,
                    },
                ]);
                if (error) return NextResponse.json({ error: error.message }, { status: 500 });
            }

            return NextResponse.json({ ok: true, amount: newAmount });
        }

        if (action === 'recalculate_from_rent') {
            const targetMonth = month || localMonthStr(getNairobiNow());
            const targetLocId = body.locationId ? Number(body.locationId) : undefined;
            const targetTenantId = tenantId ? Number(tenantId) : undefined;

            // First generate any missing penalties for overdue / 6th-of-month payers & virtual bills
            const syncRes = await syncPenaltiesForMonth({
                targetMonth,
                locationId: targetLocId,
                tenantId: targetTenantId,
            });

            // Then align existing Active penalties with each tenant's authoritative rent
            let q = supabaseAdmin
                .from('arms_penalties')
                .select('penalty_id, tenant_id, billing_id, billing_month, amount')
                .eq('billing_month', targetMonth)
                .eq('status', 'Active');
            if (targetTenantId) q = q.eq('tenant_id', targetTenantId);

            const { data: activePens, error: pErr } = await q;
            if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
            if (!activePens || activePens.length === 0) {
                return NextResponse.json({ ok: true, updatedCount: syncRes.generated });
            }

            const tIds = Array.from(new Set(activePens.map((p) => p.tenant_id)));
            const tMap = new Map<number, any>();
            for (let i = 0; i < tIds.length; i += 200) {
                const { data: tRows } = await supabaseAdmin
                    .from('arms_tenants')
                    .select('tenant_id, location_id, monthly_rent, notes, is_on_vacation, move_in_date, arms_units(monthly_rent)')
                    .in('tenant_id', tIds.slice(i, i + 200));
                (tRows || []).forEach((t) => tMap.set(t.tenant_id, t));
            }

            let updatedCount = syncRes.generated;
            for (const pen of activePens) {
                const t = tMap.get(pen.tenant_id);
                if (!t) continue;
                if (targetLocId && Number(t.location_id) !== targetLocId) continue;

                if (isExemptFromMoveInPenalty(targetMonth, t.move_in_date)) {
                    await supabaseAdmin.from('arms_penalties').delete().eq('penalty_id', pen.penalty_id);
                    updatedCount++;
                    continue;
                }

                const { expectedPenalty: expectedPen } = computeExpectedRentForTenant(t, targetMonth);

                if (expectedPen <= 0) {
                    await supabaseAdmin.from('arms_penalties').delete().eq('penalty_id', pen.penalty_id);
                    updatedCount++;
                } else if (expectedPen !== Number(pen.amount)) {
                    await supabaseAdmin
                        .from('arms_penalties')
                        .update({ amount: expectedPen, updated_at: now })
                        .eq('penalty_id', pen.penalty_id);
                    updatedCount++;
                }
            }

            return NextResponse.json({ ok: true, updatedCount });
        }

        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
