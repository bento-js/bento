// Synthetic public data for viewer tests; never imported by the browser entry.
import type { Outcome } from "../../lib/model.ts";
import type {
    PublicBehavior,
    PublicCounts,
    PublicExecution,
    PublicInventory,
    PublicRun,
    PublicSnapshot,
} from "../model.ts";

export const REVISION = "bc2e01dcf6acd5cf7d169b5f26cf89abaaeb41f1";
export const KEY = "a".repeat(64);

export function execution(status: Outcome = "passed"): PublicExecution {
    return { status, exitCode: status === "passed" ? 0 : 1, signal: null, durationMs: 12 };
}

export function behavior(
    id: string,
    bento: Outcome,
    node: Outcome = "passed",
    module = "buffer",
): PublicBehavior {
    return { id, module, node: execution(node), bento: execution(bento) };
}

export function entry(
    name: string,
    status: PublicInventory["status"] = "present",
    module = "node:buffer",
): PublicInventory {
    let bento = status === "missing" ? null : status === "type-mismatch" ? "object" : "function";
    return { module, name, node: "function", bento, status };
}

export function run(overrides: Partial<Omit<PublicRun, "counts">> = {}): PublicRun {
    let base: Omit<PublicRun, "counts"> = {
        id: "run-1",
        kind: "behavior",
        state: "complete",
        startedAt: "2026-11-27T12:00:00.000Z",
        finishedAt: "2026-11-27T12:01:00.000Z",
        suiteVersion: "26.12.1",
        suiteRevision: REVISION,
        globalsNormalized: true,
        platform: "darwin",
        arch: "arm64",
        timeoutMs: 10000,
        node: { version: "26.12.1", sha256: "1".repeat(64) },
        bento: { version: "0.1.0", sha256: "2".repeat(64) },
        comparisonKey: KEY,
        selection: { total: 5179, selected: 1 },
        behavior: [behavior("parallel/test-buffer.js", "passed")],
        inventory: [],
    };
    let merged = { ...base, ...overrides };
    if (overrides.selection === undefined) {
        let recorded =
            merged.kind === "behavior" ? merged.behavior.length : merged.inventory.length;
        merged.selection = { total: Math.max(5179, recorded), selected: recorded };
    }
    return { ...merged, counts: countResults(merged) };
}

export function snapshot(runs: PublicRun[]): PublicSnapshot {
    return { schemaVersion: 1, publishedAt: "2026-12-04T00:00:00.000Z", runs };
}

function countResults(run: Omit<PublicRun, "counts">): PublicCounts {
    let recorded = run.kind === "behavior" ? run.behavior.length : run.inventory.length;
    let counts: PublicCounts = {
        recorded,
        passed: 0,
        failed: 0,
        skipped: 0,
        unsupported: 0,
        timeout: 0,
        crashed: 0,
        notRun: run.selection.selected - recorded,
        baselineFailed: 0,
        available: 0,
        missing: 0,
        typeMismatch: 0,
        inspectionErrors: 0,
    };
    for (let result of run.behavior) {
        if (result.node.status !== "passed") counts.baselineFailed++;
        else if (result.bento.status === "not-run") counts.notRun++;
        else counts[result.bento.status]++;
    }
    for (let result of run.inventory) {
        if (result.status === "present") counts.available++;
        else if (result.status === "missing") counts.missing++;
        else if (result.status === "type-mismatch") counts.typeMismatch++;
        else counts.inspectionErrors++;
    }
    return counts;
}
