'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FiCheck, FiDownload, FiPrinter, FiShare2, FiX } from 'react-icons/fi';
import { toBlob } from 'html-to-image';
import toast from 'react-hot-toast';

interface ReceiptProps {
    payment: {
        payment_id?: number;
        tenant_name: string;
        phone: string;
        id_number?: string;
        unit_name: string;
        location_name: string;
        monthly_rent: number;
        amount: number;
        payment_method: string;
        mpesa_receipt?: string;
        payment_date: string;
        payment_month: string;
        balance_before: number;   // balance BEFORE this payment
        balance_after: number;    // balance AFTER this payment
        recorded_by?: string;
        notes?: string;
        // Explicit FIFO breakdown (preferred over computed)
        arrears_paid?: number;
        current_rent_paid?: number;
        penalty_amount?: number;
        penalty_days?: number;
    };
    onClose: () => void;
}

export default function RentReceipt({ payment, onClose }: ReceiptProps) {
    const receiptRef = useRef<HTMLDivElement>(null);
    const fallbackIdRef = useRef<number>(Date.now());
    const [sharing, setSharing] = useState(false);
    const [waApiConfigured, setWaApiConfigured] = useState(false);
    const [shareHint, setShareHint] = useState<{ type: 'sent' | 'copied' | 'downloaded'; waUrl: string } | null>(null);

    useEffect(() => {
        let active = true;
        fetch('/api/whatsapp/send')
            .then(r => r.json())
            .then(d => { if (active && d?.configured) setWaApiConfigured(true); })
            .catch(() => {});
        return () => { active = false; };
    }, []);

    const fmt = (n: number) => `KES ${(n || 0).toLocaleString()}`;
    const now = new Date(payment.payment_date);
    const dateStr = now.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const receiptNo = useMemo(
        () => `ARMS-${String(payment.payment_id || fallbackIdRef.current).slice(-6).padStart(6, '0')}`,
        [payment.payment_id]
    );
    const monthLabel = (() => { try { return new Date(payment.payment_month + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); } catch { return payment.payment_month || '-'; } })();

    // ===== FIFO Allocation Breakdown =====
    const totalDue = payment.balance_before;  // total outstanding before payment
    const rent = payment.monthly_rent;
    const amountPaid = payment.amount;
    const remainingBalance = payment.balance_after;

    // Use explicit values from payment record (most accurate).
    // Fall back to computed estimate for older payments without tags.
    const arrearsPaid = payment.arrears_paid !== undefined
        ? payment.arrears_paid
        : Math.min(amountPaid, Math.max(0, totalDue - rent));
    const currentRentPaid = payment.current_rent_paid !== undefined
        ? payment.current_rent_paid
        : Math.max(0, amountPaid - arrearsPaid);
    const arrears = Math.max(0, totalDue - rent); // display: previous arrears before payment

    const handlePrint = () => {
        const printContent = receiptRef.current?.innerHTML;
        if (!printContent) return;
        const w = window.open('', '_blank', 'width=320,height=700');
        if (!w) return;
        w.document.write(`<!DOCTYPE html><html><head><title>ARMS Receipt</title><style>
            @page { size: 80mm auto; margin: 0; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; width: 80mm; padding: 6mm; color: #000; }
            .r-center { text-align: center; }
            .r-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 11px; }
            .r-row .lb { color: #000; }
            .r-row .vl { font-weight: 600; text-align: right; }
            .r-divider { border-top: 1px dashed #ccc; margin: 6px 0; }
            .r-thick { border-top: 2px dashed #333; margin: 8px 0; }
            .r-heading { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #000; letter-spacing: 1px; margin-bottom: 3px; border-bottom: 1px solid #eee; padding-bottom: 2px; }
            .r-box { padding: 6px; border-radius: 4px; margin: 6px 0; text-align: center; }
            .r-green { background: #f0fdf4; border: 1px solid #bbf7d0; }
            .r-red { background: #fef2f2; border: 1px solid #fecaca; }
            .r-blue { background: #eff6ff; border: 1px solid #bfdbfe; }
            .r-amt { font-size: 20px; font-weight: 900; }
            .r-lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 1px; }
            .r-stamp { display: inline-block; font-size: 14px; font-weight: 900; color: #000; border: 2px solid #000; padding: 2px 14px; border-radius: 4px; transform: rotate(-3deg); }
            .r-footer { text-align: center; font-size: 9px; color: #000; margin-top: 8px; }
            .r-badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 700; }
        </style></head><body>${printContent}</body></html>`);
        w.document.close();
        setTimeout(() => { w.print(); }, 300);
    };

    const normalizeWaPhone = (phone?: string) => {
        const digits = (phone || '').replace(/[^0-9]/g, '');
        if (!digits) return '';
        if (digits.startsWith('0')) return '254' + digits.slice(1);
        if (digits.startsWith('7') || digits.startsWith('1')) return '254' + digits;
        return digits;
    };

    const captureReceiptBlob = async (): Promise<Blob> => {
        const el = receiptRef.current;
        if (!el) throw new Error('Receipt preview is not ready');
        const width = el.offsetWidth;
        const height = el.scrollHeight || el.offsetHeight;
        const blob = await toBlob(el, {
            pixelRatio: 3,
            backgroundColor: '#ffffff',
            skipFonts: true,
            width,
            height,
            style: {
                margin: '0',
            },
        });
        if (!blob) throw new Error('Could not generate receipt image');
        return blob;
    };

    const downloadReceiptBlob = (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${receiptNo}-${(payment.tenant_name || 'Receipt').replace(/[^a-z0-9]+/gi, '_')}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    };

    const copyBlobToClipboard = async (blobPromise: Promise<Blob>): Promise<{ copied: boolean; blob: Blob }> => {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            try {
                // Pass Promise<Blob> directly so browsers keep user-activation gesture alive
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
                return { copied: true, blob: await blobPromise };
            } catch {
                const blob = await blobPromise;
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    return { copied: true, blob };
                } catch {
                    return { copied: false, blob };
                }
            }
        }
        return { copied: false, blob: await blobPromise };
    };

    const handleDownloadImage = async () => {
        setSharing(true);
        try {
            const blob = await captureReceiptBlob();
            downloadReceiptBlob(blob);
            toast.success(`Saved ${receiptNo}.png`);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save receipt image');
        } finally {
            setSharing(false);
        }
    };

    const shareViaDeviceFallback = async (blobPromise: Promise<Blob>, waUrl: string, filename: string) => {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile) {
            const blob = await blobPromise;
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({
                        title: `Rent Receipt - ${payment.tenant_name}`,
                        files: [file],
                    });
                    return;
                } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                }
            }
            downloadReceiptBlob(blob);
            setShareHint({ type: 'downloaded', waUrl });
            toast.success('Receipt image saved — attach it in WhatsApp');
            window.open(waUrl, '_blank');
            return;
        }

        // Desktop (Windows / macOS): Copy exact 80mm receipt PNG to clipboard & open WhatsApp chat
        const { copied, blob } = await copyBlobToClipboard(blobPromise);
        if (copied) {
            setShareHint({ type: 'copied', waUrl });
            toast.success('Exact receipt image copied! Press Ctrl+V in WhatsApp to send.', { duration: 5000 });
        } else {
            downloadReceiptBlob(blob);
            setShareHint({ type: 'downloaded', waUrl });
            toast.success('Receipt image downloaded! Drag or attach it in WhatsApp.', { duration: 5000 });
        }
        window.open(waUrl, '_blank');
    };

    const handleShare = async () => {
        setSharing(true);
        setShareHint(null);
        try {
            const waPhone = normalizeWaPhone(payment.phone);
            const waUrl = waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/';
            const filename = `${receiptNo}-${(payment.tenant_name || 'Receipt').replace(/[^a-z0-9]+/gi, '_')}.png`;
            const blobPromise = captureReceiptBlob();

            // 1. Automated Server Send via Meta WhatsApp Cloud API (if configured in Messaging Hub)
            if (waApiConfigured && waPhone) {
                const blob = await blobPromise;
                const form = new FormData();
                form.append('to', waPhone);
                form.append('messageType', 'image');
                form.append('caption', `ARMS Rent Receipt ${receiptNo} — ${payment.tenant_name}`);
                form.append('file', blob, filename);

                const apiRes = await fetch('/api/whatsapp/send', { method: 'POST', body: form });
                const apiData = await apiRes.json().catch(() => ({}));
                if (apiRes.ok && apiData?.success) {
                    setShareHint({ type: 'sent', waUrl });
                    toast.success(`Exact receipt image sent automatically to ${payment.tenant_name}'s WhatsApp!`, { duration: 5000 });
                    return;
                }
                if (!apiData?.notConfigured) {
                    toast.error(`Cloud API: ${apiData?.error || 'Could not auto-send'} — falling back to WhatsApp chat`, { duration: 4000 });
                }
                await shareViaDeviceFallback(Promise.resolve(blob), waUrl, filename);
                return;
            }

            // 2. Direct Mobile Share / Desktop Clipboard + WhatsApp Chat
            await shareViaDeviceFallback(blobPromise, waUrl, filename);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to prepare receipt image for WhatsApp');
        } finally {
            setSharing(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose} style={{ zIndex: 9999 }}>
            <div className="modal-content" style={{ maxWidth: '380px', padding: 0 }} onClick={e => e.stopPropagation()}>
                {/* Action buttons */}
                <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100 no-print">
                    <div className="flex items-center gap-1.5">
                        <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition shadow-sm">
                            <FiPrinter size={14} /> Print 80mm
                        </button>
                        <button
                            onClick={handleShare}
                            disabled={sharing}
                            className="flex items-center gap-1.5 px-3 py-2 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition shadow-sm disabled:opacity-60"
                        >
                            <FiShare2 size={14} /> {sharing ? (waApiConfigured ? 'Sending…' : 'Preparing…') : 'WhatsApp'}
                        </button>
                        <button
                            onClick={handleDownloadImage}
                            disabled={sharing}
                            title="Download Receipt Image (PNG)"
                            className="flex items-center justify-center p-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-100 transition shadow-xs disabled:opacity-60"
                        >
                            <FiDownload size={14} />
                        </button>
                    </div>
                    <button onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition"><FiX size={16} /></button>
                </div>

                {shareHint && (
                    <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-[11px] text-emerald-800 font-semibold no-print">
                        <span className="flex items-center gap-1.5">
                            <FiCheck size={13} className="text-emerald-600 flex-shrink-0" />
                            {shareHint.type === 'sent'
                                ? `Exact receipt image sent directly to ${payment.tenant_name}'s WhatsApp!`
                                : shareHint.type === 'copied'
                                    ? 'Receipt image copied! Press Ctrl+V in WhatsApp to send.'
                                    : 'Receipt image saved! Attach/drag the PNG file into WhatsApp.'}
                        </span>
                        <a
                            href={shareHint.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 underline font-bold flex-shrink-0"
                        >
                            Open Chat
                        </a>
                    </div>
                )}

                {/* Receipt Content — 80mm width with inline styles for correct print & image capture */}
                <div ref={receiptRef} style={{ width: '80mm', boxSizing: 'border-box', margin: '0 auto', padding: '6mm', fontFamily: "Arial, Helvetica, sans-serif", fontSize: '12px', background: '#fff', color: '#1e293b' }}>

                    {/* Header */}
                    <div style={{ textAlign: 'center', borderBottom: '2px dashed #333', paddingBottom: 8, marginBottom: 8 }}>
                        <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: 2 }}>🏠 ARMS</div>
                        <div style={{ fontSize: 10, color: '#000', margin: '2px 0' }}>Alpha Rental Management System</div>
                        <div style={{ fontSize: 9, color: '#000' }}>Rental Payment Receipt</div>
                    </div>

                    {/* Receipt number */}
                    <div style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, background: '#f5f5f5', padding: 4, borderRadius: 4, margin: '6px 0' }}>
                        {receiptNo}
                    </div>

                    {/* Date & Time */}
                    <div style={{ margin: '6px 0' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' as const, color: '#000', letterSpacing: 1, marginBottom: 3, borderBottom: '1px solid #eee', paddingBottom: 2 }}>📅 Date & Time</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}>
                            <span style={{ color: '#000' }}>Date:</span><span style={{ fontWeight: 600 }}>{dateStr}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}>
                            <span style={{ color: '#000' }}>Time:</span><span style={{ fontWeight: 600 }}>{timeStr}</span>
                        </div>
                    </div>

                    {/* Tenant Details */}
                    <div style={{ margin: '6px 0' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' as const, color: '#000', letterSpacing: 1, marginBottom: 3, borderBottom: '1px solid #eee', paddingBottom: 2 }}>👤 Tenant Details</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>Name:</span><span style={{ fontWeight: 600 }}>{payment.tenant_name}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>Phone:</span><span style={{ fontWeight: 600 }}>{payment.phone}</span></div>
                        {payment.id_number && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>ID No:</span><span style={{ fontWeight: 600 }}>{payment.id_number}</span></div>}
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>House:</span><span style={{ fontWeight: 600 }}>{payment.unit_name}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>Location:</span><span style={{ fontWeight: 600 }}>{payment.location_name}</span></div>
                    </div>

                    <div style={{ borderTop: '1px dashed #ccc', margin: '6px 0' }}></div>

                    {/* Rent & Charges Section */}
                    <div style={{ margin: '6px 0' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' as const, color: '#000', letterSpacing: 1, marginBottom: 3, borderBottom: '1px solid #eee', paddingBottom: 2 }}>📋 Charges</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>For Month:</span><span style={{ fontWeight: 700, color: '#000' }}>{monthLabel}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>Monthly Rent:</span><span style={{ fontWeight: 600 }}>{fmt(rent)}</span></div>
                        {arrears > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000', fontWeight: 600 }}>⚠️ Previous Arrears:</span><span style={{ fontWeight: 700, color: '#000' }}>{fmt(arrears)}</span></div>
                        )}
                        {payment.penalty_amount && payment.penalty_amount > 0 ? (
                            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}>
                                <span style={{ color: '#b91c1c', fontWeight: 700 }}>⚡ Late Penalty ({payment.penalty_days || 3}d):</span>
                                <span style={{ fontWeight: 700, color: '#b91c1c' }}>+{fmt(payment.penalty_amount)}</span>
                            </div>
                        ) : null}
                        <div style={{ borderTop: '1px solid #e5e7eb', margin: '4px 0' }}></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, fontWeight: 700 }}><span>Total Due:</span><span>{fmt(totalDue)}</span></div>
                    </div>

                    <div style={{ borderTop: '1px dashed #ccc', margin: '6px 0' }}></div>

                    {/* Payment Method */}
                    <div style={{ margin: '6px 0' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase' as const, color: '#000', letterSpacing: 1, marginBottom: 3, borderBottom: '1px solid #eee', paddingBottom: 2 }}>💳 Payment Info</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}>
                            <span style={{ color: '#000' }}>Method:</span>
                            <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 700, background: payment.payment_method === 'M-Pesa' ? '#d1fae5' : '#dbeafe', color: '#000' }}>
                                {payment.payment_method === 'M-Pesa' ? '📱' : '💵'} {payment.payment_method}
                            </span>
                        </div>
                        {payment.mpesa_receipt && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 11 }}><span style={{ color: '#000' }}>M-Pesa Ref:</span><span style={{ fontWeight: 600 }}>{payment.mpesa_receipt}</span></div>}
                    </div>

                    {/* Amount Paid */}
                    <div style={{ textAlign: 'center', margin: '8px 0', padding: 8, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6 }}>
                        <div style={{ fontSize: 9, color: '#000', textTransform: 'uppercase' as const, letterSpacing: 1 }}>Amount Paid</div>
                        <div style={{ fontSize: 22, fontWeight: 900, color: '#000' }}>{fmt(amountPaid)}</div>
                    </div>

                    {/* Allocation Breakdown */}
                    {(arrears > 0 || currentRentPaid > 0) && (
                        <div style={{ margin: '6px 0', padding: 6, background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6 }}>
                            <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase' as const, color: '#000', letterSpacing: 1, marginBottom: 4, textAlign: 'center' }}>💡 Payment Allocation (FIFO)</div>
                            {arrears > 0 && arrearsPaid > 0 && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 4px', fontSize: 11 }}>
                                    <span style={{ color: '#000' }}>→ Arrears Cleared:</span><span style={{ fontWeight: 700, color: '#000' }}>{fmt(arrearsPaid)}</span>
                                </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 4px', fontSize: 11 }}>
                                <span style={{ color: '#000' }}>→ Current Month Rent:</span><span style={{ fontWeight: 700, color: '#000' }}>{fmt(currentRentPaid)}</span>
                            </div>
                        </div>
                    )}

                    {/* Balance */}
                    <div style={{ textAlign: 'center', margin: '6px 0', padding: 6, borderRadius: 6, background: remainingBalance > 0 ? '#fef2f2' : '#f0fdf4', border: `1px solid ${remainingBalance > 0 ? '#fecaca' : '#bbf7d0'}` }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase' as const, letterSpacing: 1, color: '#000' }}>
                            {remainingBalance > 0 ? '⚠️ Balance Due' : '✅ No Balance Due'}
                        </div>
                        <div style={{ fontSize: 18, fontWeight: 800, color: '#000' }}>
                            {fmt(remainingBalance)}
                        </div>
                    </div>

                    {/* PAID Stamp */}
                    <div style={{ textAlign: 'center', margin: '8px 0' }}>
                        <span style={{ display: 'inline-block', fontSize: 14, fontWeight: 900, color: '#000', border: '2px solid #000', padding: '2px 14px', borderRadius: 4, transform: 'rotate(-3deg)' }}>✓ PAID</span>
                    </div>

                    {/* Footer */}
                    <div style={{ textAlign: 'center', fontSize: 9, color: '#000', marginTop: 8, paddingTop: 8, borderTop: '2px dashed #333' }}>
                        <p style={{ margin: '2px 0' }}>Thank you for your payment!</p>
                        <p style={{ margin: '2px 0' }}>Alpha Rental Management System</p>
                        <p style={{ margin: '2px 0' }}>Developed by Jimhawkins Korir • 📞 0720316175</p>
                        <p style={{ margin: '2px 0', fontSize: 8 }}>Printed: {new Date().toLocaleString()}</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
