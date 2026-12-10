import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { getNairobiNow, localMonthStr, parseSafaricomTransTimeToIso } from '@/lib/penaltyAudit';
import { syncPenaltiesForMonth } from '@/lib/penaltySync';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => ({}));
        const singleId = body?.transactionId ? Number(body.transactionId) : null;

        // Re-match unmatched M-Pesa transactions (single or all)
        let query = supabase
            .from('arms_mpesa_transactions')
            .select('*')
            .eq('matched', false);
        if (singleId) {
            query = query.eq('id', singleId);
        }
        const { data: unmatched, error } = await query;

        if (error) return NextResponse.json({ error: 'Failed to fetch transactions' }, { status: 500 });
        if (!unmatched || unmatched.length === 0) return NextResponse.json({ message: 'No unmatched transactions', matched: 0 });

        let matchedCount = 0;
        for (const txn of unmatched) {
            const phone = txn.msisdn?.replace(/^254/, '0');
            if (!phone) continue;

            const { data: tenant } = await supabase
                .from('arms_tenants')
                .select('*')
                .eq('phone', phone)
                .eq('status', 'Active')
                .single();

            if (!tenant) continue;

            const amount = txn.trans_amount || 0;

            // ═══ DUPLICATE CHECK: Skip if receipt already recorded ═══
            if (txn.trans_id) {
                const { data: existingPayment } = await supabase
                    .from('arms_payments')
                    .select('payment_id')
                    .eq('mpesa_receipt', txn.trans_id)
                    .maybeSingle();

                if (existingPayment) {
                    // Mark as matched but don't create duplicate payment
                    await supabase.from('arms_mpesa_transactions').update({
                        matched: true, tenant_id: tenant.tenant_id,
                        payment_id: existingPayment.payment_id,
                        matched_at: new Date().toISOString()
                    }).eq('id', txn.id);
                    matchedCount++;
                    continue;
                }
            }

            // Get unpaid bills FIFO
            const { data: bills } = await supabase
                .from('arms_billing')
                .select('*')
                .eq('tenant_id', tenant.tenant_id)
                .gt('balance', 0)
                .order('billing_date', { ascending: true });

            let remaining = amount;
            const allocs: { id: number; amt: number }[] = [];
            if (bills) {
                for (const b of bills) {
                    if (remaining <= 0) break;
                    const a = Math.min(remaining, b.balance);
                    allocs.push({ id: b.billing_id, amt: a });
                    remaining -= a;
                }
            }

            const actualPaymentIso = parseSafaricomTransTimeToIso(txn.trans_time) || new Date().toISOString();

            // Record payment using true M-Pesa transaction timestamp
            const { data: payment } = await supabase.from('arms_payments').insert([{
                tenant_id: tenant.tenant_id,
                billing_id: allocs.length > 0 ? allocs[0].id : null,
                location_id: tenant.location_id,
                amount,
                payment_method: 'M-Pesa',
                mpesa_receipt: txn.trans_id,
                mpesa_phone: phone,
                recorded_by: 'M-Pesa Re-Match',
                notes: `Re-matched M-Pesa: ${txn.first_name || ''} ${txn.last_name || ''}`,
                payment_date: actualPaymentIso
            }]).select().single();

            if (payment) {
                for (const a of allocs) {
                    const bill = bills?.find(b => b.billing_id === a.id);
                    if (bill) {
                        const np = (bill.amount_paid || 0) + a.amt;
                        const nb = bill.rent_amount - np;
                        await supabase.from('arms_billing').update({
                            amount_paid: np, balance: Math.max(0, nb),
                            status: nb <= 0 ? 'Paid' : np > 0 ? 'Partial' : 'Unpaid',
                            updated_at: new Date().toISOString()
                        }).eq('billing_id', a.id);
                    }
                }

                await supabase.from('arms_tenants').update({
                    balance: Math.max(0, (tenant.balance || 0) - amount),
                    updated_at: new Date().toISOString()
                }).eq('tenant_id', tenant.tenant_id);

                await supabase.from('arms_mpesa_transactions').update({
                    matched: true, tenant_id: tenant.tenant_id, payment_id: payment.payment_id,
                    matched_at: new Date().toISOString()
                }).eq('id', txn.id);

                // Auto-reconcile any wrongful penalties if this M-Pesa receipt arrived on/before the 5th
                await syncPenaltiesForMonth({
                    targetMonth: localMonthStr(getNairobiNow()),
                    tenantId: tenant.tenant_id,
                }).catch(() => {});

                matchedCount++;
            }
        }

        return NextResponse.json({ message: `Re-matched ${matchedCount} of ${unmatched.length} transactions`, matched: matchedCount });
    } catch (error) {
        console.error('Auto-match error:', error);
        return NextResponse.json({ error: 'Internal error' }, { status: 500 });
    }
}
