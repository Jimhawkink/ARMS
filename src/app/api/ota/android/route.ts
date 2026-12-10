import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Self-hosted Expo Updates Protocol v1 endpoint for Android silent OTA updates.
 * Serves bundles generated locally by `arms-mobile/publish_ota.ps1` (via `npx expo export`)
 * and hosted directly from Vercel (`public/ota/android/latest.json`) — NO EAS Build / Expo cloud required.
 */
export async function GET(req: NextRequest) {
    try {
        const protocolVersion = req.headers.get('expo-protocol-version') || '1';
        const platform = (req.headers.get('expo-platform') || 'android').toLowerCase();
        const runtimeVersion = req.headers.get('expo-runtime-version') || '';
        const currentUpdateId = req.headers.get('expo-current-update-id') || '';

        const noUpdateHeaders = {
            'expo-protocol-version': protocolVersion === '0' ? '0' : '1',
            'expo-sfv-version': '0',
            'Cache-Control': 'no-store, max-age=0',
        };

        if (platform !== 'android') {
            return new NextResponse(null, { status: 204, headers: noUpdateHeaders });
        }

        const manifestPath = path.join(process.cwd(), 'public', 'ota', 'android', 'latest.json');
        if (!fs.existsSync(manifestPath)) {
            return new NextResponse(null, { status: 204, headers: noUpdateHeaders });
        }

        const raw = fs.readFileSync(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);

        if (!manifest || !manifest.id || !manifest.launchAsset?.url) {
            return new NextResponse(null, { status: 204, headers: noUpdateHeaders });
        }

        if (runtimeVersion && manifest.runtimeVersion && manifest.runtimeVersion !== runtimeVersion) {
            return new NextResponse(null, { status: 204, headers: noUpdateHeaders });
        }

        if (currentUpdateId && manifest.id === currentUpdateId) {
            return new NextResponse(null, { status: 204, headers: noUpdateHeaders });
        }

        return NextResponse.json(manifest, {
            status: 200,
            headers: {
                'expo-protocol-version': '1',
                'expo-sfv-version': '0',
                'Cache-Control': 'private, max-age=0',
                'Content-Type': 'application/json',
            },
        });
    } catch {
        return new NextResponse(null, {
            status: 204,
            headers: {
                'expo-protocol-version': '1',
                'expo-sfv-version': '0',
                'Cache-Control': 'no-store, max-age=0',
            },
        });
    }
}
