import type { Outcome, RunReport, RunSummary } from "../lib/model.ts";

export interface PublicExecution {
    status: Outcome;
    exitCode: number | null;
    signal: string | null;
    durationMs: number;
}

export interface PublicBehavior {
    id: string;
    module: string;
    node: PublicExecution;
    bento: PublicExecution;
}

export interface PublicInventory {
    module: string;
    name: string;
    node: string;
    bento: string | null;
    status: "present" | "missing" | "type-mismatch" | "error";
}

export type PublicCounts = Pick<
    RunSummary,
    | "recorded"
    | "passed"
    | "failed"
    | "skipped"
    | "unsupported"
    | "timeout"
    | "crashed"
    | "notRun"
    | "baselineFailed"
    | "available"
    | "missing"
    | "typeMismatch"
    | "inspectionErrors"
>;

export interface PublicRun {
    id: string;
    kind: RunReport["kind"];
    state: RunReport["state"];
    startedAt: string;
    finishedAt: string | null;
    suiteVersion: string;
    suiteRevision: string;
    globalsNormalized: boolean;
    platform: string;
    arch: string;
    timeoutMs: number;
    node: { version: string; sha256: string };
    bento: { version: string; sha256: string };
    comparisonKey: string;
    selection: { total: number; selected: number };
    counts: PublicCounts;
    behavior: PublicBehavior[];
    inventory: PublicInventory[];
}

export interface PublicSnapshot {
    schemaVersion: 1;
    publishedAt: string;
    runs: PublicRun[];
}
