import type { Handle } from "remix/component";

import { OutcomeSummary } from "#app/ui/behavior/outcome-summary.tsx";
import {
    CASE_FILTER_OPTIONS,
    CASE_FILTERS,
    caseStatus,
    compareTests,
    matchesCase,
    summarizeModules,
} from "#app/ui/behavior/results.ts";
import { ModuleTable } from "#app/ui/behavior/tables.tsx";
import { FilterForm, Pagination } from "#app/ui/filters.tsx";
import { formatCount, formatDuration, formatExit, formatTimestamp } from "#app/ui/format.ts";
import { PageHeader, proseStyle, sectionStyle, stackStyle } from "#app/ui/layout.tsx";
import { paginate, readQuery } from "#app/ui/query.ts";
import { ControlBadge, OutcomeBadge } from "#app/ui/status.tsx";
import { dataTableStyle, TableRegion } from "#app/ui/table.tsx";

import type { PublicBehavior, PublicRun, PublicSnapshot } from "../model.ts";
import type { PreviousComparison } from "./comparison.ts";

import { comparePrevious } from "./comparison.ts";
import { compareHref, HREFS, runHref, testHref } from "./routes.ts";
import {
    RunConditions,
    RunMeta,
    StateNotice,
    StatusGuide,
    upstreamSource,
} from "./run-details.tsx";

export interface BehaviorPageProps {
    snapshot: PublicSnapshot;
    run: PublicRun;
    latest: boolean;
    url: URL;
}

export function BehaviorPage(handle: Handle<BehaviorPageProps>) {
    return () => {
        let { snapshot, run, latest, url } = handle.props;
        let action = latest ? HREFS.behavior : runHref(run.id);
        let query = readQuery(url, CASE_FILTERS);
        let matching = run.behavior.filter(test => matchesCase(test, query)).sort(compareTests);
        let page = paginate(matching, query.page);
        let { selection } = run;
        return (
            <>
                <PageHeader title={latest ? "Latest behavior run" : "Behavior run"}>
                    <RunMeta run={run} />
                </PageHeader>
                <StateNotice noun="files" run={run} />
                <section aria-labelledby="summary-heading" mix={sectionStyle}>
                    <h2 id="summary-heading">Summary</h2>
                    <p mix={proseStyle}>
                        Upstream Node {run.suiteVersion} test files.{" "}
                        <strong>{formatCount(selection.selected)}</strong> of{" "}
                        {formatCount(selection.total)} corpus files selected
                        {selection.selected < selection.total
                            ? "; this is not a measurement of the whole corpus."
                            : "."}{" "}
                        A pass requires both the Node control and Bento to pass. Files whose Node
                        control did not pass are reported separately and never counted for Bento.
                    </p>
                    <OutcomeSummary
                        action={action}
                        summary={{ ...run.counts, selected: selection.selected }}
                    />
                    <StatusGuide />
                    <ComparisonLine comparison={comparePrevious(snapshot.runs, run)} run={run} />
                    <RunConditions run={run} />
                </section>
                {run.behavior.length === 0 ? (
                    <p mix={proseStyle}>This run has no recorded test results.</p>
                ) : (
                    <div mix={stackStyle}>
                        <section aria-labelledby="modules-heading" mix={sectionStyle}>
                            <h2 id="modules-heading">Modules</h2>
                            <ModuleTable
                                action={action}
                                query={query}
                                rows={summarizeModules(run.behavior)}
                            />
                        </section>
                        <section aria-labelledby="files-heading" mix={sectionStyle}>
                            <h2 id="files-heading">Test files</h2>
                            <FilterForm
                                action={action}
                                // Uncontrolled fields: remount so they show the current hash's filters.
                                key={url.search}
                                label="Filter test files"
                                modules={[...new Set(run.behavior.map(test => test.module))].sort()}
                                query={query}
                                searchLabel="Test path contains"
                                statuses={CASE_FILTER_OPTIONS}
                            />
                            <Pagination
                                action={action}
                                noun="test files"
                                page={page}
                                query={query}
                            />
                            {page.items.length === 0 ? null : (
                                <ResultsTable run={run} tests={page.items} />
                            )}
                        </section>
                    </div>
                )}
            </>
        );
    };
}

function ComparisonLine(handle: Handle<{ run: PublicRun; comparison: PreviousComparison }>) {
    return () => {
        let { run, comparison } = handle.props;
        if (comparison.kind === "incomplete") {
            return <p mix={proseStyle}>Not compared: only complete runs are compared.</p>;
        }
        if (comparison.kind === "none") {
            return (
                <p mix={proseStyle}>
                    Not compared: no earlier complete run in this snapshot was recorded under the
                    same conditions.
                </p>
            );
        }
        let { previous } = comparison;
        let previousLink = <a href={runHref(previous.id)}>{formatTimestamp(previous.startedAt)}</a>;
        if (comparison.kind === "incomparable") {
            return (
                <p mix={proseStyle}>
                    Not compared with the previous run from {previousLink}: {comparison.reason}
                </p>
            );
        }
        let { regressions, improvements } = comparison;
        return (
            <p mix={proseStyle}>
                Compared with the run from {previousLink} (Bento {previous.bento.version}):{" "}
                <a href={compareHref(run.id, previous.id)}>
                    {formatCount(regressions)} {regressions === 1 ? "regression" : "regressions"},{" "}
                    {formatCount(improvements)}{" "}
                    {improvements === 1 ? "improvement" : "improvements"}
                </a>
                .
            </p>
        );
    };
}

function ResultsTable(handle: Handle<{ run: PublicRun; tests: PublicBehavior[] }>) {
    return () => {
        let { run, tests } = handle.props;
        return (
            <TableRegion labelledBy="results-caption">
                <table mix={dataTableStyle}>
                    <caption id="results-caption">
                        Recorded test files by module and path. Select a path for both runtimes'
                        results. Failure reasons, logs, and exact invocations are not published.
                    </caption>
                    <thead>
                        <tr>
                            <th scope="col">Test file</th>
                            <th scope="col">Module</th>
                            <th scope="col">Node control</th>
                            <th scope="col">Bento</th>
                            <th scope="col">Bento exit</th>
                            <th class="num" scope="col">
                                Bento time
                            </th>
                            <th scope="col">Upstream</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tests.map(test => {
                            let counted = caseStatus(test) !== "control";
                            return (
                                <tr key={test.id}>
                                    <th class="mono wrap" scope="row">
                                        <a href={testHref(run.id, test.id)}>{test.id}</a>
                                    </th>
                                    <td class="mono">{test.module}</td>
                                    <td>
                                        <ControlBadge outcome={test.node.status} />
                                    </td>
                                    <td>
                                        <OutcomeBadge
                                            counted={counted}
                                            outcome={test.bento.status}
                                        />
                                        {counted ? null : <span class="muted"> not counted</span>}
                                    </td>
                                    <td class="mono">{formatExit(test.bento)}</td>
                                    <td class="num">{formatDuration(test.bento.durationMs)}</td>
                                    <td>
                                        <a
                                            aria-label={`Upstream source of ${test.id}`}
                                            href={upstreamSource(run, test.id)}
                                        >
                                            Source
                                        </a>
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
