import type { PublicSnapshot } from "../model.ts";

import { validateSnapshot } from "../validate.ts";

export type SnapshotResult =
    | { ok: true; snapshot: PublicSnapshot }
    | { ok: false; message: string };

/** Fetches and validates the published snapshot; failures resolve to a message the page shows. */
export async function loadSnapshot(
    url: string,
    fetcher: typeof fetch,
    signal?: AbortSignal,
): Promise<SnapshotResult> {
    let response: Response;
    try {
        // Revalidate so a new deployment's snapshot replaces a cached one.
        response = await fetcher(url, { cache: "no-cache", signal });
    } catch (error) {
        let reason = error instanceof Error ? error.message : String(error);
        return { ok: false, message: `The snapshot could not be requested: ${reason}` };
    }
    if (!response.ok) {
        return { ok: false, message: `The snapshot request returned HTTP ${response.status}.` };
    }
    let value: unknown;
    try {
        value = await response.json();
    } catch {
        return { ok: false, message: "The snapshot is not valid JSON." };
    }
    try {
        return { ok: true, snapshot: validateSnapshot(value) };
    } catch (error) {
        let reason = error instanceof Error ? error.message : String(error);
        return { ok: false, message: `The snapshot failed validation: ${reason}` };
    }
}
