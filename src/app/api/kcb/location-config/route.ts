import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/* ─────────────────────────────────────────────────────────────
   POST /api/kcb/location-config
   Saves KCB Buni credentials for ALL units in a location.
   One save = all rooms in that location configured at once.
   Mirrors /api/mpesa/location-till-config exactly.

   Body: { location_id, account_number, consumer_key,
           consumer_secret, environment }
───────────────────────────────────────────────────────────── */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const { location_id, account_number, consumer_key, consumer_secret, environment } = body;

        if (!location_id) {
            return NextResponse.json({ error: "location_id is required" }, { status: 400 });
        }
        if (!account_number?.trim()) {
            return NextResponse.json({ error: "account_number is required" }, { status: 400 });
        }

        // Get all active unit_ids for this location
        const { data: units, error: unitsErr } = await supabase
            .from("arms_units")
            .select("unit_id")
            .eq("location_id", location_id)
            .eq("active", true);

        if (unitsErr) return NextResponse.json({ error: unitsErr.message }, { status: 500 });
        if (!units || units.length === 0) {
            return NextResponse.json({ error: "No active units found for this location" }, { status: 404 });
        }

        const unitIds = units.map((u: any) => u.unit_id);
        const now = new Date().toISOString();

        // Check existing rows in this location so blank key/secret fields inherit sibling credentials cleanly
        const { data: existingRows, error: exErr } = await supabase
            .from("arms_unit_kcb_config")
            .select("unit_id, account_number, consumer_key, consumer_secret")
            .in("unit_id", unitIds);

        if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });

        const existingSet = new Set((existingRows || []).map((r: any) => r.unit_id));
        const existingUnitIds = unitIds.filter((id: number) => existingSet.has(id));
        const missingUnitIds = unitIds.filter((id: number) => !existingSet.has(id));

        const siblingWithCreds = (existingRows || []).find(
            (r: any) => r.consumer_key?.trim() && r.consumer_secret?.trim()
        );

        const resolvedConsumerKey = consumer_key?.trim() || siblingWithCreds?.consumer_key?.trim() || "";
        const resolvedConsumerSecret = consumer_secret?.trim() || siblingWithCreds?.consumer_secret?.trim() || "";
        const hasFullCreds = Boolean(account_number?.trim() && resolvedConsumerKey && resolvedConsumerSecret);

        const sharedFields: Record<string, any> = {
            account_number: account_number.trim(),
            environment:    environment || "production",
            active:         true,
            is_configured:  hasFullCreds,
            updated_at:     now,
        };
        if (resolvedConsumerKey)    sharedFields.consumer_key    = resolvedConsumerKey;
        if (resolvedConsumerSecret) sharedFields.consumer_secret = resolvedConsumerSecret;

        // Helper retries omitting is_configured only if DB schema defines it as GENERATED ALWAYS
        const writeWithFallback = async (op: (payload: Record<string, any>) => any) => {
            const res = await op(sharedFields);
            if (res.error && res.error.code === "428C9") {
                const { is_configured: _ic, ...withoutGenerated } = sharedFields;
                return await op(withoutGenerated);
            }
            return res;
        };

        // 1. Update existing unit configs in one query
        if (existingUnitIds.length > 0) {
            const { error: updErr } = await writeWithFallback((payload) =>
                supabase
                    .from("arms_unit_kcb_config")
                    .update(payload)
                    .in("unit_id", existingUnitIds)
            );
            if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
        }

        // 2. Insert missing unit configs in one batch
        if (missingUnitIds.length > 0) {
            const { error: insErr } = await writeWithFallback((payload) =>
                supabase
                    .from("arms_unit_kcb_config")
                    .insert(missingUnitIds.map((uid: number) => ({ unit_id: uid, ...payload })))
            );
            if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
        }

        console.log(`✅ KCB config applied to ${unitIds.length} units in location ${location_id} (updated=${existingUnitIds.length}, inserted=${missingUnitIds.length})`);

        return NextResponse.json({
            success:  true,
            updated:  unitIds.length,
            location_id,
        });
    } catch (err: any) {
        console.error("POST /api/kcb/location-config error:", err);
        return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
    }
}

