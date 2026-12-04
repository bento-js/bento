import type { PublicBehavior, PublicRun } from "../model.ts";

export interface PublicComparison {
    comparable: boolean;
    reason: string | null;
    regressions: PublicBehavior[];
    improvements: PublicBehavior[];
}

export type PreviousComparison =
    | { kind: "incomplete" }
    | { kind: "none" }
    | { kind: "incomparable"; previous: PublicRun; reason: string }
    | { kind: "compared"; previous: PublicRun; regressions: number; improvements: number };

// Mirrors lib/comparison.ts. The private launch conditions are published only as the opaque
// `comparisonKey`, so equal keys stand in for the local dashboard's field-by-field checks.
export function compareRuns(current: PublicRun, previous: PublicRun): PublicComparison {
    let reason = incomparableReason(current, previous);
    let comparison: PublicComparison = {
        comparable: reason === null,
        reason,
        regressions: [],
        improvements: [],
    };
    if (reason !== null) return comparison;
    let previousTests = new Map(previous.behavior.map(test => [test.id, test]));
    for (let test of current.behavior) {
        let before = previousTests.get(test.id)!;
        if (test.node.status !== "passed" || before.node.status !== "passed") continue;
        if (before.bento.status === "passed" && test.bento.status !== "passed") {
            comparison.regressions.push(test);
        } else if (before.bento.status !== "passed" && test.bento.status === "passed") {
            comparison.improvements.push(test);
        }
    }
    return comparison;
}

/** The newest earlier complete run recorded under the same conditions, compared with `run`. */
export function comparePrevious(runs: readonly PublicRun[], run: PublicRun): PreviousComparison {
    if (run.state !== "complete") return { kind: "incomplete" };
    let candidates = runs
        .filter(
            candidate =>
                candidate.id !== run.id &&
                candidate.kind === "behavior" &&
                candidate.state === "complete" &&
                candidate.startedAt < run.startedAt &&
                candidate.comparisonKey === run.comparisonKey,
        )
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    let newestIncomparable: PreviousComparison | null = null;
    for (let previous of candidates) {
        let comparison = compareRuns(run, previous);
        if (comparison.comparable) {
            return {
                kind: "compared",
                previous,
                regressions: comparison.regressions.length,
                improvements: comparison.improvements.length,
            };
        }
        newestIncomparable ??= { kind: "incomparable", previous, reason: comparison.reason! };
    }
    return newestIncomparable ?? { kind: "none" };
}

function incomparableReason(current: PublicRun, previous: PublicRun): string | null {
    if (current.kind !== "behavior" || previous.kind !== "behavior") {
        return "Only behavioral runs can be compared.";
    }
    if (current.state !== "complete" || previous.state !== "complete") {
        return "Both runs must be complete.";
    }
    if (current.comparisonKey !== previous.comparisonKey)
        return conditionsReason(current, previous);
    let ids = new Set(previous.behavior.map(test => test.id));
    let currentIds = new Set(current.behavior.map(test => test.id));
    if (
        current.behavior.length !== current.selection.selected ||
        previous.behavior.length !== previous.selection.selected ||
        ids.size !== previous.behavior.length ||
        currentIds.size !== current.behavior.length
    ) {
        return "A run has missing or duplicate test results.";
    }
    if (currentIds.size !== ids.size || current.behavior.some(test => !ids.has(test.id))) {
        return "The recorded test files changed.";
    }
    return null;
}

function conditionsReason(current: PublicRun, previous: PublicRun): string {
    if (
        current.suiteRevision !== previous.suiteRevision ||
        current.globalsNormalized !== previous.globalsNormalized
    ) {
        return "The upstream corpus changed.";
    }
    if (current.platform !== previous.platform || current.arch !== previous.arch) {
        return "The operating system or architecture changed.";
    }
    if (current.timeoutMs !== previous.timeoutMs) return "The execution deadline changed.";
    if (
        current.selection.total !== previous.selection.total ||
        current.selection.selected !== previous.selection.selected
    ) {
        return "The test selection changed.";
    }
    if (
        current.node.version !== previous.node.version ||
        current.node.sha256 !== previous.node.sha256
    ) {
        return "The Node control changed.";
    }
    return "The test filter, Node control invocation, or Bento launch arguments changed; these conditions are not published.";
}
