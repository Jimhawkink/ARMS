import { parseAdjustmentsFromNotes, stripNonRentAdjustments, type TenantAdjustment } from '@/lib/supabase';

export interface BillSnapshot {
    billing_id: number;
    billing_month: string;
    rent_amount: number;
    amount_paid: number;
    balance: number;
    status: string;
    notes?: string | null;
}

export interface AdjustmentRevertBillPatch {
    billing_id: number;
    billing_month: string;
    previous_balance: number;
    balance: number;
    status: 'Paid' | 'Partial' | 'Unpaid';
    notes: string | null;
    delta_applied: number;
}

export interface AdjustmentRevertPlan {
    adjustment: TenantAdjustment;
    billPatches: AdjustmentRevertBillPatch[];
    newTenantNotes: string | null;
    newTenantBalance: number;
    restoredAmount: number;
    affectedMonths: string[];
}

function round2(n: number): number {
    return Math.round((Number(n) || 0) * 100) / 100;
}

function computeStatus(balance: number, amountPaid: number): 'Paid' | 'Partial' | 'Unpaid' {
    if (balance <= 0) return 'Paid';
    if (amountPaid > 0) return 'Partial';
    return 'Unpaid';
}

/**
 * Removes ONE occurrence of a bill note tag matching the reverted adjustment
 * while preserving unrelated system notes (e.g. "Vacation half-rent", other adjustments).
 */
export function removeOneBillAdjustmentNote(
    billNotes: string | null | undefined,
    adj: { amount: number; reason: string }
): string | null {
    if (!billNotes || !String(billNotes).trim()) return null;
    const parts = String(billNotes)
        .split(/\s*\|\s*/)
        .map((p) => p.trim())
        .filter(Boolean);

    if (parts.length === 0) return null;

    const absAmt = Math.abs(round2(adj.amount));
    const reasonParts = adj.reason.split(':');
    const category = reasonParts[0]?.trim().toLowerCase() || '';
    const desc = reasonParts.slice(1).join(':').trim().toLowerCase();

    let matchIdx = -1;

    // 1. Exact category + signed/abs amount + desc snippet match
    matchIdx = parts.findIndex((p) => {
        const lower = p.toLowerCase();
        const hasCat = category ? lower.includes(category) : true;
        const hasDesc = desc && desc !== 'adjustment' ? lower.includes(desc) : true;
        const hasAmt = lower.includes(String(absAmt)) || lower.includes(String(adj.amount));
        return hasCat && hasDesc && hasAmt;
    });

    // 2. Fallback: exact amount + sign match
    if (matchIdx === -1) {
        const sign = adj.amount < 0 ? '-' : '+';
        matchIdx = parts.findIndex(
            (p) =>
                p.includes(`${sign}${absAmt}`) ||
                p.includes(`${sign === '+' ? '+' : ''}${adj.amount}`) ||
                (adj.amount < 0 && /Credit \/ Arrears Reduction/i.test(p) && p.includes(String(absAmt)))
        );
    }

    // 3. Fallback: category + sign match (useful for legacy aggregate multi-month tags)
    if (matchIdx === -1 && category) {
        const sign = adj.amount < 0 ? '-' : '+';
        matchIdx = parts.findIndex(
            (p) => p.toLowerCase().startsWith(`[${category}:`) && p.includes(sign)
        );
    }

    if (matchIdx >= 0) {
        parts.splice(matchIdx, 1);
    }

    return parts.length > 0 ? parts.join(' | ') : null;
}

/**
 * Computes deterministic reversal patches across `arms_billing` and `arms_tenants`
 * for reverting ONE `[ADJUSTMENT: ...]` tag cleanly.
 */
