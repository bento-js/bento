import type { Handle, RemixNode } from "remix/component";

import { css } from "remix/component";

import { formatDuration, formatExit, formatTimestamp, shortHash } from "#app/ui/format.ts";
import {
    definitionGridStyle,
    metaLineStyle,
    Notice,
    proseStyle,
    sectionStyle,
} from "#app/ui/layout.tsx";
import { ControlBadge, OUTCOME_LABELS, OutcomeBadge, StateBadge } from "#app/ui/status.tsx";
import { dataTableStyle, TableRegion } from "#app/ui/table.tsx";
import { theme } from "#app/ui/theme.tsx";

import type { PublicBehavior, PublicExecution, PublicRun } from "../model.ts";

import { runHref, testHref } from "./routes.ts";
import { CONTROL_MEANING, OUTCOME_MEANINGS, upstreamSource } from "./run-details.tsx";

export interface TestPageProps {
    run: PublicRun;
    test: PublicBehavior;
    runs: PublicRun[];
}

export function TestPage(handle: Handle<TestPageProps>) {
    return () => {
        let { run, test, runs } = handle.props;
        let counted = test.node.status === "passed";
        let source = upstreamSource(run, test.id);
        return (
            <>
                <header mix={headerStyle}>
                    <p mix={metaLineStyle}>
                        <a href={runHref(run.id)}>
                            Behavior run from {formatTimestamp(run.startedAt)}
                        </a>
                        <span>Bento {run.bento.version}</span>
                        <span>Node control {run.node.version}</span>
                    </p>
                    <h1>{test.id}</h1>
                    <dl mix={definitionGridStyle}>
                        <dt>Module</dt>
                        <dd>
                            <code>{test.module}</code>
                        </dd>
                        <dt>Upstream source</dt>
                        <dd>
                            <a href={source}>
                                nodejs/node {run.suiteVersion} at{" "}
                                <code>{shortHash(run.suiteRevision)}</code>: test/{test.id}
                            </a>
                        </dd>
                    </dl>
                </header>
                {counted ? null : (
                    <Notice title="Not counted for Bento" tone="warn">
                        <p>
                            The Node control {OUTCOME_LABELS[test.node.status].toLowerCase()}.{" "}
                            {CONTROL_MEANING}
                        </p>
                    </Notice>
                )}
                <Notice title="Logs and exact invocations are not published">
                    <p>
                        This public snapshot keeps each runtime's status, exit, and duration.
                        Standard output, standard error, failure reasons, declared flags, and the
                        exact commands stay in the local dashboard that recorded the run.
                    </p>
                </Notice>
                <div mix={executionsStyle}>
                    <ExecutionSection
                        badge={<ControlBadge outcome={test.node.status} />}
                        execution={test.node}
                        id="node"
                        title="Node control"
                    />
                    <ExecutionSection
                        badge={<OutcomeBadge counted={counted} outcome={test.bento.status} />}
                        execution={test.bento}
                        id="bento"
                        title="Bento"
                    />
                </div>
                <OtherRuns run={run} runs={runs} test={test} />
            </>
        );
    };
}

interface ExecutionSectionProps {
    id: string;
    title: string;
    badge: RemixNode;
    execution: PublicExecution;
}

function ExecutionSection(handle: Handle<ExecutionSectionProps>) {
    return () => {
        let { id, title, badge, execution } = handle.props;
        return (
            <section aria-labelledby={`${id}-heading`} mix={sectionStyle}>
                <h2 id={`${id}-heading`}>{title}</h2>
                <dl mix={definitionGridStyle}>
                    <dt>Result</dt>
                    <dd>
                        {badge} {OUTCOME_MEANINGS[execution.status]}
                    </dd>
                    <dt>Exit</dt>
                    <dd>{formatExit(execution)}</dd>
                    <dt>Duration</dt>
                    <dd>{formatDuration(execution.durationMs)}</dd>
                </dl>
            </section>
        );
    };
}

function OtherRuns(handle: Handle<{ run: PublicRun; test: PublicBehavior; runs: PublicRun[] }>) {
    return () => {
        let { run, test, runs } = handle.props;
        let others = runs.flatMap(other => {
            let result =
                other.id === run.id ? undefined : other.behavior.find(item => item.id === test.id);
            return result === undefined ? [] : [{ run: other, result }];
        });
        return (
            <section aria-labelledby="other-runs-heading" mix={sectionStyle}>
                <h2 id="other-runs-heading">Other published runs</h2>
                {others.length === 0 ? (
                    <p mix={proseStyle}>No other run in this snapshot recorded this file.</p>
                ) : (
                    <TableRegion labelledBy="other-runs-caption">
                        <table mix={dataTableStyle}>
                            <caption id="other-runs-caption">
                                This file in other runs of the snapshot, newest first. Runs recorded
                                under different conditions are not directly comparable.
                            </caption>
                            <thead>
                                <tr>
                                    <th scope="col">Started</th>
                                    <th scope="col">State</th>
                                    <th scope="col">Bento</th>
                                    <th scope="col">Node control</th>
                                    <th scope="col">Bento result</th>
                                </tr>
                            </thead>
                            <tbody>
                                {others.map(({ run: other, result }) => (
                                    <tr key={other.id}>
                                        <th class="mono" scope="row">
                                            <a href={testHref(other.id, test.id)}>
                                                <time dateTime={other.startedAt}>
                                                    {formatTimestamp(other.startedAt)}
                                                </time>
                                            </a>
                                        </th>
                                        <td>
                                            <StateBadge state={other.state} />
                                        </td>
                                        <td class="mono">{other.bento.version}</td>
                                        <td>
                                            <ControlBadge outcome={result.node.status} />
                                        </td>
                                        <td>
                                            <OutcomeBadge
                                                counted={result.node.status === "passed"}
                                                outcome={result.bento.status}
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </TableRegion>
                )}
            </section>
        );
    };
}

let headerStyle = css({
    display: "flex",
    flexDirection: "column",
    gap: theme.space.lg,
    "& h1": {
        fontFamily: theme.fontFamily.mono,
        fontSize: theme.fontSize.lg,
        fontWeight: theme.fontWeight.semibold,
        overflowWrap: "anywhere",
    },
});

let executionsStyle = css({
    display: "grid",
    gap: theme.space.xxl,
    "@media (min-width: 72rem)": {
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
    },
});
