import type { Handle } from "remix/component";

import { compareTests } from "#app/ui/behavior/results.ts";
import { CompareForm } from "#app/ui/compare-form.tsx";
import { formatCount, formatTimestamp, shortHash, withSearch } from "#app/ui/format.ts";
import { metaLineStyle, Notice, PageHeader, proseStyle, sectionStyle } from "#app/ui/layout.tsx";
import { paginate } from "#app/ui/query.ts";
import { OutcomeBadge, StateBadge } from "#app/ui/status.tsx";
import { dataTableStyle, TableRegion } from "#app/ui/table.tsx";

import type { PublicBehavior, PublicRun } from "../model.ts";

import { compareRuns } from "./comparison.ts";
import { HREFS, runHref, testHref } from "./routes.ts";

export interface ComparePageProps {
    runs: PublicRun[];
    current: string | null;
    previous: string | null;
    url: URL;
}

export function ComparePage(handle: Handle<ComparePageProps>) {
    return () => {
        let { runs, current, previous, url } = handle.props;
        let behavior = runs.filter(run => run.kind === "behavior");
        return (
            <>
                <PageHeader title="Compare behavior runs">
                    <p mix={proseStyle}>
                        A regression is a test file whose Node control passed in both runs and that
                        passed under Bento in the baseline run but not in the current one. Only
                        complete runs recorded under the same conditions are compared: corpus,
                        selection, platform, deadline, Node control, and Bento arguments. This
                        snapshot publishes those conditions as a fingerprint; the Bento build may
                        differ.
                    </p>
                </PageHeader>
                {behavior.length < 2 && (current === null || previous === null) ? (
                    <Notice title="Comparisons need two published behavior runs">
                        <p>
                            This snapshot contains{" "}
                            {behavior.length === 0 ? "no behavior runs" : "one behavior run"}.
                        </p>
                    </Notice>
                ) : (
                    <CompareForm
                        action={HREFS.compare}
                        current={current ?? behavior[0]?.id ?? ""}
                        // Uncontrolled selects: remount so they show the current hash's runs.
                        key={url.search}
                        options={behavior.map(run => ({ value: run.id, label: runLabel(run) }))}
                        previous={previous ?? behavior[1]?.id ?? ""}
                    />
                )}
                {current === null || previous === null ? null : (
                    <CompareResult current={current} previous={previous} runs={runs} url={url} />
                )}
            </>
        );
    };
}

function runLabel(run: PublicRun): string {
    let { selected, total } = run.selection;
    return `${formatTimestamp(run.startedAt)} · Bento ${run.bento.version} · ${formatCount(selected)} of ${formatCount(total)} files · ${run.state}`;
}

function CompareResult(
    handle: Handle<{ runs: PublicRun[]; current: string; previous: string; url: URL }>,
) {
    return () => {
        let { runs, current, previous, url } = handle.props;
        let currentRun = runs.find(run => run.id === current);
        let previousRun = runs.find(run => run.id === previous);
        if (currentRun === undefined || previousRun === undefined) {
            return (
                <Notice title="Run not found" tone="fail">
                    <p>{`No run with ID “${currentRun === undefined ? current : previous}” is in this snapshot.`}</p>
                </Notice>
            );
        }
        let comparison = compareRuns(currentRun, previousRun);
        if (!comparison.comparable) {
            return (
                <>
                    <RunPair current={currentRun} previous={previousRun} />
                    <Notice title="These runs are not comparable" tone="warn">
                        <p>
                            {comparison.reason} Differences between runs recorded under different
                            conditions are not reported as regressions or improvements.
                        </p>
                    </Notice>
                </>
            );
        }
        let before = new Map(previousRun.behavior.map(test => [test.id, test]));
        return (
            <>
                <RunPair current={currentRun} previous={previousRun} />
                <Changes
                    before={before}
                    current={currentRun}
                    id="regressions"
                    tests={comparison.regressions}
                    title="Regressions"
                    url={url}
                />
                <Changes
                    before={before}
                    current={currentRun}
                    id="improvements"
                    tests={comparison.improvements}
                    title="Improvements"
                    url={url}
                />
            </>
        );
    };
}

