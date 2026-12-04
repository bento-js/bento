import type { Handle } from "remix/component";

import type { ComparedRuns } from "#app/actions/compare/result.tsx";

import { CompareResult } from "#app/actions/compare/result.tsx";
import { routes } from "#app/routes.ts";
import { CompareForm } from "#app/ui/compare-form.tsx";
import { Document } from "#app/ui/document.tsx";
import { EmptyState } from "#app/ui/empty-state.tsx";
import { formatTimestamp } from "#app/ui/format.ts";
import { PageHeader, proseStyle } from "#app/ui/layout.tsx";

import type { RunSummary } from "../../../lib/model.ts";

export interface ComparePageProps {
    runs: RunSummary[];
    current: string;
    previous: string;
    result: ComparedRuns | null;
}

export function ComparePage(handle: Handle<ComparePageProps>) {
    return () => {
        let { runs, current, previous, result } = handle.props;
        return (
            <Document section="compare" title="Compare runs">
                <PageHeader title="Compare behavior runs">
                    <p mix={proseStyle}>
                        A regression is a test file whose Node control passed in both runs and that
                        passed under Bento in the baseline run but not in the current one. Only
                        complete runs recorded with the same corpus, selection, platform, deadline,
                        Node control, and Bento arguments are compared; the Bento build may differ.
                    </p>
                </PageHeader>
                {runs.length < 2 && result === null ? (
                    <EmptyState kind="behavior" title="Comparisons need two behavior runs" />
                ) : (
                    <CompareForm
                        action={routes.compare.href()}
                        current={current}
                        options={runs.map(run => ({ value: run.id, label: runLabel(run) }))}
                        previous={previous}
                    />
                )}
                {result === null ? null : <CompareResult {...result} />}
            </Document>
        );
    };
}

function runLabel(run: RunSummary): string {
    let filter = run.filter === "" ? "no filter" : `filter ${run.filter}`;
    return `${formatTimestamp(run.startedAt)} · Bento ${run.bentoVersion} · ${filter} · ${run.state}`;
}
