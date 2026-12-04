import type { PublicRun, PublicSnapshot } from "./model.ts";

const OUTCOMES = ["passed", "failed", "skipped", "timeout", "unsupported", "crashed", "not-run"];
const INVENTORY_STATUSES = ["present", "missing", "type-mismatch", "error"];
const TYPES = [
    "undefined",
    "boolean",
    "number",
    "bigint",
    "string",
    "symbol",
    "function",
    "object",
    "error",
];
const COUNT_KEYS = [
    "recorded",
    "passed",
    "failed",
    "skipped",
    "unsupported",
    "timeout",
    "crashed",
    "notRun",
    "baselineFailed",
    "available",
    "missing",
    "typeMismatch",
    "inspectionErrors",
];
const RUN_KEYS = [
    "id",
    "kind",
    "state",
    "startedAt",
    "finishedAt",
    "suiteVersion",
    "suiteRevision",
    "globalsNormalized",
    "platform",
    "arch",
    "timeoutMs",
    "node",
    "bento",
    "comparisonKey",
    "selection",
    "counts",
    "behavior",
    "inventory",
];
const VERSION = /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/;
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}$/;
const MODULE = /^(?:globalThis|node:[a-zA-Z][a-zA-Z0-9_]*(?:\/[a-zA-Z0-9_-]+)*)$/;
const TEST_ID = /^(?:parallel|sequential)\/test-[a-zA-Z0-9_.-]+\.(?:js|mjs|cjs)$/;

function requireValue(condition: unknown, field: string): asserts condition {
    if (!condition) throw new TypeError(`Invalid public snapshot: ${field}`);
}

function object(value: unknown, keys: readonly string[], field: string): Record<string, unknown> {
    requireValue(typeof value === "object" && value !== null && !Array.isArray(value), field);
    requireValue(
        Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)),
        `${field} fields`,
    );
    return value as Record<string, unknown>;
}

function text(value: unknown, pattern: RegExp, field: string) {
    requireValue(typeof value === "string" && pattern.test(value), field);
}

function oneOf(value: unknown, choices: readonly string[], field: string) {
    requireValue(typeof value === "string" && choices.includes(value), field);
}

function integer(value: unknown, field: string) {
    requireValue(typeof value === "number" && Number.isSafeInteger(value) && value >= 0, field);
}

function timestamp(value: unknown, field: string) {
    requireValue(
        typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value),
        field,
    );
    requireValue(
        Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value,
        field,
    );
}

function execution(value: unknown) {
    let row = object(value, ["status", "exitCode", "signal", "durationMs"], "execution");
    oneOf(row.status, OUTCOMES, "execution.status");
    requireValue(
        row.exitCode === null ||
            (typeof row.exitCode === "number" && Number.isSafeInteger(row.exitCode)),
        "execution.exitCode",
    );
    if (row.signal !== null) text(row.signal, /^SIG[A-Z0-9]+$/, "execution.signal");
    requireValue(
        typeof row.durationMs === "number" &&
            Number.isFinite(row.durationMs) &&
            row.durationMs >= 0,
        "execution.durationMs",
    );
}

function behavior(value: unknown) {
    let row = object(value, ["id", "module", "node", "bento"], "behavior");
    text(row.id, TEST_ID, "behavior.id");
    text(row.module, /^[a-zA-Z][a-zA-Z0-9_:/-]{0,127}$/, "behavior.module");
    execution(row.node);
    execution(row.bento);
}

function inventory(value: unknown) {
    let row = object(value, ["module", "name", "node", "bento", "status"], "inventory");
    text(row.module, MODULE, "inventory.module");
    text(row.name, /^(?:[a-zA-Z_$][a-zA-Z0-9_$]*|\*)$/, "inventory.name");
    oneOf(row.node, TYPES, "inventory.node");
    if (row.bento !== null) oneOf(row.bento, TYPES, "inventory.bento");
    oneOf(row.status, INVENTORY_STATUSES, "inventory.status");
}

function runtime(value: unknown) {
    let row = object(value, ["version", "sha256"], "runtime");
    text(row.version, VERSION, "runtime.version");
    text(row.sha256, /^[a-f0-9]{64}$/, "runtime.sha256");
}

