import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

// ============================================================
// WhatsApp Business Cloud API — Send Text, Template, or Receipt Image
// Uses Meta's Cloud API (graph.facebook.com/v19.0)
// ============================================================

function normalizeWaNumber(raw: string): string {
    const digits = raw.replace(/[^0-9]/g, '');
    if (digits.startsWith('0')) return '254' + digits.slice(1);
    if (digits.startsWith('7') || digits.startsWith('1')) return '254' + digits;
    return digits;
}

async function resolveWhatsAppCredentials(overridePhoneId?: string, overrideToken?: string) {
    if (overridePhoneId && overrideToken) {
        return { enabled: true, phoneNumberId: overridePhoneId, accessToken: overrideToken };
    }
    const { data } = await supabaseAdmin
        .from('arms_settings')
        .select('setting_key, setting_value')
        .in('setting_key', ['whatsapp_enabled', 'whatsapp_phone_number_id', 'whatsapp_access_token']);

    const map: Record<string, string> = {};
    (data || []).forEach((r: any) => { map[r.setting_key] = r.setting_value; });

    const enabled = map['whatsapp_enabled'] === 'true';
    const phoneNumberId = overridePhoneId || map['whatsapp_phone_number_id'] || '';
    const accessToken = overrideToken || map['whatsapp_access_token'] || '';
    return {
        enabled: enabled && !!phoneNumberId && !!accessToken,
        phoneNumberId,
        accessToken,
    };
}

export async function GET() {
    try {
        const creds = await resolveWhatsAppCredentials();
        return NextResponse.json({ configured: creds.enabled });
    } catch {
        return NextResponse.json({ configured: false });
    }
}

export async function POST(req: NextRequest) {
    try {
        const contentType = req.headers.get('content-type') || '';

        let to = '';
        let message = '';
        let phoneNumberId = '';
        let accessToken = '';
        let messageType: 'text' | 'template' | 'image' = 'text';
        let templateName = '';
        let templateParams: string[] | undefined;
        let imageBlob: Blob | null = null;
        let filename = 'receipt.png';

        if (contentType.includes('multipart/form-data')) {
            const form = await req.formData();
            to = String(form.get('to') || '');
            message = String(form.get('caption') || form.get('message') || '');
            phoneNumberId = String(form.get('phoneNumberId') || '');
            accessToken = String(form.get('accessToken') || '');
            messageType = (String(form.get('messageType') || 'image') as any);
            const file = form.get('file');
            if (file instanceof Blob) {
                imageBlob = file;
                if ('name' in file && typeof (file as File).name === 'string') {
                    filename = (file as File).name;
                }
            }
        } else {
            const json = await req.json();
            to = String(json.to || '');
            message = String(json.message || json.caption || '');
            phoneNumberId = String(json.phoneNumberId || '');
            accessToken = String(json.accessToken || '');
            messageType = json.messageType || 'text';
            templateName = json.templateName || '';
            templateParams = json.templateParams;

            if (json.imageBase64) {
                messageType = 'image';
                const cleanBase64 = String(json.imageBase64).replace(/^data:image\/\w+;base64,/, '');
                const bytes = Buffer.from(cleanBase64, 'base64');
                imageBlob = new Blob([bytes], { type: 'image/png' });
                if (json.filename) filename = String(json.filename);
            }
        }

        const creds = await resolveWhatsAppCredentials(phoneNumberId, accessToken);
        if (!creds.phoneNumberId || !creds.accessToken || (!phoneNumberId && !creds.enabled)) {
            return NextResponse.json(
                { success: false, notConfigured: true, error: 'WhatsApp Business API is not configured yet' },
                { status: 400 }
            );
        }

        if (!to) {
            return NextResponse.json({ success: false, error: 'Missing required field: to' }, { status: 400 });
        }

        const normalizedPhone = normalizeWaNumber(to);
        if (!normalizedPhone) {
            return NextResponse.json({ success: false, error: 'Invalid recipient phone number' }, { status: 400 });
        }

        const messagesUrl = `https://graph.facebook.com/v19.0/${creds.phoneNumberId}/messages`;
        let body: any;

        if (messageType === 'image') {
            if (!imageBlob) {
                return NextResponse.json({ success: false, error: 'Missing image file for WhatsApp receipt' }, { status: 400 });
            }

            // 1. Upload PNG image to Meta WhatsApp Cloud Media API
            const mediaForm = new FormData();
            mediaForm.append('messaging_product', 'whatsapp');
            mediaForm.append('type', 'image/png');
            mediaForm.append('file', imageBlob, filename);

            const mediaRes = await fetch(`https://graph.facebook.com/v19.0/${creds.phoneNumberId}/media`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${creds.accessToken}`,
                },
                body: mediaForm,
            });
            const mediaResult = await mediaRes.json();
            if (!mediaRes.ok || !mediaResult?.id) {
                const errMsg = mediaResult?.error?.message || 'Failed to upload receipt image to WhatsApp Cloud API';
                console.error('WhatsApp Media upload error:', JSON.stringify(mediaResult));
                return NextResponse.json({ success: false, error: errMsg, raw: mediaResult }, { status: mediaRes.status || 500 });
            }

            // 2. Send uploaded image as a WhatsApp image message
            body = {
                messaging_product: 'whatsapp',
                to: normalizedPhone,
                type: 'image',
                image: {
                    id: mediaResult.id,
                    ...(message ? { caption: message } : {}),
                },
            };
        } else if (messageType === 'template' && templateName) {
            if (!message && !templateParams) {
                return NextResponse.json({ success: false, error: 'Missing message or template parameters' }, { status: 400 });
            }
            // Template message (pre-approved by Meta)
            body = {
                messaging_product: 'whatsapp',
                to: normalizedPhone,
                type: 'template',
                template: {
                    name: templateName,
                    language: { code: 'en' },
                    components: templateParams
                        ? [{ type: 'body', parameters: templateParams.map((p: string) => ({ type: 'text', text: p })) }]
                        : [],
                },
            };
        } else {
            if (!message) {
                return NextResponse.json({ success: false, error: 'Missing required field: message' }, { status: 400 });
            }
            // Free-form text message (only works within 24h window after tenant messages you)
            body = {
                messaging_product: 'whatsapp',
                to: normalizedPhone,
                type: 'text',
                text: { body: message, preview_url: false },
            };
        }

        const response = await fetch(messagesUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${creds.accessToken}`,
            },
            body: JSON.stringify(body),
        });

        const result = await response.json();

        if (!response.ok) {
            const errMsg = result?.error?.message || result?.error?.error_data?.details || 'WhatsApp API error';
            console.error('WhatsApp API error:', JSON.stringify(result));
            return NextResponse.json({ success: false, error: errMsg, raw: result }, { status: response.status });
        }

        const messageId = result?.messages?.[0]?.id;
        return NextResponse.json({
            success: true,
            messageId,
            to: normalizedPhone,
            status: result?.messages?.[0]?.message_status || 'sent',
        });
    } catch (error: any) {
        console.error('WhatsApp send error:', error.message);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