function RunPair(handle: Handle<{ current: PublicRun; previous: PublicRun }>) {
    return () => {
        let { current, previous } = handle.props;
        let rows: [string, PublicRun][] = [
            ["Baseline", previous],
            ["Current", current],
        ];
        return (
            <TableRegion labelledBy="pair-caption">
                <table mix={dataTableStyle}>
                    <caption id="pair-caption">Compared runs</caption>
                    <thead>
                        <tr>
                            <th scope="col">Role</th>
                            <th scope="col">Started</th>
                            <th scope="col">State</th>
                            <th scope="col">Bento</th>
                            <th scope="col">Bento SHA-256</th>
                            <th class="num" scope="col">
                                Selected of corpus
                            </th>
                            <th scope="col">Corpus revision</th>
                            <th scope="col">Conditions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(([role, run]) => (
                            <tr key={role}>
                                <th scope="row">{role}</th>
                                <td class="mono">
                                    <a href={runHref(run.id)}>{formatTimestamp(run.startedAt)}</a>
                                </td>
                                <td>
                                    <StateBadge state={run.state} />
                                </td>
                                <td class="mono">{run.bento.version}</td>
                                <td class="mono" title={run.bento.sha256}>
                                    {shortHash(run.bento.sha256)}
                                </td>
                                <td class="num">
                                    {formatCount(run.selection.selected)} of{" "}
                                    {formatCount(run.selection.total)}
                                </td>
                                <td class="mono">{shortHash(run.suiteRevision)}</td>
                                <td class="mono" title={run.comparisonKey}>
                                    {shortHash(run.comparisonKey)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableRegion>
        );
    };
}

interface ChangesProps {
    id: "regressions" | "improvements";
    title: string;
    tests: PublicBehavior[];
    before: Map<string, PublicBehavior>;
    current: PublicRun;
    url: URL;
}

function Changes(handle: Handle<ChangesProps>) {
    return () => {
        let { id, title, tests, before, current, url } = handle.props;
        // Each list pages separately, by its own query parameter, one page of rows at a time.
        let requested = Number(url.searchParams.get(id) ?? "1");
        let page = paginate(
            [...tests].sort(compareTests),
            Number.isSafeInteger(requested) && requested > 0 ? requested : 1,
        );
        let pageHref = (number: number) =>
            withSearch(HREFS.compare, {
                ...Object.fromEntries(url.searchParams),
                [id]: number === 1 ? undefined : number,
            });
        return (
            <section aria-labelledby={`${id}-heading`} mix={sectionStyle}>
                <h2 id={`${id}-heading`}>{`${title} (${formatCount(tests.length)})`}</h2>
                {tests.length === 0 ? (
                    <p mix={proseStyle}>None.</p>
                ) : (
                    <>
                        {page.pages === 1 ? null : (
                            <nav aria-label={`${title} pages`} mix={metaLineStyle}>
                                <span>{`Showing ${formatCount(page.start + 1)}–${formatCount(page.start + page.items.length)} of ${formatCount(page.total)}`}</span>
                                {page.page > 1 ? (
                                    <a href={pageHref(page.page - 1)} rel="prev">
                                        Previous
                                    </a>
                                ) : null}
                                <span aria-current="page">{`Page ${page.page} of ${page.pages}`}</span>
                                {page.page < page.pages ? (
                                    <a href={pageHref(page.page + 1)} rel="next">
                                        Next
                                    </a>
                                ) : null}
                            </nav>
                        )}
                        <TableRegion labelledBy={`${id}-heading`}>
                            <table aria-labelledby={`${id}-heading`} mix={dataTableStyle}>
                                <thead>
                                    <tr>
                                        <th scope="col">Test file</th>
                                        <th scope="col">Module</th>
                                        <th scope="col">Baseline Bento</th>
                                        <th scope="col">Current Bento</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {page.items.map(test => {
                                        let previous = before.get(test.id)!;
                                        return (
                                            <tr key={test.id}>
                                                <th class="mono wrap" scope="row">
                                                    <a href={testHref(current.id, test.id)}>
                                                        {test.id}
                                                    </a>
                                                </th>
                                                <td class="mono">{test.module}</td>
                                                <td>
                                                    <OutcomeBadge outcome={previous.bento.status} />
                                                </td>
                                                <td>
                                                    <OutcomeBadge outcome={test.bento.status} />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </TableRegion>
                    </>
                )}
            </section>
        );
    };
}
