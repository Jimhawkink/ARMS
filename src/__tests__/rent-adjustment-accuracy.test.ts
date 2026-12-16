import { describe, expect, it } from 'vitest';
import {
    getMonthAdjustmentDelta,
    getTenantMonthlyRentForMonth,
    parseAdjustmentsFromNotes,
} from '@/lib/supabase';
import {
    computeAdjustmentRevertPlan,
    parseBillAdjustmentSnippets,
    removeOneBillAdjustmentNote,
} from '@/lib/adjustmentRevert';
import { evaluatePenaltyEligibilityForTenant } from '@/lib/penaltyAudit';

const baseDeps = {
    isExemptFromMoveInPenalty: (_m: string, moveIn?: string | null) => {
        if (!moveIn) return false;
        const day = parseInt(moveIn.slice(8, 10), 10);
        return moveIn.slice(0, 7) === _m && !isNaN(day) && day >= 6;
    },
    getTenantMonthlyRentForMonth,
    getEffectiveRent: (rent: number) => rent,
    calculateMoveInProratedRent: (rent: number) => ({ rentAmount: rent }),
};

describe('Rent adjustment isolation & revert accuracy', () => {
    it('keeps structural monthly rent untouched by [ADJUSTMENT:] charges and credits', () => {
        const notes =
            'INDEPENDENT [COMRADES: Comrade 1: John | 0712345678 | 500 | 2026-10] [ADJUSTMENT: -4500 | Credit: Waiver | 2026-12] [ADJUSTMENT: +300 | Water: Meter | 2026-12]';
        expect(getTenantMonthlyRentForMonth(5000, notes, '2026-12')).toBe(5000);
        expect(getTenantMonthlyRentForMonth(5000, notes, '2026-09')).toBe(4500);
        expect(getMonthAdjustmentDelta(notes, '2026-12')).toBe(-4200);
    });

    it('parses legacy malformed +- signed adjustment tags safely', () => {
        const parsed = parseAdjustmentsFromNotes(
            '[ADJUSTMENT: +-3300 | Balance Adjustment: Fix | 2026-09] [ADJUSTMENT: +200 | Water: Oct | 2026-10]'
        );
        expect(parsed).toHaveLength(2);
        expect(parsed[0].amount).toBe(-3300);
        expect(parsed[1].amount).toBe(200);
    });

    it('reverts a single credit adjustment across arms_billing and arms_tenants cleanly', () => {
        const plan = computeAdjustmentRevertPlan({
            tenantNotes: 'INDEPENDENT [ADJUSTMENT: -4500 | Credit: Credit / Arrears Reduction | 2026-12]',
            rawTag: '[ADJUSTMENT: -4500 | Credit: Credit / Arrears Reduction | 2026-12]',
            bills: [
                {
                    billing_id: 2949,
                    billing_month: '2026-12',
                    rent_amount: 4500,
                    amount_paid: 0,
                    balance: 0,
                    status: 'Paid',
                    notes: '[Credit: -4500 (Credit / Arrears Reduction)]',
                },
            ],
        });

        expect(plan.newTenantNotes).toBe('INDEPENDENT');
        expect(plan.newTenantBalance).toBe(4500);
        expect(plan.restoredAmount).toBe(4500);
        expect(plan.billPatches).toEqual([
            {
                billing_id: 2949,
                billing_month: '2026-12',
                previous_balance: 0,
                balance: 4500,
                status: 'Unpaid',
                notes: null,
                delta_applied: 4500,
            },
        ]);
    });

    it('reverts a positive utility charge while preserving other adjustments and bill notes', () => {
        const plan = computeAdjustmentRevertPlan({
            tenantNotes:
                '[ADJUSTMENT: +200 | Water: Meter | 2026-12] [ADJUSTMENT: +500 | Repairs: Tap | 2026-12]',
            rawTag: '[ADJUSTMENT: +200 | Water: Meter | 2026-12]',
            bills: [
                {
                    billing_id: 101,
                    billing_month: '2026-12',
                    rent_amount: 4000,
                    amount_paid: 1000,
                    balance: 3700,
                    status: 'Partial',
                    notes: '[Water: +200 (Meter)] | [Repairs: +500 (Tap)]',
                },
            ],
        });

        expect(plan.newTenantBalance).toBe(3500);
        expect(plan.billPatches[0].balance).toBe(3500);
        expect(plan.billPatches[0].status).toBe('Partial');
        expect(plan.billPatches[0].notes).toBe('[Repairs: +500 (Tap)]');
        expect(plan.newTenantNotes).toBe('[ADJUSTMENT: +500 | Repairs: Tap | 2026-12]');
    });

    it('parses and removes bill-level snippets accurately', () => {
        const note = 'Vacation half-rent | [Water: -9000 (Credit / Arrears Reduction)] | [Water: +9000 (Water adjustment)]';
        const snippets = parseBillAdjustmentSnippets(note);
        expect(snippets).toHaveLength(2);
        expect(snippets[0].amount).toBe(-9000);
        expect(
            removeOneBillAdjustmentNote(note, {
                amount: -9000,
                reason: 'Water: Credit / Arrears Reduction',
            })
        ).toBe('Vacation half-rent | [Water: +9000 (Water adjustment)]');
    });

    it('does NOT let a post-5th Credit / Arrears Reduction erase a valid December 10% late penalty', () => {
        const evaluation = evaluatePenaltyEligibilityForTenant({
            targetMonth: '2026-12',
            tenant: {
                tenant_id: 999,
                monthly_rent: 4500,
                balance: 0,
                move_in_date: '2026-08-01',
                billing_start_month: '2026-12',
                is_on_vacation: false,
                notes: '[ADJUSTMENT: -4500 | Water: Credit / Arrears Reduction | 2026-12]',
            },
            bills: [
                {
                    billing_id: 1,
                    billing_month: '2026-12',
                    rent_amount: 4500,
                    amount_paid: 0,
                    balance: 0,
                    status: 'Paid',
                    notes: '[Water: -4500 (Credit / Arrears Reduction)]',
                    updated_at: '2026-12-16T10:00:00Z',
                },
            ],
            payments: [],
            deps: baseDeps,
        });

        expect(evaluation.eligible).toBe(true);
        expect(evaluation.unpaidAtGraceOnTarget).toBe(4500);
        expect(evaluation.expectedPenalty).toBe(450);
    });
});