function validateRun(value: unknown): PublicRun {
    let row = object(value, RUN_KEYS, "run");
    text(row.id, IDENTIFIER, "run.id");
    requireValue(row.kind === "behavior" || row.kind === "inventory", "run.kind");
    oneOf(row.state, ["running", "complete", "interrupted", "failed"], "run.state");
    timestamp(row.startedAt, "run.startedAt");
    if (row.finishedAt !== null) timestamp(row.finishedAt, "run.finishedAt");
    text(row.suiteVersion, VERSION, "run.suiteVersion");
    text(row.suiteRevision, /^[a-f0-9]{40}$/, "run.suiteRevision");
    requireValue(typeof row.globalsNormalized === "boolean", "run.globalsNormalized");
    oneOf(
        row.platform,
        ["darwin", "linux", "win32", "freebsd", "openbsd", "aix", "sunos", "android"],
        "run.platform",
    );
    oneOf(
        row.arch,
        ["arm64", "x64", "ia32", "arm", "ppc64", "riscv64", "s390x", "loong64"],
        "run.arch",
    );
    integer(row.timeoutMs, "run.timeoutMs");
    requireValue(row.timeoutMs !== 0, "run.timeoutMs");
    runtime(row.node);
    runtime(row.bento);
    text(row.comparisonKey, /^[a-f0-9]{64}$/, "run.comparisonKey");
    let selection = object(row.selection, ["total", "selected"], "run.selection");
    integer(selection.total, "selection.total");
    integer(selection.selected, "selection.selected");
    requireValue(
        (selection.selected as number) <= (selection.total as number),
        "selection.selected exceeds total",
    );
    let counts = object(row.counts, COUNT_KEYS, "run.counts");
    for (let key of COUNT_KEYS) integer(counts[key], `counts.${key}`);
    requireValue(Array.isArray(row.behavior) && Array.isArray(row.inventory), "run result arrays");
    row.behavior.forEach(behavior);
    row.inventory.forEach(inventory);
    let run = value as PublicRun;
    validateCounts(run);
    return run;
}

function validateCounts(run: PublicRun) {
    let recorded = run.kind === "behavior" ? run.behavior.length : run.inventory.length;
    requireValue(
        run.counts.recorded === recorded && recorded <= run.selection.selected,
        "run coverage",
    );
    if (run.state === "complete") {
        requireValue(
            run.finishedAt !== null && recorded === run.selection.selected,
            "complete run coverage",
        );
    }
    requireValue(
        new Set(run.behavior.map(test => test.id)).size === run.behavior.length,
        "duplicate test IDs",
    );
    requireValue(
        new Set(run.inventory.map(entry => `${entry.module}\0${entry.name}`)).size ===
            run.inventory.length,
        "duplicate inventory entries",
    );
    requireValue(
        run.kind === "behavior" ? run.inventory.length === 0 : run.behavior.length === 0,
        "mixed evidence kinds",
    );
    let expected = Object.fromEntries(COUNT_KEYS.map(key => [key, 0]));
    expected.recorded = recorded;
    expected.notRun = run.selection.selected - recorded;
    for (let test of run.behavior) {
        if (test.node.status !== "passed") expected.baselineFailed++;
        else expected[test.bento.status === "not-run" ? "notRun" : test.bento.status]++;
    }
    for (let entry of run.inventory) {
        let key = {
            present: "available",
            missing: "missing",
            "type-mismatch": "typeMismatch",
            error: "inspectionErrors",
        }[entry.status];
        expected[key]++;
    }
    for (let key of COUNT_KEYS)
        requireValue(
            run.counts[key as keyof typeof run.counts] === expected[key],
            `counts.${key} disagrees with results`,
        );
}

export function validateSnapshot(value: unknown): PublicSnapshot {
    let snapshot = object(value, ["schemaVersion", "publishedAt", "runs"], "snapshot");
    requireValue(snapshot.schemaVersion === 1, "schemaVersion");
    timestamp(snapshot.publishedAt, "publishedAt");
    requireValue(Array.isArray(snapshot.runs), "runs");
    let ids = new Set<string>();
    for (let value of snapshot.runs) {
        let run = validateRun(value);
        requireValue(!ids.has(run.id), "duplicate run IDs");
        ids.add(run.id);
    }
    return value as PublicSnapshot;
}
