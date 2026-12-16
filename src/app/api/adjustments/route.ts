import { NextRequest, NextResponse } from 'next/server';
import {
    supabaseAdmin,
    parseAdjustmentsFromNotes,
    getEffectiveRent,
    isExemptFromMoveInPenalty,
    getTenantMonthlyRentForMonth,
    calculateMoveInProratedRent,
} from '@/lib/supabase';
import {
    computeAdjustmentRevertPlan,
    parseBillAdjustmentSnippets,
    type BillSnapshot,
} from '@/lib/adjustmentRevert';
import { getNairobiNow, localMonthStr } from '@/lib/penaltyAudit';
import { syncPenaltiesForMonth } from '@/lib/penaltySync';

export const dynamic = 'force-dynamic';

function extractCategoryAndReason(rawReason: string): { category: string; description: string } {
    const idx = rawReason.indexOf(':');
    if (idx === -1) {
        return { category: 'Adjustment', description: rawReason.trim() || 'Adjustment' };
    }
    return {
        category: rawReason.slice(0, idx).trim() || 'Adjustment',
        description: rawReason.slice(idx + 1).trim() || rawReason.slice(0, idx).trim() || 'Adjustment',
    };
}

export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url);
        const locationId = searchParams.get('locationId') ? Number(searchParams.get('locationId')) : undefined;
        const monthParam = searchParams.get('month') || 'all';
        const currentMonth = localMonthStr(getNairobiNow());

        // 1. Fetch all active/relevant tenants & locations
        let tQ = supabaseAdmin
            .from('arms_tenants')
            .select(
                'tenant_id, tenant_name, phone, monthly_rent, balance, status, location_id, unit_id, notes, is_on_vacation, move_in_date, billing_start_month, updated_at, arms_units(unit_id, unit_name, monthly_rent), arms_locations(location_id, location_name)'
            )
            .order('tenant_name', { ascending: true })
            .limit(10000);
        if (locationId) tQ = tQ.eq('location_id', locationId);

        // 2. Fetch penalties (>= 2026-11 or selected month)
        let penQ = supabaseAdmin
            .from('arms_penalties')
            .select('penalty_id, tenant_id, billing_id, billing_month, penalty_date, amount, status, reason, waived_by, waived_at, waive_reason, created_at, updated_at')
            .neq('status', 'Deleted')
            .order('penalty_id', { ascending: false })
            .limit(10000);
        if (monthParam !== 'all') {
            penQ = penQ.eq('billing_month', monthParam);
        } else {
            penQ = penQ.gte('billing_month', '2026-11');
        }

        // 3. Fetch bills with notes containing '[' or bills linked to adjustments/penalties
        let adjBillQ = supabaseAdmin
            .from('arms_billing')
            .select('billing_id, tenant_id, location_id, unit_id, billing_month, rent_amount, amount_paid, balance, status, notes, updated_at')
            .not('notes', 'is', null)
            .limit(10000);
        if (locationId) adjBillQ = adjBillQ.eq('location_id', locationId);

        const [tRes, penRes, adjBillRes] = await Promise.all([tQ, penQ, adjBillQ]);
        if (tRes.error) return NextResponse.json({ error: tRes.error.message }, { status: 500 });
        if (penRes.error) return NextResponse.json({ error: penRes.error.message }, { status: 500 });
        if (adjBillRes.error) return NextResponse.json({ error: adjBillRes.error.message }, { status: 500 });

        const allTenants = tRes.data || [];
        const tenantMap = new Map<number, any>(allTenants.map((t: any) => [t.tenant_id, t]));
        const rawPenalties = penRes.data || [];
        const notedBills = adjBillRes.data || [];

        // Fetch full billing history for tenants that have [ADJUSTMENT:] tags or penalties
        const tenantsWithAdj = allTenants.filter(
            (t: any) => typeof t.notes === 'string' && t.notes.includes('[ADJUSTMENT:')
        );
        const focusTenantIds = Array.from(
            new Set([
                ...tenantsWithAdj.map((t: any) => t.tenant_id),
                ...rawPenalties.map((p: any) => p.tenant_id),
                ...notedBills
                    .filter((b: any) => parseBillAdjustmentSnippets(b.notes).length > 0)
                    .map((b: any) => b.tenant_id),
            ])
        ).filter((tid) => !locationId || tenantMap.has(tid));

        const billsByTenant = new Map<number, any[]>();
        for (let i = 0; i < focusTenantIds.length; i += 200) {
            const chunk = focusTenantIds.slice(i, i + 200);
            const { data: bRows } = await supabaseAdmin
                .from('arms_billing')
                .select('billing_id, tenant_id, billing_month, rent_amount, amount_paid, balance, status, notes, updated_at')
                .in('tenant_id', chunk)
                .order('billing_month', { ascending: true });
            for (const b of bRows || []) {
                if (!billsByTenant.has(b.tenant_id)) billsByTenant.set(b.tenant_id, []);
                billsByTenant.get(b.tenant_id)!.push(b);
            }
        }

        // Fetch ALL penalties (since 2026-11) for adjustment tenants so UI can warn/show active or waived fees alongside each adjustment
        const penaltiesByTenantMonth = new Map<string, any[]>();
        const penaltiesByTenant = new Map<number, any[]>();
        if (tenantsWithAdj.length > 0) {
            const adjTIds = tenantsWithAdj.map((t: any) => t.tenant_id);
            for (let i = 0; i < adjTIds.length; i += 200) {
                const { data: tPens } = await supabaseAdmin
                    .from('arms_penalties')
                    .select('penalty_id, tenant_id, billing_month, amount, status, reason, penalty_date')
                    .in('tenant_id', adjTIds.slice(i, i + 200))
                    .gte('billing_month', '2026-11')
                    .neq('status', 'Deleted');
                for (const p of tPens || []) {
                    const key = `${p.tenant_id}:${p.billing_month}`;
                    if (!penaltiesByTenantMonth.has(key)) penaltiesByTenantMonth.set(key, []);
                    penaltiesByTenantMonth.get(key)!.push(p);
                    if (!penaltiesByTenant.has(p.tenant_id)) penaltiesByTenant.set(p.tenant_id, []);
                    penaltiesByTenant.get(p.tenant_id)!.push(p);
                }
            }
        }

        // Build flattened Adjustment Ledger items
        const adjustments: any[] = [];
        let totalAddedCharges = 0;
        let totalCreditsDeducted = 0;

        for (const t of tenantsWithAdj) {
            const parsed = parseAdjustmentsFromNotes(t.notes);
            const tBills = billsByTenant.get(t.tenant_id) || [];
            const billMap = new Map<string, any>(tBills.map((b: any) => [b.billing_month, b]));
            const tAllPens = penaltiesByTenant.get(t.tenant_id) || [];

            parsed.forEach((adj, idx) => {
                const adjMonth = adj.month || currentMonth;
                if (monthParam !== 'all' && adjMonth !== monthParam) return;

                const { category, description } = extractCategoryAndReason(adj.reason);
                const bill = billMap.get(adjMonth) || null;
                const monthPens = penaltiesByTenantMonth.get(`${t.tenant_id}:${adjMonth}`) || [];
                const activePenAmt = monthPens
                    .filter((p) => p.status === 'Active')
                    .reduce((s, p) => s + Number(p.amount || 0), 0);

                if (adj.amount > 0) totalAddedCharges += adj.amount;
                else totalCreditsDeducted += Math.abs(adj.amount);

                const nominalRent = getTenantMonthlyRentForMonth(
                    Number(t.monthly_rent) || 0,
                    t.notes,
                    adjMonth
                );
                const effRent = getEffectiveRent(nominalRent, adjMonth, Boolean(t.is_on_vacation));
                const proration = calculateMoveInProratedRent(effRent, adjMonth, t.move_in_date);

                const unitObj: any = Array.isArray(t.arms_units) ? t.arms_units[0] : t.arms_units;
                const locObj: any = Array.isArray(t.arms_locations) ? t.arms_locations[0] : t.arms_locations;

                adjustments.push({
                    id: `${t.tenant_id}-${idx}-${adj.rawTag}`,
                    tenant_id: t.tenant_id,
                    tenant_name: t.tenant_name || 'Unknown',
                    phone: t.phone || '',
                    status: t.status || 'Active',
                    unit_name: unitObj?.unit_name || `Unit ${t.unit_id || '—'}`,
                    location_id: t.location_id,
                    location_name: locObj?.location_name || 'General',
                    tenant_balance: Number(t.balance) || 0,
                    base_monthly_rent: proration.rentAmount,
                    amount: adj.amount,
                    is_positive: adj.amount >= 0,
                    category,
                    description,
                    reason: adj.reason,
                    billing_month: adjMonth,
                    raw_tag: adj.rawTag,
                    total_adj_count_for_tenant: parsed.length,
                    bill_id: bill?.billing_id || null,
                    bill_rent_amount: bill ? Number(bill.rent_amount) || 0 : proration.rentAmount,
                    bill_amount_paid: bill ? Number(bill.amount_paid) || 0 : 0,
                    bill_balance: bill ? Number(bill.balance) || 0 : null,
                    bill_status: bill?.status || 'Unbilled',
                    bill_notes: bill?.notes || null,
                    active_penalty_for_month: activePenAmt,
                    all_penalties_count: tAllPens.length,
                    updated_at: bill?.updated_at || t.updated_at || null,
                });
            });
        }

        // Detect any orphaned bill-level adjustment snippets where tenant.notes has NO [ADJUSTMENT:] tag
        const orphanedBillAdjustments: any[] = [];
        for (const b of notedBills) {
            if (monthParam !== 'all' && b.billing_month !== monthParam) continue;
            const t = tenantMap.get(b.tenant_id);
            if (!t) continue;
            const snippets = parseBillAdjustmentSnippets(b.notes);
            if (snippets.length === 0) continue;

            const tenantTags = parseAdjustmentsFromNotes(t.notes);
            // Only flag when tenant has zero [ADJUSTMENT:] tags for that month (so clean tagged rows never duplicate)
            const hasMonthTag = tenantTags.some((a) => !a.month || a.month === b.billing_month);
            if (hasMonthTag) continue;

            snippets.forEach((snip, sIdx) => {
                orphanedBillAdjustments.push({
                    id: `orphan-${b.billing_id}-${sIdx}`,
                    billing_id: b.billing_id,
                    tenant_id: b.tenant_id,
                    tenant_name: t.tenant_name || 'Unknown',
                    phone: t.phone || '',
                    unit_name: t.arms_units?.unit_name || `Unit ${b.unit_id || '—'}`,
                    location_id: t.location_id,
                    location_name: t.arms_locations?.location_name || 'General',
                    billing_month: b.billing_month,
                    category: snip.category,
                    amount: snip.amount,
                    description: snip.description,
                    raw_snippet: snip.rawSnippet,
                    bill_rent_amount: Number(b.rent_amount) || 0,
                    bill_amount_paid: Number(b.amount_paid) || 0,
                    bill_balance: Number(b.balance) || 0,
                    bill_status: b.status,
                    tenant_balance: Number(t.balance) || 0,
                    updated_at: b.updated_at,
                });
            });
        }

        // Build enriched Penalties list
        const penalties: any[] = [];
        let activePensCount = 0;
        let activePensAmount = 0;
        let waivedPensCount = 0;
        let waivedPensAmount = 0;
        let paidPensCount = 0;
        let paidPensAmount = 0;

        for (const p of rawPenalties) {
            const t = tenantMap.get(p.tenant_id);
            if (!t) continue; // Respect location filter or non-matching
            const tBills = billsByTenant.get(p.tenant_id) || [];
            const b = tBills.find((row) => row.billing_month === p.billing_month) || null;
            const amt = Number(p.amount) || 0;

            if (p.status === 'Active') {
                activePensCount++;
                activePensAmount += amt;
            } else if (p.status === 'Waived') {
                waivedPensCount++;
                waivedPensAmount += amt;
            } else if (p.status === 'Paid') {
                paidPensCount++;
                paidPensAmount += amt;
            }

            const tenantAdjList = parseAdjustmentsFromNotes(t.notes);
            const isExempt = isExemptFromMoveInPenalty(p.billing_month, t.move_in_date);

            penalties.push({
                penalty_id: p.penalty_id,
                tenant_id: p.tenant_id,
                tenant_name: t.tenant_name || 'Unknown',
                phone: t.phone || '',
                unit_name: t.arms_units?.unit_name || `Unit ${t.unit_id || '—'}`,
                location_id: t.location_id,
                location_name: t.arms_locations?.location_name || 'General',
                billing_month: p.billing_month,
                penalty_date: p.penalty_date,
                amount: amt,
                status: p.status,
                reason: p.reason || 'Late rent penalty (10% flat fee)',
                waived_by: p.waived_by || null,
                waived_at: p.waived_at || null,
                waive_reason: p.waive_reason || null,
                created_at: p.created_at,
                updated_at: p.updated_at,
                tenant_balance: Number(t.balance) || 0,
                monthly_rent: Number(t.monthly_rent) || 0,
                bill_rent_amount: b ? Number(b.rent_amount) || 0 : Number(t.monthly_rent) || 0,
                bill_amount_paid: b ? Number(b.amount_paid) || 0 : 0,
                bill_balance: b ? Number(b.balance) || 0 : null,
                bill_status: b?.status || 'Unbilled',
                has_adjustments: tenantAdjList.length > 0,
                adjustments_count: tenantAdjList.length,
                move_in_exempt: isExempt,
            });
        }

        const tenantsList = allTenants
            .filter((t: any) => t.status === 'Active')
            .map((t: any) => ({
                tenant_id: t.tenant_id,
                tenant_name: t.tenant_name,
                phone: t.phone,
                balance: Number(t.balance) || 0,
                monthly_rent: Number(t.monthly_rent) || 0,
                is_on_vacation: Boolean(t.is_on_vacation),
                location_id: t.location_id,
                notes: t.notes,
                arms_units: t.arms_units,
                arms_locations: t.arms_locations,
            }));

        return NextResponse.json({
            adjustments,
            orphaned_bill_adjustments: orphanedBillAdjustments,
            penalties,
            tenants: tenantsList,
            current_month: currentMonth,
            summary: {
                total_adjustments_count: adjustments.length,
                orphaned_bill_count: orphanedBillAdjustments.length,
                total_added_charges: Math.round(totalAddedCharges * 100) / 100,
                total_credits_deducted: Math.round(totalCreditsDeducted * 100) / 100,
                net_adjustment_delta: Math.round((totalAddedCharges - totalCreditsDeducted) * 100) / 100,
                tenants_with_adjustments: new Set(adjustments.map((a) => a.tenant_id)).size,
                active_penalties_count: activePensCount,
                active_penalties_amount: Math.round(activePensAmount * 100) / 100,
                waived_penalties_count: waivedPensCount,
                waived_penalties_amount: Math.round(waivedPensAmount * 100) / 100,
                paid_penalties_count: paidPensCount,
                paid_penalties_amount: Math.round(paidPensAmount * 100) / 100,
            },
        });
    } catch (err: any) {
        console.error('[Adjustments API GET Error]:', err);
        return NextResponse.json({ error: err.message || 'Failed to load adjustments' }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { action } = body;
        const nowIso = new Date().toISOString();
        const currentMonth = localMonthStr(getNairobiNow());

        // 1. Revert ONE [ADJUSTMENT: ...] tag for a tenant cleanly across arms_tenants + arms_billing + sync penalties
        if (action === 'revert_adjustment') {
            const tenantId = Number(body.tenantId);
            const rawTag = String(body.rawTag || '');
            const resyncPenalties = body.resyncPenalties !== false;

            if (!tenantId || !rawTag) {
                return NextResponse.json({ error: 'tenantId and rawTag are required.' }, { status: 400 });
            }

            const [{ data: tenant, error: tErr }, { data: bills, error: bErr }] = await Promise.all([
                supabaseAdmin
                    .from('arms_tenants')
                    .select('tenant_id, tenant_name, balance, notes')
                    .eq('tenant_id', tenantId)
                    .single(),
                supabaseAdmin
                    .from('arms_billing')
                    .select('billing_id, billing_month, rent_amount, amount_paid, balance, status, notes')
                    .eq('tenant_id', tenantId)
                    .order('billing_month', { ascending: true }),
            ]);

            if (tErr || !tenant) {
                return NextResponse.json({ error: tErr?.message || 'Tenant not found' }, { status: 404 });
            }
            if (bErr) {
                return NextResponse.json({ error: bErr.message }, { status: 500 });
            }

            const plan = computeAdjustmentRevertPlan({
                tenantNotes: tenant.notes,
                rawTag,
                bills: (bills || []) as BillSnapshot[],
            });

            if (plan.billPatches.length > 0) {
                await Promise.all(
                    plan.billPatches.map((bp) =>
                        supabaseAdmin
                            .from('arms_billing')
                            .update({
                                balance: bp.balance,
                                status: bp.status,
                                notes: bp.notes,
                                updated_at: nowIso,
                            })
                            .eq('billing_id', bp.billing_id)
                    )
                );
            }

            const { error: upTErr } = await supabaseAdmin
                .from('arms_tenants')
                .update({
                    balance: plan.newTenantBalance,
                    notes: plan.newTenantNotes,
                    updated_at: nowIso,
                })
                .eq('tenant_id', tenantId);
            if (upTErr) {
                return NextResponse.json({ error: upTErr.message }, { status: 500 });
            }

            let penaltySyncSummary: any = null;
            if (resyncPenalties) {
                for (const m of plan.affectedMonths) {
                    if (m >= '2026-12' && m <= currentMonth) {
                        penaltySyncSummary = await syncPenaltiesForMonth({ targetMonth: m, tenantId });
                    }
                }
            }

            return NextResponse.json({
                success: true,
                newBalance: plan.newTenantBalance,
                restoredAmount: plan.restoredAmount,
                affectedMonths: plan.affectedMonths,
                billPatchesCount: plan.billPatches.length,
                penaltySyncSummary,
                message: `Reverted adjustment (${plan.adjustment.amount >= 0 ? '+' : ''}KES ${plan.adjustment.amount.toLocaleString()}) for ${tenant.tenant_name}. New balance: KES ${plan.newTenantBalance.toLocaleString()}.`,
            });
        }

        // 2. Revert ALL [ADJUSTMENT: ...] tags for a tenant
        if (action === 'revert_all_adjustments') {
            const tenantId = Number(body.tenantId);
            const resyncPenalties = body.resyncPenalties !== false;
            if (!tenantId) {
                return NextResponse.json({ error: 'tenantId is required.' }, { status: 400 });
            }

            const [{ data: tenant, error: tErr }, { data: bills, error: bErr }] = await Promise.all([
                supabaseAdmin
                    .from('arms_tenants')
                    .select('tenant_id, tenant_name, balance, notes')
                    .eq('tenant_id', tenantId)
                    .single(),
                supabaseAdmin
                    .from('arms_billing')
                    .select('billing_id, billing_month, rent_amount, amount_paid, balance, status, notes')
                    .eq('tenant_id', tenantId)
                    .order('billing_month', { ascending: true }),
            ]);

            if (tErr || !tenant) {
                return NextResponse.json({ error: tErr?.message || 'Tenant not found' }, { status: 404 });
            }
            if (bErr) {
                return NextResponse.json({ error: bErr.message }, { status: 500 });
            }

            const parsed = parseAdjustmentsFromNotes(tenant.notes);
            if (parsed.length === 0) {
                return NextResponse.json({ error: 'No active adjustments found on this tenant.' }, { status: 400 });
            }

            let workingNotes = tenant.notes;
            let workingBills: BillSnapshot[] = (bills || []).map((b: any) => ({ ...b }));
            const allAffectedMonths = new Set<string>();
            const dirtyBillIds = new Set<number>();
            let finalBalance = Number(tenant.balance) || 0;

            // Revert in reverse chronological stack order so compound adjustments unwind cleanly
            for (let i = parsed.length - 1; i >= 0; i--) {
                const tag = parsed[i].rawTag;
                if (!tag) continue;
                const plan = computeAdjustmentRevertPlan({
                    tenantNotes: workingNotes,
                    rawTag: tag,
                    bills: workingBills,
                });
                workingNotes = plan.newTenantNotes;
                finalBalance = plan.newTenantBalance;
                for (const m of plan.affectedMonths) allAffectedMonths.add(m);
                const patchMap = new Map(plan.billPatches.map((p) => [p.billing_id, p]));
                workingBills = workingBills.map((wb) => {
                    const p = patchMap.get(wb.billing_id);
                    if (!p) return wb;
                    dirtyBillIds.add(wb.billing_id);
                    return { ...wb, balance: p.balance, status: p.status, notes: p.notes };
                });
            }

            if (dirtyBillIds.size > 0) {
                await Promise.all(
                    workingBills
                        .filter((wb) => dirtyBillIds.has(wb.billing_id))
                        .map((wb) =>
                            supabaseAdmin
                                .from('arms_billing')
                                .update({
                                    balance: wb.balance,
                                    status: wb.status,
                                    notes: wb.notes ?? null,
                                    updated_at: nowIso,
                                })
                                .eq('billing_id', wb.billing_id)
                        )
                );
            }

            await supabaseAdmin
                .from('arms_tenants')
                .update({
                    balance: finalBalance,
                    notes: workingNotes,
                    updated_at: nowIso,
                })
                .eq('tenant_id', tenantId);

            if (resyncPenalties) {
                for (const m of Array.from(allAffectedMonths)) {
                    if (m >= '2026-12' && m <= currentMonth) {
                        await syncPenaltiesForMonth({ targetMonth: m, tenantId });
                    }
                }
            }

            return NextResponse.json({
                success: true,
                revertedCount: parsed.length,
                newBalance: finalBalance,
                affectedMonths: Array.from(allAffectedMonths).sort(),
                message: `Reverted all ${parsed.length} adjustment(s) for ${tenant.tenant_name}. New balance: KES ${finalBalance.toLocaleString()}.`,
            });
        }

        // 3. Revert an orphaned bill-level note snippet directly
        if (action === 'revert_bill_snippet') {
            const tenantId = Number(body.tenantId);
            const billingId = Number(body.billingId);
            const rawSnippet = String(body.rawSnippet || '');
            const snippetAmt = Number(body.amount);
            const resyncPenalties = body.resyncPenalties !== false;

            if (!tenantId || !billingId || !rawSnippet || isNaN(snippetAmt)) {
                return NextResponse.json({ error: 'Invalid parameters for bill snippet revert.' }, { status: 400 });
            }

            const { data: bill, error: bErr } = await supabaseAdmin
                .from('arms_billing')
                .select('*')
                .eq('billing_id', billingId)
                .eq('tenant_id', tenantId)
                .single();
            if (bErr || !bill) {
                return NextResponse.json({ error: bErr?.message || 'Bill not found' }, { status: 404 });
            }

            const parts = String(bill.notes || '')
                .split(/\s*\|\s*/)
                .map((p) => p.trim())
                .filter(Boolean);
            const idx = parts.findIndex((p) => p === rawSnippet.trim());
            if (idx >= 0) parts.splice(idx, 1);

            const rentAmt = Number(bill.rent_amount) || 0;
            const paidAmt = Number(bill.amount_paid) || 0;
            const curBal = Number(bill.balance) || 0;
            let nextBal = Math.max(0, Math.round((curBal - snippetAmt) * 100) / 100);
            if (snippetAmt < 0) {
                const cap = Math.max(0, Math.round((rentAmt - paidAmt) * 100) / 100);
                nextBal = Math.min(cap > curBal ? cap : nextBal, nextBal);
            }
            const nextStatus = nextBal <= 0 ? 'Paid' : paidAmt > 0 ? 'Partial' : 'Unpaid';

            await supabaseAdmin
                .from('arms_billing')
                .update({
                    balance: nextBal,
                    status: nextStatus,
                    notes: parts.length > 0 ? parts.join(' | ') : null,
                    updated_at: nowIso,
                })
                .eq('billing_id', billingId);

            const { data: allBills } = await supabaseAdmin
                .from('arms_billing')
                .select('balance')
                .eq('tenant_id', tenantId);
            const newTenantBal = Math.round(
                (allBills || []).reduce((s: number, b: any) => s + Math.max(0, Number(b.balance) || 0), 0) * 100
            ) / 100;

            await supabaseAdmin
                .from('arms_tenants')
                .update({ balance: newTenantBal, updated_at: nowIso })
                .eq('tenant_id', tenantId);

            if (resyncPenalties && bill.billing_month >= '2026-12' && bill.billing_month <= currentMonth) {
                await syncPenaltiesForMonth({ targetMonth: bill.billing_month, tenantId });
            }

            return NextResponse.json({
                success: true,
                newBalance: newTenantBal,
                message: `Cleaned bill adjustment on ${bill.billing_month}. Balance updated to KES ${newTenantBal.toLocaleString()}.`,
            });
        }

        // 4. Revert or update penalty status (e.g. Waived/Paid -> Active OR Active -> Waived)
        if (action === 'revert_penalty_status') {
            const penaltyId = Number(body.penaltyId);
            const toStatus = body.toStatus as 'Active' | 'Waived';
            const reason = String(body.reason || '').trim();

            if (!penaltyId || !['Active', 'Waived'].includes(toStatus)) {
                return NextResponse.json({ error: 'Valid penaltyId and toStatus (Active | Waived) required.' }, { status: 400 });
            }

            const patch: Record<string, any> =
                toStatus === 'Active'
                    ? {
                          status: 'Active',
                          waived_by: null,
                          waived_at: null,
                          waive_reason: null,
                          updated_at: nowIso,
                      }
                    : {
                          status: 'Waived',
                          waived_by: 'Admin',
                          waived_at: nowIso,
                          waive_reason: reason || 'Waived from Adjustments & Penalties Control',
                          updated_at: nowIso,
                      };

            const { error } = await supabaseAdmin
                .from('arms_penalties')
                .update(patch)
                .eq('penalty_id', penaltyId);
            if (error) return NextResponse.json({ error: error.message }, { status: 500 });

            return NextResponse.json({
                success: true,
                message:
                    toStatus === 'Active'
                        ? `Penalty #${penaltyId} reverted back to Active.`
                        : `Penalty #${penaltyId} marked Waived.`,
            });
        }

        // 5. Delete an erroneous or duplicate penalty row cleanly
        if (action === 'delete_penalty') {
            const penaltyId = Number(body.penaltyId);
            if (!penaltyId) {
                return NextResponse.json({ error: 'penaltyId is required.' }, { status: 400 });
            }

            const { error } = await supabaseAdmin.from('arms_penalties').delete().eq('penalty_id', penaltyId);
            if (error) return NextResponse.json({ error: error.message }, { status: 500 });

            return NextResponse.json({
                success: true,
                message: `Penalty #${penaltyId} permanently removed.`,
            });
        }

        // 6. Re-evaluate & sync penalties for a single tenant in a month
        if (action === 'resync_tenant_penalty') {
            const tenantId = Number(body.tenantId);
            const month = String(body.month || currentMonth);
            if (!tenantId) {
                return NextResponse.json({ error: 'tenantId is required.' }, { status: 400 });
            }
            const res = await syncPenaltiesForMonth({ targetMonth: month, tenantId });
            return NextResponse.json({
                success: true,
                syncResult: res,
                message: `Synced ${month} penalties for tenant #${tenantId}.`,
            });
        }

        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    } catch (err: any) {
        console.error('[Adjustments API POST Error]:', err);
        return NextResponse.json({ error: err.message || 'Operation failed' }, { status: 500 });
    }
}
