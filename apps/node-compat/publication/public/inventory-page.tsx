import type { Handle } from "remix/component";

import { FilterForm, Pagination } from "#app/ui/filters.tsx";
import {
    ENTRY_FILTER_OPTIONS,
    ENTRY_FILTERS,
    matchesEntry,
    summarizeInventoryModules,
} from "#app/ui/inventory/results.ts";
import { AvailabilitySummary, InventoryModuleTable } from "#app/ui/inventory/tables.tsx";
import {
    definitionGridStyle,
    PageHeader,
    proseStyle,
    sectionStyle,
    stackStyle,
} from "#app/ui/layout.tsx";
import { paginate, readQuery } from "#app/ui/query.ts";
import { InventoryBadge } from "#app/ui/status.tsx";
import { dataTableStyle, TableRegion } from "#app/ui/table.tsx";

import type { PublicInventory, PublicRun } from "../model.ts";

import { HREFS, runHref } from "./routes.ts";
import { RunConditions, RunMeta, StateNotice } from "./run-details.tsx";

export interface InventoryPageProps {
    run: PublicRun;
    latest: boolean;
    url: URL;
}

export function InventoryPage(handle: Handle<InventoryPageProps>) {
    return () => {
        let { run, latest, url } = handle.props;
        let action = latest ? HREFS.inventory : runHref(run.id);
        let query = readQuery(url, ENTRY_FILTERS);
        let matching = run.inventory
            .filter(entry => matchesEntry(entry, query))
            .sort((a, b) => a.module.localeCompare(b.module) || a.name.localeCompare(b.name));
        let page = paginate(matching, query.page);
        return (
            <>
                <PageHeader
                    title={latest ? "Latest availability inventory" : "Availability inventory"}
                >
                    <RunMeta run={run} />
                </PageHeader>
                <StateNotice noun="entries" run={run} />
                <section aria-labelledby="availability-heading" mix={sectionStyle}>
                    <h2 id="availability-heading">Summary</h2>
                    <p mix={proseStyle}>
                        Presence only: globals and public built-in module exports from the pinned
                        Node baseline, compared by name and <code>typeof</code>. Nothing here was
                        called, so a present export is not evidence that it behaves like Node.
                    </p>
                    <dl mix={definitionGridStyle}>
                        <dt>Missing</dt>
                        <dd>Bento does not have the export, or does not have its module at all.</dd>
                        <dt>Type mismatch</dt>
                        <dd>
                            Both runtimes have the name, but <code>typeof</code> differs, such as a
                            function in Node and an object in Bento.
                        </dd>
                        <dt>Inspection error</dt>
                        <dd>
                            The module or export exists, but importing or reading it threw, so its
                            type is unknown. It is not counted as missing. The error message stays
                            in the local dashboard.
                        </dd>
                    </dl>
                    <AvailabilitySummary action={action} summary={run.counts} />
                    <RunConditions run={run} />
                </section>
                {run.inventory.length === 0 ? (
                    <p mix={proseStyle}>This run has no recorded inventory entries.</p>
                ) : (
                    <div mix={stackStyle}>
                        <section aria-labelledby="inventory-modules-heading" mix={sectionStyle}>
                            <h2 id="inventory-modules-heading">Modules</h2>
                            <InventoryModuleTable
                                action={action}
                                query={query}
                                rows={summarizeInventoryModules(run.inventory)}
                            />
                        </section>
                        <section aria-labelledby="entries-heading" mix={sectionStyle}>
                            <h2 id="entries-heading">Entries</h2>
                            <FilterForm
                                action={action}
                                // Uncontrolled fields: remount so they show the current hash's filters.
                                key={url.search}
                                label="Filter inventory entries"
                                modules={[
                                    ...new Set(run.inventory.map(entry => entry.module)),
                                ].sort()}
                                query={query}
                                searchLabel="Name contains"
                                statuses={ENTRY_FILTER_OPTIONS}
                            />
                            <Pagination action={action} noun="entries" page={page} query={query} />
                            {page.items.length === 0 ? null : <EntriesTable entries={page.items} />}
                        </section>
                    </div>
                )}
            </>
        );
    };
}

function EntriesTable(handle: Handle<{ entries: PublicInventory[] }>) {
    return () => {
        let { entries } = handle.props;
        return (
            <TableRegion labelledBy="entries-caption">
                <table mix={dataTableStyle}>
                    <caption id="entries-caption">
                        Baseline entries by module and name, with the <code>typeof</code> each
                        runtime reports. Inspection error messages are not published.
                    </caption>
                    <thead>
                        <tr>
                            <th scope="col">Module</th>
                            <th scope="col">Name</th>
                            <th scope="col">Node</th>
                            <th scope="col">Bento</th>
                            <th scope="col">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.map(entry => (
                            <tr key={`${entry.module}\u0000${entry.name}`}>
                                <td class="mono">{entry.module}</td>
                                <th class="mono wrap" scope="row">
                                    {entry.name}
                                </th>
                                <td class="mono">{entry.node}</td>
                                <td class="mono">
                                    {entry.bento === null ? (
                                        <span class="muted">none</span>
                                    ) : (
                                        entry.bento
                                    )}
                                </td>
                                <td>
                                    <InventoryBadge status={entry.status} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableRegion>
        );
    };
}
