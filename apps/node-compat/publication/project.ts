import { createHash } from "node:crypto";

import type { Execution, RunReport } from "../lib/model.ts";
import type { PublicCounts, PublicExecution, PublicRun, PublicSnapshot } from "./model.ts";

import { summarizeRun } from "../lib/summary.ts";
import { validateSnapshot } from "./validate.ts";

function publicExecution(execution: Execution): PublicExecution {
    return {
        status: execution.status,
        exitCode: execution.exitCode,
        signal: execution.signal,
        durationMs: execution.durationMs,
    };
}

function publicCounts(report: RunReport): PublicCounts {
    let summary = summarizeRun(report);
    return {
        recorded: summary.recorded,
        passed: summary.passed,
        failed: summary.failed,
        skipped: summary.skipped,
        unsupported: summary.unsupported,
        timeout: summary.timeout,
        crashed: summary.crashed,
        notRun: summary.notRun,
        baselineFailed: summary.baselineFailed,
        available: summary.available,
        missing: summary.missing,
        typeMismatch: summary.typeMismatch,
        inspectionErrors: summary.inspectionErrors,
    };
}

function comparisonKey(report: RunReport): string {
    let conditions = [
        report.suite.revision,
        report.suite.scope,
        report.platform,
        report.arch,
        report.timeoutMs,
        report.selection.filter,
        report.runtimes.node,
        report.runtimes.bento.arguments,
    ];
    return createHash("sha256").update(JSON.stringify(conditions)).digest("hex");
}

function publicRun(report: RunReport): PublicRun {
    return {
        id: report.id,
        kind: report.kind,
        state: report.state,
        startedAt: report.startedAt,
        finishedAt: report.finishedAt,
        suiteVersion: report.suite.version,
        suiteRevision: report.suite.revision,
        globalsNormalized: report.suite.scope.includes("NODE_TEST_KNOWN_GLOBALS=0"),
        platform: report.platform,
        arch: report.arch,
        timeoutMs: report.timeoutMs,
        node: { version: report.runtimes.node.version, sha256: report.runtimes.node.sha256 },
        bento: { version: report.runtimes.bento.version, sha256: report.runtimes.bento.sha256 },
        comparisonKey: comparisonKey(report),
        selection: { total: report.selection.total, selected: report.selection.selected },
        counts: publicCounts(report),
        behavior: report.behavior.map(test => ({
            id: test.id,
            module: test.module,
            node: publicExecution(test.node),
            bento: publicExecution(test.bento),
        })),
        inventory: report.inventory.map(entry => ({
            module: entry.module,
            name: entry.name,
            node: entry.node,
            bento: entry.bento,
            status: entry.status,
        })),
    };
}

export function projectSnapshot(
    reports: readonly RunReport[],
    publishedAt = new Date().toISOString(),
): PublicSnapshot {
    let snapshot: PublicSnapshot = {
        schemaVersion: 1,
        publishedAt,
        runs: reports
            .map(publicRun)
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id)),
    };
    return validateSnapshot(snapshot);
}
