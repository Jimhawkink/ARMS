import * as Updates from 'expo-updates';

let inFlightSync: Promise<void> | null = null;
let lastCheckedAt = 0;
const MIN_BG_CHECK_INTERVAL_MS = 60_000;

/**
 * Silently checks for and downloads Expo EAS Over-The-Air (OTA) JS/UI updates
 * so tenants receive feature & bugfix updates without downloading or installing a new APK.
 */
export async function syncSilentOtaUpdate(opts: {
    applyImmediately?: boolean;
    timeoutMs?: number;
} = {}): Promise<void> {
    const { applyImmediately = false, timeoutMs = 3500 } = opts;

    // Never run in Metro dev mode or when native Updates runtime is disabled (e.g. old local builds)
    if (__DEV__ || !Updates.isEnabled) {
        return;
    }

    const now = Date.now();
    if (!applyImmediately && now - lastCheckedAt < MIN_BG_CHECK_INTERVAL_MS) {
        return;
    }

    if (inFlightSync) {
        return inFlightSync;
    }

    lastCheckedAt = now;

    const runSync = async () => {
        try {
            const check = await Updates.checkForUpdateAsync();
            if (!check.isAvailable) {
                return;
            }

            const fetched = await Updates.fetchUpdateAsync();
            if (fetched.isNew && applyImmediately) {
                await Updates.reloadAsync();
            }
        } catch (err: any) {
            // Always fail-open silently — never block tenant sign-in or rent payment if offline
            console.log('[ARMS OTA] Silent update check skipped:', err?.message || err);
        } finally {
            inFlightSync = null;
        }
    };

    const syncPromise = runSync();
    inFlightSync = syncPromise;

    if (applyImmediately && timeoutMs > 0) {
        await Promise.race([
            syncPromise,
            new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
        ]);
        return;
    }

    await syncPromise;
}
