import type { Handle } from "remix/component";

import { css } from "remix/component";

import {
    formatCount,
    formatDuration,
    formatElapsed,
    formatTimestamp,
    shortHash,
} from "#app/ui/format.ts";
import { definitionGridStyle, metaLineStyle, Notice } from "#app/ui/layout.tsx";
import { OUTCOME_LABELS, OUTCOMES, StateBadge } from "#app/ui/status.tsx";
import { theme } from "#app/ui/theme.tsx";

import type { Outcome } from "../../lib/model.ts";
import type { PublicRun } from "../model.ts";

import { runHref } from "./routes.ts";

const UPSTREAM = "https://github.com/nodejs/node";

/** The upstream test file at the exact corpus revision the run measured. */
export function upstreamSource(run: PublicRun, testId: string): string {
    return `${UPSTREAM}/blob/${run.suiteRevision}/test/${testId}`;
}

// The collector's classification rules (collector/classify.ts and collector/behavior.ts). The
// per-file reasons and logs stay private, so the public pages explain the categories instead.
export const OUTCOME_MEANINGS: Record<Outcome, string> = {
    passed: "Exited with code 0 without reporting an empty or fully skipped test plan.",
    failed: "Exited with a non-zero code.",
    timeout: "Did not exit within the per-process deadline; its process group was killed.",
    crashed: "Could not start, was terminated by a signal, or the runtime panicked.",
    unsupported:
        "Not launched under Bento because the file declares Node.js CLI flags, which bento run does not accept.",
    skipped: "Exited with code 0 but reported an empty test plan or skipped every test.",
    "not-run": "Selected, but collection stopped before a result was recorded.",
};

export const CONTROL_MEANING =
    "The pinned Node release did not pass the file, so it says nothing about Bento and is excluded from Bento counts.";

export function SnapshotLine(handle: Handle<{ publishedAt: string }>) {
    return () => {
        let { publishedAt } = handle.props;
        return (
            <p mix={metaLineStyle}>
                <span>
                    Snapshot prepared{" "}
                    <time dateTime={publishedAt}>{formatTimestamp(publishedAt)}</time>
                </span>
                <span>Historical results, not a live view of main.</span>
                <span>Logs, failure reasons, and exact commands stay in the local dashboard.</span>
            </p>
        );
    };
}

export function RunMeta(handle: Handle<{ run: PublicRun }>) {
    return () => {
        let { run } = handle.props;
        return (
            <p mix={metaLineStyle}>
                <StateBadge state={run.state} />
                <span>
                    Measured <time dateTime={run.startedAt}>{formatTimestamp(run.startedAt)}</time>
                    {run.finishedAt === null ? (
                        " (not finished)"
                    ) : (
                        <>
                            {" to "}
                            <time dateTime={run.finishedAt}>{formatTimestamp(run.finishedAt)}</time>
                        </>
                    )}
                </span>
                <span>
                    Bento <strong>{run.bento.version}</strong>
                </span>
                <span>
                    Node control <strong>{run.node.version}</strong>
                </span>
                <span>
                    {run.platform} {run.arch}
                </span>
            </p>
        );
    };
}

export function StateNotice(handle: Handle<{ run: PublicRun; noun: string }>) {
    return () => {
        let { run, noun } = handle.props;
        let { selected } = run.selection;
        let unrecorded = selected - run.counts.recorded;
        let missing =
            unrecorded > 0
                ? ` ${formatCount(unrecorded)} of ${formatCount(selected)} selected ${noun} have no result and count as not run.`
                : "";
        if (run.state === "running") {
            return (
                <Notice title="Collection was still running" tone="warn">
                    <p>
                        The snapshot was prepared before this run finished, so its counts are
                        partial and it is not used for comparisons.{missing}
                    </p>
                </Notice>
            );
        }
        if (run.state === "interrupted") {
            return (
                <Notice title="Collection was interrupted" tone="warn">
                    <p>This run is incomplete and is not used for comparisons.{missing}</p>
                </Notice>
            );
        }
        if (run.state === "failed") {
            return (
                <Notice title="Collection failed" tone="fail">
                    <p>
                        This run is incomplete and is not used for comparisons.{missing} The
                        collector's error message stays in the local dashboard.
                    </p>
                </Notice>
            );
        }
        return null;
    };
}

