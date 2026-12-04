import type { Handle, RemixNode } from "remix/component";

import type { ChromeLink, Section } from "#app/ui/chrome.tsx";

import { Chrome } from "#app/ui/chrome.tsx";
import { PageHeader, proseStyle } from "#app/ui/layout.tsx";

import type { PublicSnapshot } from "../model.ts";
import type { Route } from "./routes.ts";

import { BehaviorPage } from "./behavior-page.tsx";
import { ComparePage } from "./compare-page.tsx";
import { HistoryPage } from "./history-page.tsx";
import { InventoryPage } from "./inventory-page.tsx";
import { HREFS } from "./routes.ts";
import { SnapshotLine } from "./run-details.tsx";
import { TestPage } from "./test-page.tsx";

export const SITE_NAME = "Bento Node compatibility";

export const NAVIGATION: ChromeLink[] = [
    { section: "behavior", label: "Behavior", href: HREFS.behavior },
    { section: "inventory", label: "Availability", href: HREFS.inventory },
    { section: "history", label: "History", href: HREFS.history },
    { section: "compare", label: "Compare", href: HREFS.compare },
];

interface ResolvedPage {
    title: string;
    section: Section;
    content: RemixNode;
}

export function SnapshotView(handle: Handle<{ snapshot: PublicSnapshot; route: Route }>) {
    return () => {
        let { snapshot, route } = handle.props;
        let page = resolvePage(snapshot, route);
        handle.queueTask(() => {
            document.title = `${page.title} · ${SITE_NAME}`;
        });
        return (
            <Chrome homeHref={HREFS.behavior} navigation={NAVIGATION} section={page.section}>
                <SnapshotLine publishedAt={snapshot.publishedAt} />
                {page.content}
            </Chrome>
        );
    };
}

/** The page a route shows within a snapshot, with honest states for absent runs and tests. */
function resolvePage(snapshot: PublicSnapshot, route: Route): ResolvedPage {
    let { runs } = snapshot;
    switch (route.name) {
        case "behavior": {
            let run = runs.find(candidate => candidate.kind === "behavior");
            if (run === undefined) return absent("behavior");
            let content = <BehaviorPage latest run={run} snapshot={snapshot} url={route.url} />;
            return { title: "Latest behavior run", section: "behavior", content };
        }
        case "inventory": {
            let run = runs.find(candidate => candidate.kind === "inventory");
            if (run === undefined) return absent("inventory");
            let content = <InventoryPage latest run={run} url={route.url} />;
            return { title: "Latest availability inventory", section: "inventory", content };
        }
        case "history":
            return { title: "History", section: "history", content: <HistoryPage runs={runs} /> };
        case "compare": {
            let { current, previous, url } = route;
            let content = (
                <ComparePage current={current} previous={previous} runs={runs} url={url} />
            );
            return { title: "Compare runs", section: "compare", content };
        }
        case "run": {
            let run = runs.find(candidate => candidate.id === route.runId);
            if (run === undefined) {
                return notFound(
                    "Run not found",
                    `No run with ID “${route.runId}” is in this snapshot.`,
                );
            }
            if (run.kind === "inventory") {
                let content = <InventoryPage latest={false} run={run} url={route.url} />;
                return { title: "Availability inventory", section: "inventory", content };
            }
            let content = (
                <BehaviorPage latest={false} run={run} snapshot={snapshot} url={route.url} />
            );
            return { title: "Behavior run", section: "behavior", content };
        }
        case "test": {
            let run = runs.find(candidate => candidate.id === route.runId);
            if (run === undefined) {
                return notFound(
                    "Run not found",
                    `No run with ID “${route.runId}” is in this snapshot.`,
                );
            }
            let { testId } = route;
            let test = testId === null ? undefined : run.behavior.find(item => item.id === testId);
            if (test === undefined) {
                return notFound(
                    "Test file not found",
                    testId === null
                        ? "The link does not name a test file."
                        : `This run has no behavioral result for “${testId}”.`,
                );
            }
            let content = <TestPage run={run} runs={runs} test={test} />;
            return { title: test.id, section: "behavior", content };
        }
        case "not-found":
            return notFound("Page not found", `This snapshot has no page at “${route.path}”.`);
    }
}

function notFound(title: string, message: string): ResolvedPage {
    let content = (
        <PageHeader title={title}>
            <p mix={proseStyle}>
                {message} Runs listed in <a href={HREFS.history}>History</a> are the ones in this
                snapshot.
            </p>
        </PageHeader>
    );
    return { title, section: "history", content };
}

const ABSENT = {
    behavior: {
        title: "Behavior",
        description:
            "Behavior runs execute unmodified upstream Node test files under the pinned Node control and under Bento.",
        message: "No behavior run is published in this snapshot.",
    },
    inventory: {
        title: "Availability",
        description:
            "Availability inventories compare globals and public built-in module exports with the pinned Node baseline by name and typeof. They do not call APIs.",
        message: "No availability inventory is published in this snapshot.",
    },
};

function absent(section: keyof typeof ABSENT): ResolvedPage {
    let { title, description, message } = ABSENT[section];
    let content = (
        <>
            <PageHeader title={title}>
                <p mix={proseStyle}>{description}</p>
            </PageHeader>
            <p mix={proseStyle}>
                {message} Every published run is listed in <a href={HREFS.history}>History</a>.
            </p>
        </>
    );
    return { title, section, content };
}
