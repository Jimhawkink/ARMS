// ═══════════════════════════════════════════════════════════════
// ARMS — Secure Server-Side Payment Management Route
// POST /api/payments/manage
// Uses supabaseAdmin (service_role) to bypass RLS safely for delete/update/verify
// ═══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import {
    supabaseAdmin as supabase,
    getTenantMonthlyRentForMonth,
    getEffectiveRent,
    isVacationMonth,
    calculateMoveInProratedRent,
    isExemptFromMoveInPenalty,
} from "@/lib/supabase";
import { getNairobiNow, getPaymentTimestampMs, localMonthStr } from "@/lib/penaltyAudit";
import { syncPenaltiesForMonth } from "@/lib/penaltySync";

export const dynamic = "force-dynamic";

async function replayTenantPaymentsFifo(
    tenantId: number,
    options?: {
        editedPaymentId?: number;
        editedAmount?: number;
        restorePenaltiesIfUnpaid?: boolean;
    }
) {
    const { editedPaymentId, editedAmount, restorePenaltiesIfUnpaid } = options || {};

    const { data: allBills, error: billsErr } = await supabase
        .from("arms_billing")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("billing_date", { ascending: true });
    if (billsErr) throw billsErr;

    const billStates = (allBills || []).map((b: any) => {
        const hasAdjustTag = Boolean(b.notes && /\[(Water|Electricity|Garbage|Repairs|Roommate|Balance Adjustment|Credit|Charge|Other):/i.test(b.notes));
        const effectiveTotal = hasAdjustTag
            ? Math.max(0, Math.round(((Number(b.amount_paid) || 0) + (Number(b.balance) || 0)) * 100) / 100)
            : Math.max(0, Math.round((Number(b.rent_amount) || 0) * 100) / 100);
        return {
            billing_id: b.billing_id,
            billing_month: b.billing_month,
            rent_amount: effectiveTotal,
            amount_paid: 0,
            balance: effectiveTotal,
            status: effectiveTotal <= 0 ? "Paid" : "Unpaid",
        };
    });

    const { data: allPayments, error: pmtsErr } = await supabase
        .from("arms_payments")
        .select("payment_id, amount, payment_date, notes")
        .eq("tenant_id", tenantId)
        .order("payment_date", { ascending: true });
    if (pmtsErr) throw pmtsErr;

    const nowLocal = new Date();
    const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}`;

    let editedArrearsPaid = 0;
    let editedCurrentRentPaid = 0;
    let editedCreditAmount = 0;
    let totalPaid = 0;
    const paymentPatches: Array<{ payment_id: number; patch: Record<string, any> }> = [];

    for (const pmt of (allPayments || [])) {
        const isEdited = editedPaymentId !== undefined && pmt.payment_id === editedPaymentId;
        const replayAmount = Math.round(
            (isEdited && editedAmount !== undefined ? editedAmount : (Number(pmt.amount) || 0)) * 100
        ) / 100;
        if (replayAmount <= 0) continue;

        totalPaid = Math.round((totalPaid + replayAmount) * 100) / 100;
        let remaining = replayAmount;
        let arrP = 0;
        let currP = 0;
        let firstAllocBillingId: number | null = null;

        for (const bill of billStates) {
            if (remaining <= 0) break;
            if (bill.balance <= 0) continue;

            const allocAmount = Math.min(remaining, bill.balance);
            if (firstAllocBillingId === null) firstAllocBillingId = bill.billing_id;
            bill.amount_paid = Math.round((bill.amount_paid + allocAmount) * 100) / 100;
            bill.balance = Math.max(0, Math.round((bill.rent_amount - bill.amount_paid) * 100) / 100);
            bill.status = bill.balance <= 0 ? "Paid" : bill.amount_paid > 0 ? "Partial" : "Unpaid";

            if (isEdited) {
                if (bill.billing_month < currentMonth) arrP = Math.round((arrP + allocAmount) * 100) / 100;
                else currP = Math.round((currP + allocAmount) * 100) / 100;
            }
            remaining = Math.round((remaining - allocAmount) * 100) / 100;
        }

        if (isEdited) {
            editedArrearsPaid = arrP;
            editedCurrentRentPaid = currP;
            editedCreditAmount = Math.round(remaining * 100) / 100;
        } else {
            const patch: Record<string, any> = {};
            if (firstAllocBillingId !== null) {
                patch.billing_id = firstAllocBillingId;
            }
            // Strip stale [Credit:...] once the payment has been completely consumed by bills
            if (remaining <= 0 && pmt.notes && /\[Credit:[^\]]+\]/.test(pmt.notes)) {
                patch.notes = pmt.notes.replace(/\[Credit:[^\]]+\]/g, "").trim();
            }
            if (Object.keys(patch).length > 0) {
                paymentPatches.push({ payment_id: pmt.payment_id, patch });
            }
        }
    }

    const nowIso = new Date().toISOString();
    await Promise.all([
        ...billStates.map((b) =>
            supabase
                .from("arms_billing")
                .update({
                    amount_paid: b.amount_paid,
                    balance: b.balance,
                    status: b.status,
                    updated_at: nowIso,
                })
                .eq("billing_id", b.billing_id)
        ),
        ...paymentPatches.map((p) =>
            supabase
                .from("arms_payments")
                .update(p.patch)
                .eq("payment_id", p.payment_id)
        ),
    ]);

    if (restorePenaltiesIfUnpaid) {
        const unpaidBillingIds = billStates.filter((b) => b.balance > 0).map((b) => b.billing_id);
        if (unpaidBillingIds.length > 0) {
            await supabase
                .from("arms_penalties")
                .update({ status: "Active", updated_at: nowIso })
                .eq("tenant_id", tenantId)
                .eq("status", "Paid")
                .in("billing_id", unpaidBillingIds);
        }
    }

    const unpaidDebt = Math.round(billStates.reduce((s, b) => s + b.balance, 0) * 100) / 100;
    let newTenantBalance = unpaidDebt;
    if (unpaidDebt === 0) {
        const totalBilled = Math.round(billStates.reduce((s, b) => s + b.rent_amount, 0) * 100) / 100;
        const { data: paidPens } = await supabase
            .from("arms_penalties")
            .select("amount")
            .eq("tenant_id", tenantId)
            .eq("status", "Paid");
        const paidPenTotal = Math.round(
            (paidPens || []).reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
        ) / 100;
        const credit = Math.max(0, Math.round((totalPaid - totalBilled - paidPenTotal) * 100) / 100);
        newTenantBalance = credit > 0 ? -credit : 0;
    }

    await supabase
        .from("arms_tenants")
        .update({ balance: newTenantBalance, updated_at: nowIso })
        .eq("tenant_id", tenantId);

    return {
        newTenantBalance,
        editedArrearsPaid,
        editedCurrentRentPaid,
        editedCreditAmount,
    };
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { action } = body;

        // ─────────────────────────────────────────────────────────────
        // 1. DELETE PAYMENT & RESTORE BILLING / TENANT BALANCE FIFO
        // ─────────────────────────────────────────────────────────────
        if (action === "delete") {
            const paymentId = Number(body.paymentId);
            if (!paymentId) {
                return NextResponse.json({ error: "Valid paymentId is required" }, { status: 400 });
            }

            const { data: payment, error } = await supabase
                .from("arms_payments")
                .select("*")
                .eq("payment_id", paymentId)
                .single();

            if (error || !payment) {
                return NextResponse.json({ error: "Payment not found" }, { status: 404 });
            }

            const { error: delErr } = await supabase
                .from("arms_payments")
                .delete()
                .eq("payment_id", paymentId);
            if (delErr) throw delErr;

            const result = await replayTenantPaymentsFifo(payment.tenant_id, {
                restorePenaltiesIfUnpaid: Boolean(payment.notes?.includes("[PenaltyCleared:")),
            });

            return NextResponse.json({ success: true, newTenantBalance: result.newTenantBalance });
        }

        // ─────────────────────────────────────────────────────────────
        // 2. UPDATE PAYMENT NOTES / REFERENCE ONLY
        // ─────────────────────────────────────────────────────────────
        if (action === "update_notes") {
            const paymentId = Number(body.paymentId);
            const updates = body.updates || {};
            if (!paymentId) {
                return NextResponse.json({ error: "Valid paymentId is required" }, { status: 400 });
            }

            const safePatch: Record<string, any> = {};
            if (updates.reference_no !== undefined) safePatch.reference_no = updates.reference_no || null;
            if (updates.notes !== undefined) safePatch.notes = updates.notes || null;

            const { data, error } = await supabase
                .from("arms_payments")
                .update(safePatch)
                .eq("payment_id", paymentId)
                .select()
                .single();
            if (error) throw error;

            return NextResponse.json({ success: true, payment: data });
        }

        // ─────────────────────────────────────────────────────────────
        // 3. UPDATE PAYMENT FULL (Replays FIFO & recalculates balance)
        // ─────────────────────────────────────────────────────────────
        if (action === "update_full") {
            const paymentId = Number(body.paymentId);
            const updates = body.updates || {};
            const newAmount = Math.round(Number(updates.amount) * 100) / 100;

            if (!paymentId || isNaN(newAmount) || newAmount <= 0) {
                return NextResponse.json({ error: "Valid paymentId and amount > 0 required" }, { status: 400 });
            }

            const { data: oldPayment, error: loadErr } = await supabase
                .from("arms_payments")
                .select("*")
                .eq("payment_id", paymentId)
                .single();
            if (loadErr || !oldPayment) {
                return NextResponse.json({ error: "Payment not found" }, { status: 404 });
            }

            const replay = await replayTenantPaymentsFifo(oldPayment.tenant_id, {
                editedPaymentId: paymentId,
                editedAmount: newAmount,
            });

            const cleanNotes = String(updates.notes || "")
                .replace(/\[Month:[^\]]+\]/g, "")
                .replace(/\[Time:[^\]]+\]/g, "")
                .replace(/\[ArrearsPaid:[^\]]+\]/g, "")
                .replace(/\[CurrentRentPaid:[^\]]+\]/g, "")
                .replace(/\[BillsCleared:[^\]]+\]/g, "")
                .replace(/\[ArrearMonths:[^\]]+\]/g, "")
                .replace(/\[Credit:[^\]]+\]/g, "")
                .trim();

            const timeStr = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
            const metaTags = [
                `[Month: ${updates.payment_month}]`,
                `[Time: ${timeStr}]`,
                `[ArrearsPaid:${replay.editedArrearsPaid}]`,
                `[CurrentRentPaid:${replay.editedCurrentRentPaid}]`,
                replay.editedCreditAmount > 0 ? `[Credit:${replay.editedCreditAmount}]` : "",
            ].filter(Boolean).join("");
            const finalNotes = cleanNotes ? `${metaTags} ${cleanNotes}` : metaTags;

            const optionalPayMs = updates.payment_date ? getPaymentTimestampMs(updates.payment_date) : 0;
            const patchPayload: Record<string, any> = {
                amount: newAmount,
                payment_method: updates.payment_method,
                mpesa_receipt: updates.mpesa_receipt || null,
                mpesa_phone: updates.mpesa_phone || null,
                reference_no: updates.reference_no || null,
                notes: finalNotes,
                recorded_by: updates.recorded_by || oldPayment.recorded_by,
            };
            if (optionalPayMs > 0) {
                patchPayload.payment_date = new Date(optionalPayMs).toISOString();
            }

            const { data: updated, error: updateErr } = await supabase
                .from("arms_payments")
                .update(patchPayload)
                .eq("payment_id", paymentId)
                .select()
                .single();
            if (updateErr) throw updateErr;

            await syncPenaltiesForMonth({
                targetMonth: localMonthStr(getNairobiNow()),
                tenantId: oldPayment.tenant_id,
            }).catch(() => {});

            return NextResponse.json({
                success: true,
                payment: {
                    ...updated,
                    arrearsPaid: replay.editedArrearsPaid,
                    currentRentPaid: replay.editedCurrentRentPaid,
                    creditAmount: replay.editedCreditAmount,
                    newTenantBalance: replay.newTenantBalance,
                },
            });
        }

        // ─────────────────────────────────────────────────────────────
        // 4. MARK PAYMENT VERIFIED
        // ─────────────────────────────────────────────────────────────
        if (action === "mark_verified") {
            const paymentId = Number(body.paymentId);
            const verifiedBy = String(body.verifiedBy || "Manager");
            if (!paymentId) {
                return NextResponse.json({ error: "Valid paymentId is required" }, { status: 400 });
            }

            const { data: p } = await supabase
                .from("arms_payments")
                .select("notes")
                .eq("payment_id", paymentId)
                .single();

            const existingNotes = p?.notes || "";
            if (existingNotes.includes("[VerifiedBy:") || existingNotes.includes("[Verified:true]")) {
                return NextResponse.json({ success: true, notes: existingNotes });
            }

            const tag = ` [VerifiedBy:${verifiedBy}] [VerifiedAt:${new Date().toISOString()}]`;
            const updatedNotes = (existingNotes + tag).trim();
            const { data, error } = await supabase
                .from("arms_payments")
                .update({ notes: updatedNotes })
                .eq("payment_id", paymentId)
                .select()
                .single();
            if (error) throw error;

            return NextResponse.json({ success: true, data });
        }

        // ─────────────────────────────────────────────────────────────
        // 5. UPDATE MOVE-IN PAYMENT & REBUILD BILLS FIFO
        // ─────────────────────────────────────────────────────────────
        if (action === "update_move_in_payment") {
            const tenantId = Number(body.tenantId);
            const newAmount = Number(body.newAmount || 0);
            const locationId = Number(body.locationId || 0);
            if (!tenantId) {
                return NextResponse.json({ error: "Valid tenantId is required" }, { status: 400 });
            }

            const { data: existing } = await supabase
                .from("arms_payments")
                .select("payment_id, amount")
                .eq("tenant_id", tenantId)
                .eq("recorded_by", "Move-In Payment")
                .order("payment_id", { ascending: true })
                .limit(1)
                .maybeSingle();

            if (existing) {
                if (newAmount <= 0) {
                    await supabase.from("arms_payments").delete().eq("payment_id", existing.payment_id);
                } else {
                    await supabase
                        .from("arms_payments")
                        .update({ amount: newAmount, notes: "Move-in payment (updated)" })
                        .eq("payment_id", existing.payment_id);
                }
            } else if (newAmount > 0) {
                await supabase.from("arms_payments").insert([{
                    tenant_id: tenantId,
                    location_id: locationId,
                    amount: newAmount,
                    payment_method: "Cash",
                    recorded_by: "Move-In Payment",
                    notes: "Move-in payment",
                    payment_date: new Date().toISOString(),
                }]);
            }

            const { data: tenant, error: tenantErr } = await supabase
                .from("arms_tenants")
                .select("*")
                .eq("tenant_id", tenantId)
                .single();
            if (tenantErr || !tenant) {
                return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
            }

            const monthlyRent = tenant.monthly_rent || 0;
            const moveInDate = tenant.billing_start_month || tenant.move_in_date;
            const tenantOnVacation = tenant.is_on_vacation || false;
            const nowLocal = new Date();
            const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}`;
            const moveInMonth = moveInDate ? moveInDate.slice(0, 7) : currentMonth;
            const moveInDateActual = tenant.move_in_date || (moveInDate && moveInDate.length === 10 ? moveInDate : `${moveInMonth}-01`);

            const { data: oldBills } = await supabase
                .from("arms_billing")
                .select("billing_id")
                .eq("tenant_id", tenantId)
                .lt("billing_month", moveInMonth);
            if (oldBills && oldBills.length > 0) {
                await supabase.from("arms_billing").delete().in("billing_id", oldBills.map((b) => b.billing_id));
            }

            const { data: existingBills } = await supabase
                .from("arms_billing")
                .select("billing_month")
                .eq("tenant_id", tenantId);
            const existingMonths = new Set((existingBills || []).map((b: any) => b.billing_month));

            const billsToCreate: any[] = [];
            if (monthlyRent > 0 && moveInMonth <= currentMonth) {
                let [sy, sm] = moveInMonth.split("-").map(Number);
                const [ey, em] = [nowLocal.getFullYear(), nowLocal.getMonth() + 1];

                while (sy < ey || (sy === ey && sm <= em)) {
                    const curM = `${sy}-${String(sm).padStart(2, "0")}`;
                    if (!existingMonths.has(curM)) {
                        const nominalRent = getTenantMonthlyRentForMonth(monthlyRent, tenant.notes, curM);
                        const effectiveRent = getEffectiveRent(nominalRent, curM, tenantOnVacation);
                        const proration = calculateMoveInProratedRent(effectiveRent, curM, moveInDateActual);
                        const isExemptPenalty = isExemptFromMoveInPenalty(curM, moveInDateActual);

                        let billNotes: string | null = null;
                        if (proration.isProrated) {
                            billNotes = `Prorated admission rent (${proration.daysStaying}/${proration.daysInMonth} days from ${moveInDateActual})`;
                        }
                        if (tenantOnVacation && isVacationMonth(curM)) {
                            billNotes = billNotes ? `${billNotes} | Vacation half-rent (50%)` : "Vacation half-rent (50%)";
                        }

                        billsToCreate.push({
                            tenant_id: tenantId,
                            location_id: tenant.location_id,
                            unit_id: tenant.unit_id,
                            billing_month: curM,
                            billing_date: `${curM}-01`,
                            due_date: isExemptPenalty ? moveInDateActual : `${curM}-05`,
                            rent_amount: proration.rentAmount,
                            amount_paid: 0,
                            balance: proration.rentAmount,
                            status: "Unpaid",
                            notes: billNotes,
                        });
                    }
                    sm++;
                    if (sm > 12) { sm = 1; sy++; }
                }
            }

            if (billsToCreate.length > 0) {
                await supabase.from("arms_billing").insert(billsToCreate);
            }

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
                    billNotes = billNotes ? `${billNotes} | Vacation half-rent (50%)` : "Vacation half-rent (50%)";
                }

                await supabase
                    .from("arms_billing")
                    .update({
                        rent_amount: proration.rentAmount,
                        due_date: isExemptPenalty ? moveInDateActual : `${moveInMonth}-05`,
                        notes: billNotes,
                        updated_at: new Date().toISOString(),
                    })
                    .eq("tenant_id", tenantId)
                    .eq("billing_month", moveInMonth);
            }

            const replay = await replayTenantPaymentsFifo(tenantId);

            if (moveInDateActual && isExemptFromMoveInPenalty(moveInMonth, moveInDateActual)) {
                await supabase
                    .from("arms_penalties")
                    .delete()
                    .eq("tenant_id", tenantId)
                    .eq("billing_month", moveInMonth);
            }

            return NextResponse.json({ success: true, newTenantBalance: replay.newTenantBalance });
        }

        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    } catch (err: any) {
        console.error("[Payment Manage API] Error:", err.message);
        return NextResponse.json({ error: err.message || "Failed to process payment mutation" }, { status: 500 });
    }
}
