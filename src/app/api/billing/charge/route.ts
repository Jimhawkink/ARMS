// ═══════════════════════════════════════════════════════════════
// ARMS — Secure Server-Side Billing Charge / Arrears Update Route
// POST /api/billing/charge
// Uses supabaseAdmin (service_role) to bypass RLS safely.
// Materializes virtual monthly bills first so adjustments & exact
// balance overrides always reflect true accumulated arrears.
// ═══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import {
    supabaseAdmin as supabase,
    getTenantMonthlyRentForMonth,
    getEffectiveRent,
    isVacationMonth,
} from "@/lib/supabase";
import { getNairobiNow, localMonthStr } from "@/lib/penaltyAudit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const {
            tenantId,
            amount,
            type,
            month,
            description = "",
            mode = "add",
            targetBalance,
            allocationStrategy,
        } = body;

        const tenantIdNum = Number(tenantId);
        let amountNum = Math.round(Number(amount) * 100) / 100;
        const hasExplicitTarget =
            mode === "set" && targetBalance !== undefined && targetBalance !== null && !isNaN(Number(targetBalance));

        if (!tenantIdNum || isNaN(tenantIdNum)) {
            return NextResponse.json({ error: "A valid tenantId is required." }, { status: 400 });
        }
        if (!hasExplicitTarget && (!amountNum || isNaN(amountNum) || amountNum === 0)) {
            return NextResponse.json({ error: "A non-zero adjustment amount is required." }, { status: 400 });
        }

        const nowEat = getNairobiNow();
        const currentMonth = localMonthStr(nowEat);
        const nowIso = new Date().toISOString();
        // Positive charges can target current/explicit month; deductions default to FIFO unless month_first requested
        const chargeMonth =
            month && month <= currentMonth ? month : amountNum > 0 && month ? month : currentMonth;
        const cleanType = String(type || (amountNum < 0 ? "Credit" : "Balance Adjustment")).trim();
        const cleanDesc = String(description || "").trim() || cleanType || "Adjustment";
        const useMonthFirstOnDeduct =
            allocationStrategy === "month_first" ||
            (allocationStrategy !== "fifo" && Boolean(month && month < currentMonth && !hasExplicitTarget));

        // 1. Fetch full tenant profile
        const { data: tenant, error: tErr } = await supabase
            .from("arms_tenants")
            .select("*")
            .eq("tenant_id", tenantIdNum)
            .single();

        if (tErr || !tenant) {
            return NextResponse.json({ error: tErr?.message || "Tenant not found" }, { status: 404 });
        }

        // 2. Materialize any unbilled virtual months (earliestMonth .. currentMonth)
        //    BEFORE writing the new adjustment so calculations match getAccumulatedArrearsForTenant.
        const rawMoveIn = tenant.billing_start_month || tenant.move_in_date || tenant.created_at?.slice(0, 10);
        const earliestMonth = rawMoveIn ? rawMoveIn.slice(0, 7) : currentMonth;

        const { data: preExistingBills, error: preBillsErr } = await supabase
            .from("arms_billing")
            .select("*")
            .eq("tenant_id", tenantIdNum)
            .order("billing_date", { ascending: true });

        if (preBillsErr) {
            return NextResponse.json({ error: preBillsErr.message }, { status: 500 });
        }

        const existingMonths = new Set((preExistingBills || []).map((b: any) => b.billing_month));
        const monthlyRent = Math.round((Number(tenant.monthly_rent) || 0) * 100) / 100;
        const billsToCreate: any[] = [];

        if (monthlyRent > 0) {
            let [sy, sm] = earliestMonth.split("-").map(Number);
            const [ey, em] = [nowEat.getUTCFullYear(), nowEat.getUTCMonth() + 1];

            while (sy < ey || (sy === ey && sm <= em)) {
                const curM = `${sy}-${String(sm).padStart(2, "0")}`;
                if (!existingMonths.has(curM)) {
                    const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curM);
                    const effectiveRent = getEffectiveRent(nominalRent, curM, tenant.is_on_vacation || false);
                    if (effectiveRent > 0) {
                        billsToCreate.push({
                            tenant_id: tenant.tenant_id,
                            unit_id: tenant.unit_id,
                            location_id: tenant.location_id,
                            billing_month: curM,
                            billing_date: `${curM}-01`,
                            due_date: `${curM}-05`,
                            rent_amount: effectiveRent,
                            amount_paid: 0,
                            balance: effectiveRent,
                            status: "Unpaid",
                            notes: tenant.is_on_vacation && isVacationMonth(curM) ? "Vacation half-rent" : null,
                            created_at: nowIso,
                            updated_at: nowIso,
                        });
                    }
                }
                sm++;
                if (sm > 12) {
                    sm = 1;
                    sy++;
                }
            }
        }

        if (billsToCreate.length > 0) {
            const { error: insVirtualErr } = await supabase.from("arms_billing").insert(billsToCreate);
            if (insVirtualErr) {
                console.warn("[Billing Charge API] Virtual bill materialization error:", insVirtualErr.message);
            }
        }

        // 3. Reconcile any unallocated payments (billing_id IS NULL or [Credit:...]) into materialized bills
        //    so arms_billing matches getAccumulatedArrearsForTenant pesewa-for-pesewa.
        const { data: tenantPmts } = await supabase
            .from("arms_payments")
            .select("payment_id, amount, billing_id, notes")
            .eq("tenant_id", tenantIdNum)
            .order("payment_date", { ascending: true });

        const { data: allBillsRaw, error: fetchAllErr } = await supabase
            .from("arms_billing")
            .select("*")
            .eq("tenant_id", tenantIdNum)
            .order("billing_date", { ascending: true });

        if (fetchAllErr) {
            return NextResponse.json({ error: fetchAllErr.message }, { status: 500 });
        }

        const bills = (allBillsRaw || []).map((b: any) => ({ ...b }));
        let remainingUnalloc = 0;
        const pmtPatches: Array<{ payment_id: number; patch: Record<string, any> }> = [];
        const firstRealBillId = bills.length > 0 ? bills[0].billing_id : null;

        for (const p of tenantPmts || []) {
            if (p.billing_id === null) {
                const penMatch = p.notes?.match(/\[PenaltyCleared:(\d+(?:\.\d+)?)\]/i);
                const pen = penMatch ? parseFloat(penMatch[1]) : 0;
                const creditPart = Math.max(0, (Number(p.amount) || 0) - pen);
                if (creditPart > 0) {
                    remainingUnalloc = Math.round((remainingUnalloc + creditPart) * 100) / 100;
                }
                if (firstRealBillId !== null) {
                    pmtPatches.push({ payment_id: p.payment_id, patch: { billing_id: firstRealBillId } });
                }
            } else if (p.notes && /\[Credit:(\d+(?:\.\d+)?)\]/i.test(p.notes)) {
                const crMatch = p.notes.match(/\[Credit:(\d+(?:\.\d+)?)\]/i);
                const crAmt = crMatch ? parseFloat(crMatch[1]) : 0;
                if (crAmt > 0 && bills.some((b) => (Number(b.balance) || 0) > 0)) {
                    remainingUnalloc = Math.round((remainingUnalloc + crAmt) * 100) / 100;
                    pmtPatches.push({
                        payment_id: p.payment_id,
                        patch: { notes: p.notes.replace(/\[Credit:[^\]]+\]/g, "").trim() },
                    });
                }
            }
        }

        const touchedBillIds = new Set<number>();
        if (remainingUnalloc > 0) {
            for (const b of bills) {
                if (remainingUnalloc <= 0) break;
                const curBal = Math.round((Number(b.balance) || 0) * 100) / 100;
                if (curBal <= 0) continue;
                const reduce = Math.min(curBal, remainingUnalloc);
                b.balance = Math.round((curBal - reduce) * 100) / 100;
                b.amount_paid = Math.round(((Number(b.amount_paid) || 0) + reduce) * 100) / 100;
                b.status = b.balance <= 0 ? "Paid" : b.amount_paid > 0 ? "Partial" : "Unpaid";
                remainingUnalloc = Math.round((remainingUnalloc - reduce) * 100) / 100;
                touchedBillIds.add(b.billing_id);
            }
            if (pmtPatches.length > 0) {
                await Promise.all(
                    pmtPatches.map((pp) =>
                        supabase.from("arms_payments").update(pp.patch).eq("payment_id", pp.payment_id)
                    )
                );
            }
        }

        // 4. Determine exact adjustment delta from the live materialized DB bills
        const currentMaterializedTotal = Math.round(
            bills.reduce((s, b) => s + Math.max(0, Number(b.balance) || 0), 0) * 100
        ) / 100;

        if (hasExplicitTarget) {
            const desiredRentBalance = Math.max(0, Math.round(Number(targetBalance) * 100) / 100);
            amountNum = Math.round((desiredRentBalance - currentMaterializedTotal) * 100) / 100;
        }

        if (amountNum === 0) {
            // Sync tenant balance cleanly in case it had drifted from bills
            await supabase
                .from("arms_tenants")
                .update({ balance: currentMaterializedTotal, updated_at: new Date().toISOString() })
                .eq("tenant_id", tenantIdNum);

            return NextResponse.json({
                success: true,
                newBalance: currentMaterializedTotal,
                message: `${tenant.tenant_name}'s balance synced to KES ${currentMaterializedTotal.toLocaleString()}.`,
            });
        }

        // 5. Apply positive or negative adjustment across bills cleanly
        //    Track exact per-bill delta so revert & audit logs are 100% pesewa-accurate.
        let billId: number | undefined;
        const appliedSegments: Array<{ billingMonth: string; delta: number }> = [];

        if (amountNum > 0) {
            const perBillTag = `[${cleanType}: +${amountNum} (${cleanDesc})]`;
            // Add charge to target chargeMonth bill (keep rent_amount untouched for 10% late fee integrity)
            const targetBill = bills.find((b) => b.billing_month === chargeMonth);
            if (targetBill) {
                const targetBillId = Number(targetBill.billing_id);
                billId = targetBillId;
                const prevPaid = Number(targetBill.amount_paid || 0);
                const prevBal = Math.max(0, Number(targetBill.balance || 0));
                targetBill.balance = Math.round((prevBal + amountNum) * 100) / 100;
                targetBill.status = targetBill.balance <= 0 ? "Paid" : prevPaid > 0 ? "Partial" : "Unpaid";
                targetBill.notes = targetBill.notes ? `${targetBill.notes} | ${perBillTag}` : perBillTag;
                touchedBillIds.add(targetBillId);
                appliedSegments.push({ billingMonth: targetBill.billing_month || chargeMonth, delta: amountNum });
            } else {
                const { data: newBill, error: bInsErr } = await supabase
                    .from("arms_billing")
                    .insert({
                        tenant_id: tenant.tenant_id,
                        unit_id: tenant.unit_id,
                        location_id: tenant.location_id,
                        billing_month: chargeMonth,
                        billing_date: `${chargeMonth}-01`,
                        due_date: `${chargeMonth}-05`,
                        rent_amount: monthlyRent,
                        amount_paid: 0,
                        balance: amountNum,
                        status: "Unpaid",
                        notes: perBillTag,
                        created_at: nowIso,
                        updated_at: nowIso,
                    })
                    .select("*")
                    .single();
                if (bInsErr) {
                    console.warn("[Billing Charge API] Insert charge bill failed:", bInsErr.message);
                } else if (newBill) {
                    billId = newBill.billing_id;
                    bills.push(newBill);
                    appliedSegments.push({ billingMonth: chargeMonth, delta: amountNum });
                }
            }
        } else {
            // Deduct/Credit across unpaid bills: FIFO (oldest unpaid month first) unless explicit month_first requested
            let toDeduct = Math.abs(amountNum);
            const unpaidSorted = [...bills]
                .filter((b) => (Number(b.balance) || 0) > 0)
                .sort((a, b) => String(a.billing_month || "").localeCompare(String(b.billing_month || "")));
            const orderedTargets = useMonthFirstOnDeduct
                ? [
                      ...unpaidSorted.filter((b) => b.billing_month === chargeMonth),
                      ...unpaidSorted.filter((b) => b.billing_month !== chargeMonth),
                  ]
                : unpaidSorted;

            for (const b of orderedTargets) {
                if (toDeduct <= 0) break;
                const curBal = Math.round((Number(b.balance) || 0) * 100) / 100;
                if (curBal <= 0) continue;

                const reduce = Math.min(curBal, toDeduct);
                if (reduce <= 0) continue;
                const perBillTag = `[${cleanType}: -${reduce} (${cleanDesc})]`;
                b.balance = Math.round((curBal - reduce) * 100) / 100;
                const curPaid = Number(b.amount_paid || 0);
                b.status = b.balance <= 0 ? "Paid" : curPaid > 0 ? "Partial" : "Unpaid";
                b.notes = b.notes ? `${b.notes} | ${perBillTag}` : perBillTag;
                touchedBillIds.add(b.billing_id);
                if (!billId) billId = b.billing_id;
                appliedSegments.push({ billingMonth: b.billing_month || chargeMonth, delta: -reduce });
                toDeduct = Math.round((toDeduct - reduce) * 100) / 100;
            }
        }

        const actualAppliedDelta = Math.round(appliedSegments.reduce((s, seg) => s + seg.delta, 0) * 100) / 100;
        if (actualAppliedDelta === 0) {
            return NextResponse.json(
                {
                    error: "No unpaid balance was available to deduct from. All monthly bills are already at KES 0.",
                },
                { status: 400 }
            );
        }

        // Persist all updated bill rows
        if (touchedBillIds.size > 0) {
            await Promise.all(
                bills
                    .filter((b) => touchedBillIds.has(b.billing_id))
                    .map((b) =>
                        supabase
                            .from("arms_billing")
                            .update({
                                amount_paid: b.amount_paid,
                                balance: b.balance,
                                status: b.status,
                                notes: b.notes,
                                updated_at: nowIso,
                            })
                            .eq("billing_id", b.billing_id)
                    )
            );
        }

        // 6. Recompute true total tenant balance from the live bills
        const trueNewBalance = Math.round(
            bills.reduce((s, b) => s + Math.max(0, Number(b.balance) || 0), 0) * 100
        ) / 100;

        // Audit trail note on tenant row — write one exact month-scoped [ADJUSTMENT: ...] tag per affected month
        const newTags = appliedSegments.map((seg) => {
            const signed = seg.delta >= 0 ? `+${seg.delta}` : `${seg.delta}`;
            return `[ADJUSTMENT: ${signed} | ${cleanType}: ${cleanDesc} | ${seg.billingMonth}]`;
        });
        const existingNotes = tenant.notes ? String(tenant.notes).trim() : "";
        const updatedNotes = existingNotes ? `${existingNotes} ${newTags.join(" ")}` : newTags.join(" ");

        const { error: tUpErr } = await supabase
            .from("arms_tenants")
            .update({
                balance: trueNewBalance,
                notes: updatedNotes,
                updated_at: nowIso,
            })
            .eq("tenant_id", tenantIdNum);

        if (tUpErr) {
            return NextResponse.json({ error: tUpErr.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            newBalance: trueNewBalance,
            appliedDelta: actualAppliedDelta,
            affectedMonths: appliedSegments.map((s) => s.billingMonth),
            billId,
            message: `Updated arrears (${actualAppliedDelta >= 0 ? "+" : ""}KES ${actualAppliedDelta.toLocaleString()}) for ${tenant.tenant_name}. New balance: KES ${trueNewBalance.toLocaleString()}`,
        });
    } catch (err: any) {
        console.error("[Billing Charge API] Error:", err.message);
        return NextResponse.json({ error: err.message || "Failed to update arrears" }, { status: 500 });
    }
}
