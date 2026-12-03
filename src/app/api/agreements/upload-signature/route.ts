// ARMS — Admin Signature Upload API
// POST /api/agreements/upload-signature
// Accepts base64 image or multipart form data, stores in Supabase Storage
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    try {
        const contentType = req.headers.get('content-type') || '';
        let imageBuffer: Buffer;
        let fileName = `admin_sig_${Date.now()}.png`;
        let mimeType = 'image/png';
        let templateId: number | null = null;

        if (contentType.includes('multipart/form-data')) {
            const formData = await req.formData();
            const file = formData.get('file') as File;
            if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
            const arrayBuffer = await file.arrayBuffer();
            imageBuffer = Buffer.from(arrayBuffer);
            mimeType = file.type || 'image/png';
            const cleanName = (file.name || 'signature.png').replace(/[^a-zA-Z0-9._-]/g, '_');
            fileName = `admin_sig_${Date.now()}_${cleanName}`;
            const rawTid = formData.get('template_id');
            if (rawTid && !isNaN(Number(rawTid))) templateId = Number(rawTid);
        } else {
            // Expect JSON with base64
            const { base64, filename, template_id } = await req.json();
            if (!base64) return NextResponse.json({ error: 'No base64 data' }, { status: 400 });
            const base64Data = base64.replace(/^data:image\/\w+;base64,/, '');
            imageBuffer = Buffer.from(base64Data, 'base64');
            if (filename) fileName = filename;
            if (template_id && !isNaN(Number(template_id))) templateId = Number(template_id);
        }

        // Ensure 'arms-signatures' public storage bucket exists
        const { data: buckets } = await supabase.storage.listBuckets();
        if (!(buckets || []).some((b: any) => b.name === 'arms-signatures')) {
            await supabase.storage.createBucket('arms-signatures', {
                public: true,
                fileSizeLimit: 5242880,
                allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
            });
        }

        // Upload to Supabase Storage bucket 'arms-signatures'
        const { data, error } = await supabase.storage
            .from('arms-signatures')
            .upload(fileName, imageBuffer, {
                contentType: mimeType,
                upsert: true,
            });

        if (error) {
            console.error('Storage upload error:', error.message);
            return NextResponse.json({
                error: `Upload failed: ${error.message}`
            }, { status: 500 });
        }

        const { data: urlData } = supabase.storage.from('arms-signatures').getPublicUrl(fileName);

        // Persist uploaded signature URL onto the agreement template if template_id was provided
        if (templateId && urlData?.publicUrl) {
            await supabase
                .from('arms_agreement_templates')
                .update({ admin_signature_url: urlData.publicUrl, updated_at: new Date().toISOString() })
                .eq('template_id', templateId);
        }

        return NextResponse.json({ url: urlData.publicUrl, path: data.path });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