/* ─────────────────────────────────────────────────────────────
   DELETE /api/kcb/location-config
   Clears ALL KCB Buni credentials for every unit in a location.
   Body: { location_id }
───────────────────────────────────────────────────────────── */
export async function DELETE(request: NextRequest) {
    try {
        const { location_id } = await request.json();
        if (!location_id) {
            return NextResponse.json({ error: "location_id is required" }, { status: 400 });
        }

        // Get all unit_ids for this location
        const { data: units, error: unitsErr } = await supabase
            .from("arms_units")
            .select("unit_id")
            .eq("location_id", location_id)
            .eq("active", true);

        if (unitsErr) return NextResponse.json({ error: unitsErr.message }, { status: 500 });
        if (!units || units.length === 0) {
            return NextResponse.json({ error: "No active units found" }, { status: 404 });
        }

        const unitIds = units.map((u: any) => u.unit_id);

        // Delete KCB config rows for all units in this location
        const { error: delErr } = await supabase
            .from("arms_unit_kcb_config")
            .delete()
            .in("unit_id", unitIds);

        if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

        console.log(`🗑️ Cleared KCB config for ${unitIds.length} units in location ${location_id}`);

        return NextResponse.json({ success: true, cleared: unitIds.length, location_id });
    } catch (err: any) {
        console.error("DELETE /api/kcb/location-config error:", err);
        return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
    }
}

/* ─────────────────────────────────────────────────────────────
   GET /api/kcb/location-config
   Returns KCB config per location (masked credentials).
   Used by KcbTillsPanel in settings page.
───────────────────────────────────────────────────────────── */
function maskCred(value: string | null | undefined): string {
    if (!value || value.length === 0) return "";
    if (value.length <= 6) return "****";
    return value.slice(0, 6) + "****";
}

export async function GET() {
    try {
        // Get all locations with unit counts
        const { data: locations, error: locErr } = await supabase
            .from("arms_locations")
            .select("location_id, location_name")
            .eq("active", true)
            .order("location_name");

        if (locErr) return NextResponse.json({ error: locErr.message }, { status: 500 });

        // Get real unit counts per location
        const { data: unitCounts } = await supabase
            .from("arms_units")
            .select("location_id")
            .eq("active", true);

        const countMap: Record<number, number> = {};
        (unitCounts || []).forEach((u: any) => {
            countMap[u.location_id] = (countMap[u.location_id] || 0) + 1;
        });

        // Get KCB config — one rep row per location
        const { data: configs } = await supabase
            .from("arms_unit_kcb_config")
            .select("unit_id, account_number, consumer_key, consumer_secret, environment, is_configured, arms_units(location_id)")
            .eq("active", true);

        // Build per-location config map
        const cfgByLocation: Record<number, any> = {};
        let configuredCount: Record<number, number> = {};
        (configs || []).forEach((c: any) => {
            const lid = c.arms_units?.location_id;
            if (!lid) return;
            if (!cfgByLocation[lid]) cfgByLocation[lid] = c;
            const unitReady = Boolean(
                c.is_configured ||
                (c.account_number?.trim() && c.consumer_key?.trim() && c.consumer_secret?.trim())
            );
            if (unitReady) configuredCount[lid] = (configuredCount[lid] || 0) + 1;
        });

        const result = (locations || []).map((loc: any) => ({
            location_id:      loc.location_id,
            location_name:    loc.location_name,
            unit_count:       countMap[loc.location_id] || 0,
            configured_count: configuredCount[loc.location_id] || 0,
            account_number:   cfgByLocation[loc.location_id]?.account_number || "",
            consumer_key:     maskCred(cfgByLocation[loc.location_id]?.consumer_key),
            consumer_secret:  maskCred(cfgByLocation[loc.location_id]?.consumer_secret),
            environment:      cfgByLocation[loc.location_id]?.environment || "production",
        }));

        return NextResponse.json(result);
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