export function StatusGuide() {
    return () => (
        <details mix={detailsStyle}>
            <summary>What the statuses mean</summary>
            <dl mix={definitionGridStyle}>
                {OUTCOMES.flatMap(outcome => [
                    <dt key={`${outcome}-term`}>{OUTCOME_LABELS[outcome]}</dt>,
                    <dd key={`${outcome}-meaning`}>{OUTCOME_MEANINGS[outcome]}</dd>,
                ])}
                <dt>Node control did not pass</dt>
                <dd>{CONTROL_MEANING}</dd>
            </dl>
        </details>
    );
}

export function RunConditions(handle: Handle<{ run: PublicRun }>) {
    return () => {
        let { run } = handle.props;
        let elapsed = formatElapsed(run.startedAt, run.finishedAt);
        let behavior = run.kind === "behavior";
        let { selected, total } = run.selection;
        return (
            <details mix={detailsStyle}>
                <summary>Run conditions</summary>
                <dl mix={definitionGridStyle}>
                    <dt>Run</dt>
                    <dd>
                        <a href={runHref(run.id)}>
                            <code>{run.id}</code>
                        </a>
                    </dd>
                    <dt>Measured</dt>
                    <dd>
                        {formatTimestamp(run.startedAt)} to{" "}
                        {run.finishedAt === null ? "not finished" : formatTimestamp(run.finishedAt)}
                        {elapsed === null ? null : ` (${elapsed})`}
                    </dd>
                    <dt>Corpus</dt>
                    <dd>
                        nodejs/node {run.suiteVersion} at{" "}
                        <a href={`${UPSTREAM}/tree/${run.suiteRevision}`}>
                            <code title={run.suiteRevision}>{shortHash(run.suiteRevision)}</code>
                        </a>
                        {behavior
                            ? ", test files in test/parallel and test/sequential"
                            : ", globals and public built-in module exports"}
                    </dd>
                    {behavior ? <dt>Global-leak check</dt> : null}
                    {behavior ? (
                        <dd>
                            {run.globalsNormalized ? (
                                <>
                                    Disabled for both runtimes (
                                    <code>NODE_TEST_KNOWN_GLOBALS=0</code>)
                                </>
                            ) : (
                                "Enabled (harness default)"
                            )}
                        </dd>
                    ) : null}
                    <dt>Selection</dt>
                    <dd>
                        {formatCount(selected)} of {formatCount(total)}{" "}
                        {behavior ? "corpus files" : "baseline entries"} selected
                        {selected < total ? "; the selection filter is not published" : null}
                    </dd>
                    <dt>Platform</dt>
                    <dd>
                        {run.platform} {run.arch}
                    </dd>
                    <dt>Deadline</dt>
                    <dd>{formatDuration(run.timeoutMs)} per process</dd>
                    <dt>Node control</dt>
                    <dd>
                        {run.node.version} · SHA-256{" "}
                        <code title={run.node.sha256}>{shortHash(run.node.sha256)}</code>
                    </dd>
                    <dt>Bento</dt>
                    <dd>
                        {run.bento.version} · SHA-256{" "}
                        <code title={run.bento.sha256}>{shortHash(run.bento.sha256)}</code>
                    </dd>
                    <dt>Conditions</dt>
                    <dd>
                        Fingerprint{" "}
                        <code title={run.comparisonKey}>{shortHash(run.comparisonKey)}</code>; runs
                        are compared only when it matches
                    </dd>
                    <dt>Not published</dt>
                    <dd>
                        Executable paths, launch arguments, the selection filter, environment
                        values, logs, and failure reasons
                    </dd>
                </dl>
            </details>
        );
    };
}

// Matches the local dashboard's run conditions disclosure.
let detailsStyle = css({
    fontSize: theme.fontSize.sm,
    "& > summary": {
        width: "fit-content",
        color: theme.colors.text.secondary,
        fontWeight: theme.fontWeight.medium,
    },
    "& > dl": {
        marginTop: theme.space.lg,
        padding: `${theme.space.lg} ${theme.space.xl}`,
        backgroundColor: theme.surface.lvl1,
        border: `1px solid ${theme.colors.border.subtle}`,
        borderRadius: theme.radius.md,
    },
});
