import type { Handle } from "remix/component";

import { formatCount, formatTimestamp, shortHash } from "#app/ui/format.ts";
import { PageHeader, proseStyle, sectionStyle } from "#app/ui/layout.tsx";
import { StateBadge } from "#app/ui/status.tsx";
import { Count, dataTableStyle, TableRegion } from "#app/ui/table.tsx";

import type { PublicRun } from "../model.ts";

import { compareHref, runHref } from "./routes.ts";

export function HistoryPage(handle: Handle<{ runs: PublicRun[] }>) {
    return () => {
        let { runs } = handle.props;
        let behavior = runs.filter(run => run.kind === "behavior");
        let inventory = runs.filter(run => run.kind === "inventory");
        return (
            <>
                <PageHeader title="History">
                    <p mix={proseStyle}>
                        Every run in this snapshot, newest first. Interrupted and failed runs stay
                        incomplete; their counts cover only what was recorded.
                    </p>
                </PageHeader>
                {runs.length === 0 ? <p mix={proseStyle}>This snapshot contains no runs.</p> : null}
                {behavior.length === 0 ? null : (
                    <section aria-labelledby="behavior-history-heading" mix={sectionStyle}>
                        <h2 id="behavior-history-heading">Behavior runs</h2>
                        <BehaviorHistory runs={behavior} />
                    </section>
                )}
                {inventory.length === 0 ? null : (
                    <section aria-labelledby="inventory-history-heading" mix={sectionStyle}>
                        <h2 id="inventory-history-heading">Availability inventories</h2>
                        <InventoryHistory runs={inventory} />
                    </section>
                )}
            </>
        );
    };
}

function RunCells(handle: Handle<{ run: PublicRun }>) {
    return () => {
        let { run } = handle.props;
        return (
            <>
                <th class="mono" scope="row">
                    <a href={runHref(run.id)}>
                        <time dateTime={run.startedAt}>{formatTimestamp(run.startedAt)}</time>
                    </a>
                </th>
                <td>
                    <StateBadge state={run.state} />
                </td>
                <td class="mono">{run.bento.version}</td>
                <td class="mono">{run.node.version}</td>
                <td class="mono">
                    {run.platform} {run.arch}
                </td>
            </>
        );
    };
}

function BehaviorHistory(handle: Handle<{ runs: PublicRun[] }>) {
    return () => {
        let { runs } = handle.props;
        return (
            <TableRegion labelledBy="behavior-history-caption">
                <table mix={dataTableStyle}>
                    <caption id="behavior-history-caption">
                        Behavior runs. Counts are test files; a pass requires the Node control and
                        Bento to pass. Runs share a conditions fingerprint only when they were
                        recorded under the same private launch conditions.
                    </caption>
                    <thead>
                        <tr>
                            <th scope="col">Started</th>
                            <th scope="col">State</th>
                            <th scope="col">Bento</th>
                            <th scope="col">Node</th>
                            <th scope="col">Platform</th>
                            <th scope="col">Conditions</th>
                            <th class="num" scope="col">
                                Selected of corpus
                            </th>
                            <th class="num" scope="col">
                                Recorded
                            </th>
                            <th class="num" scope="col">
                                Passed
                            </th>
                            <th class="num" scope="col">
                                Failed
                            </th>
                            <th class="num" scope="col">
                                Timed out
                            </th>
                            <th class="num" scope="col">
                                Crashed
                            </th>
                            <th class="num" scope="col">
                                Unsupported
                            </th>
                            <th class="num" scope="col">
                                Skipped
                            </th>
                            <th class="num" scope="col">
                                Not run
                            </th>
                            <th class="num" scope="col">
                                Control not passed
                            </th>
                            <th scope="col">Compare</th>
                        </tr>
                    </thead>
                    <tbody>
                        {runs.map((run, index) => {
                            let previous = runs[index + 1];
                            let { counts, selection } = run;
                            return (
                                <tr key={run.id}>
                                    <RunCells run={run} />
                                    <td class="mono" title={run.comparisonKey}>
                                        {shortHash(run.comparisonKey)}
                                    </td>
                                    <td class="num">
                                        {formatCount(selection.selected)} of{" "}
                                        {formatCount(selection.total)}
                                    </td>
                                    <Count value={counts.recorded} />
                                    <Count value={counts.passed} />
                                    <Count tone="fail" value={counts.failed} />
                                    <Count tone="warn" value={counts.timeout} />
                                    <Count tone="fail" value={counts.crashed} />
                                    <Count value={counts.unsupported} />
                                    <Count value={counts.skipped} />
                                    <Count value={counts.notRun} />
                                    <Count value={counts.baselineFailed} />
                                    <td>
                                        {previous === undefined ? null : (
                                            <a href={compareHref(run.id, previous.id)}>
                                                With previous
                                            </a>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </TableRegion>
        );
    };
}

function InventoryHistory(handle: Handle<{ runs: PublicRun[] }>) {
    return () => {
        let { runs } = handle.props;
        return (
            <TableRegion labelledBy="inventory-history-caption">
                <table mix={dataTableStyle}>
                    <caption id="inventory-history-caption">
                        Availability inventories. Presence only; no API was called.
                    </caption>
                    <thead>
                        <tr>
                            <th scope="col">Started</th>
                            <th scope="col">State</th>
                            <th scope="col">Bento</th>
                            <th scope="col">Node</th>
                            <th scope="col">Platform</th>
                            <th class="num" scope="col">
                                Entries
                            </th>
                            <th class="num" scope="col">
                                Present
                            </th>
                            <th class="num" scope="col">
                                Missing
                            </th>
                            <th class="num" scope="col">
                                Type mismatch
                            </th>
                            <th class="num" scope="col">
                                Inspection error
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {runs.map(run => (
                            <tr key={run.id}>
                                <RunCells run={run} />
                                <Count value={run.counts.recorded} />
                                <Count value={run.counts.available} />
                                <Count tone="fail" value={run.counts.missing} />
                                <Count tone="warn" value={run.counts.typeMismatch} />
                                <Count value={run.counts.inspectionErrors} />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableRegion>
        );
    };
}