export function computeAdjustmentRevertPlan(opts: {
    tenantNotes: string | null | undefined;
    rawTag: string;
    bills: BillSnapshot[];
    remainingAdjustmentsOverride?: TenantAdjustment[];
}): AdjustmentRevertPlan {
    const { tenantNotes, rawTag, bills } = opts;
    const allParsed = parseAdjustmentsFromNotes(tenantNotes);
    const matchedAdj = allParsed.find((a) => a.rawTag === rawTag);

    let fallbackAdj: TenantAdjustment | null = null;
    if (!matchedAdj) {
        const m = rawTag.match(/\[ADJUSTMENT:\s*([+-]*\d+(?:\.\d+)?)\s*\|\s*([^|\]]+)(?:\s*\|\s*(\d{4}-\d{2}))?\]/i);
        if (m) {
            const amt = parseFloat(m[1].replace(/^\+-/, '-').replace(/^\+\+/, '+'));
            if (!isNaN(amt)) {
                fallbackAdj = {
                    amount: amt,
                    reason: m[2]?.trim() || 'Adjustment',
                    month: m[3]?.trim() || undefined,
                    rawTag,
                };
            }
        }
    }

    const adj = matchedAdj || fallbackAdj;
    if (!adj) {
        throw new Error('Could not parse the selected adjustment tag.');
    }

    // Remove only the FIRST occurrence of rawTag from tenant.notes
    const rawStr = String(tenantNotes || '');
    const idx = rawStr.indexOf(rawTag);
    const strippedNotes =
        idx >= 0
            ? `${rawStr.slice(0, idx)}${rawStr.slice(idx + rawTag.length)}`.replace(/\s{2,}/g, ' ').trim()
            : rawStr.replace(rawTag, '').replace(/\s{2,}/g, ' ').trim();
    const newTenantNotes = strippedNotes || null;

    // Clone bills sorted chronologically
    const cloned = bills
        .map((b) => ({
            ...b,
            rent_amount: Number(b.rent_amount) || 0,
            amount_paid: Number(b.amount_paid) || 0,
            balance: round2(Number(b.balance) || 0),
        }))
        .sort((a, b) => String(a.billing_month).localeCompare(String(b.billing_month)));

    // Remaining adjustments AFTER removing this tag (used to determine ceiling when reverting credits)
    const remainingAdjustments = opts.remainingAdjustmentsOverride ?? parseAdjustmentsFromNotes(newTenantNotes);
    const posAdjSumByMonth = new Map<string, number>();
    for (const r of remainingAdjustments) {
        if (r.amount > 0 && r.month) {
            posAdjSumByMonth.set(r.month, round2((posAdjSumByMonth.get(r.month) || 0) + r.amount));
        }
    }

    const touchedIds = new Set<number>();
    const prevBalances = new Map<number, number>(cloned.map((b) => [b.billing_id, b.balance]));

    if (adj.amount > 0) {
        // Reverting a positive charge (+X): subtract X from target month bill (or matching billed note / highest balance)
        let remToSubtract = round2(adj.amount);
        const candidates = [
            ...(adj.month ? cloned.filter((b) => b.billing_month === adj.month && b.balance > 0) : []),
            ...cloned
                .filter((b) => b.billing_month !== adj.month && b.balance > 0 && removeOneBillAdjustmentNote(b.notes, adj) !== (b.notes || null))
                .reverse(),
            ...cloned.filter((b) => b.billing_month !== adj.month && b.balance > 0).reverse(),
        ];

        const seen = new Set<number>();
        for (const b of candidates) {
            if (remToSubtract <= 0) break;
            if (seen.has(b.billing_id)) continue;
            seen.add(b.billing_id);

            const take = Math.min(b.balance, remToSubtract);
            if (take > 0) {
                b.balance = round2(b.balance - take);
                b.status = computeStatus(b.balance, b.amount_paid);
                b.notes = removeOneBillAdjustmentNote(b.notes, adj);
                touchedIds.add(b.billing_id);
                remToSubtract = round2(remToSubtract - take);
            }
        }

        // Still clean note on exact target bill if balance was already settled by a payment
        if (touchedIds.size === 0 && adj.month) {
            const exactBill = cloned.find((b) => b.billing_month === adj.month);
            if (exactBill) {
                const cleaned = removeOneBillAdjustmentNote(exactBill.notes, adj);
                if (cleaned !== (exactBill.notes || null)) {
                    exactBill.notes = cleaned;
                    touchedIds.add(exactBill.billing_id);
                }
            }
        }
    } else if (adj.amount < 0) {
        // Reverting a negative credit/deduction (-X): add X back onto bill(s) up to their owed cap
        let remToRestore = round2(Math.abs(adj.amount));

        const getBillHeadroom = (b: BillSnapshot & { rent_amount: number; amount_paid: number; balance: number }) => {
            const extraPos = posAdjSumByMonth.get(b.billing_month) || 0;
            const maxExpectedBal = Math.max(0, round2(b.rent_amount + extraPos - b.amount_paid));
            return Math.max(0, round2(maxExpectedBal - b.balance));
        };

        const orderedCandidates = [
            // 1. Target month first (exact 1:1 match for modern tags and latest bill of legacy splits)
            ...(adj.month ? cloned.filter((b) => b.billing_month === adj.month) : []),
            // 2. Other bills bearing negative reduction notes (most recent first or chronological FIFO)
            ...cloned.filter(
                (b) =>
                    b.billing_month !== adj.month &&
                    removeOneBillAdjustmentNote(b.notes, adj) !== (b.notes || null)
            ),
            // 3. Any remaining earlier bills with headroom (chronological)
            ...cloned.filter((b) => b.billing_month !== adj.month),
        ];

        const seen = new Set<number>();
        for (const b of orderedCandidates) {
            if (remToRestore <= 0) break;
            if (seen.has(b.billing_id)) continue;
            seen.add(b.billing_id);

            const headroom = getBillHeadroom(b);
            if (headroom <= 0) continue;

            const addBack = Math.min(headroom, remToRestore);
            if (addBack > 0) {
                b.balance = round2(b.balance + addBack);
                b.status = computeStatus(b.balance, b.amount_paid);
                b.notes = removeOneBillAdjustmentNote(b.notes, adj);
                touchedIds.add(b.billing_id);
                remToRestore = round2(remToRestore - addBack);
            }
        }

        // If the original deduction reduced a bill beyond rent_amount - amount_paid (rare edge case)
        // and no headroom remained, restore onto exact target month directly if present
        if (remToRestore > 0 && adj.month) {
            const exactBill = cloned.find((b) => b.billing_month === adj.month);
            if (exactBill) {
                exactBill.balance = round2(exactBill.balance + remToRestore);
                exactBill.status = computeStatus(exactBill.balance, exactBill.amount_paid);
                exactBill.notes = removeOneBillAdjustmentNote(exactBill.notes, adj);
                touchedIds.add(exactBill.billing_id);
                remToRestore = 0;
            }
        }
    }

    const billPatches: AdjustmentRevertBillPatch[] = cloned
        .filter((b) => touchedIds.has(b.billing_id))
        .map((b) => {
            const prevBal = prevBalances.get(b.billing_id) ?? b.balance;
            return {
                billing_id: b.billing_id,
                billing_month: b.billing_month,
                previous_balance: prevBal,
                balance: b.balance,
                status: computeStatus(b.balance, b.amount_paid),
                notes: b.notes ?? null,
                delta_applied: round2(b.balance - prevBal),
            };
        });

    const newTenantBalance = round2(cloned.reduce((s, b) => s + Math.max(0, b.balance), 0));
    const restoredAmount = round2(billPatches.reduce((s, p) => s + p.delta_applied, 0));
    const affectedMonths = Array.from(
        new Set([
            ...(adj.month ? [adj.month] : []),
            ...billPatches.map((p) => p.billing_month).filter(Boolean),
        ])
    ).sort();

    return {
        adjustment: adj,
        billPatches,
        newTenantNotes,
        newTenantBalance,
        restoredAmount,
        affectedMonths,
    };
}

/**
 * Helper to parse adjustment snippets stored directly in `arms_billing.notes`
 * so the UI can show exact bill-level ledger audit alongside tenant tags.
 */
export function parseBillAdjustmentSnippets(billNotes?: string | null): Array<{
    category: string;
    amount: number;
    description: string;
    rawSnippet: string;
}> {
    if (!billNotes) return [];
    const results: Array<{ category: string; amount: number; description: string; rawSnippet: string }> = [];
    const parts = String(billNotes).split(/\s*\|\s*/);
    for (const part of parts) {
        const m = part.trim().match(/^\[([^:\]]+):\s*([+-]*\d+(?:\.\d+)?)\s*(?:\(([^)]*)\))?\]$/i);
        if (!m) continue;
        const normalized = m[2].replace(/^\+-/, '-').replace(/^\+\+/, '+');
        const amt = parseFloat(normalized);
        if (isNaN(amt)) continue;
        results.push({
            category: m[1].trim(),
            amount: amt,
            description: m[3]?.trim() || 'Adjustment',
            rawSnippet: part.trim(),
        });
    }
    return results;
}

export function hasNonAdjustmentRentNotesOnly(notes?: string | null): string | null {
    const clean = stripNonRentAdjustments(notes);
    return clean || null;
}
