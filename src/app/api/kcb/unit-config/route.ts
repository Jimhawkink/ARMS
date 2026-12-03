import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/* ─────────────────────────────────────────────────────────────
   GET /api/kcb/unit-config?tenant_id=<id>
   Returns whether KCB is configured for a tenant's unit.
   Called by mobile APK before showing the KCB Buni pay button.

   Strategy:
   Reads per-unit configuration strictly from DB (arms_unit_kcb_config)
   using supabaseAdmin (bypasses RLS). No global env var fallback so
   multiple tills never get mixed up.
───────────────────────────────────────────────────────────── */
export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const tenantIdParam = searchParams.get("tenant_id");

    if (!tenantIdParam) {
        return NextResponse.json({ error: "tenant_id query param required" }, { status: 400 });
    }

    const tenantId = parseInt(tenantIdParam, 10);
    if (isNaN(tenantId)) {
        return NextResponse.json({ error: "tenant_id must be a number" }, { status: 400 });
    }

    try {
        // 1. Get tenant's unit_id
        const { data: tenant, error: tenantErr } = await supabase
            .from("arms_tenants")
            .select("unit_id")
            .eq("tenant_id", tenantId)
            .single();

        if (tenantErr || !tenant?.unit_id) {
            return NextResponse.json({ error: "Tenant not found or has no unit", kcbConfigured: false }, { status: 404 });
        }

        // 2. Try DB lookup (requires service role key / RLS bypass)
        const { data: config } = await supabase
            .from("arms_unit_kcb_config")
            .select("account_number, environment")
            .eq("unit_id", tenant.unit_id)
            .eq("active", true)
            .maybeSingle();

        if (config?.account_number) {
            return NextResponse.json({
                kcbConfigured:  true,
                environment:    config.environment || "production",
                account_number: config.account_number,
                source:         "db",
            });
        }

        // 3. Truly not configured in Settings DB
        return NextResponse.json({
            kcbConfigured: false,
            message:       "KCB not configured for this unit",
        });

    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
