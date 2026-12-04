import { withSearch } from "#app/ui/format.ts";

// Routes live in the fragment, so every view, filter, and page survives a refresh on static hosting
// without server rewrites. The origin only lets URL parse the fragment's path and query.
const ORIGIN = "https://snapshot.invalid";

export type Route =
    | { name: "behavior"; url: URL }
    | { name: "inventory"; url: URL }
    | { name: "history" }
    | { name: "compare"; current: string | null; previous: string | null; url: URL }
    | { name: "run"; runId: string; url: URL }
    | { name: "test"; runId: string; testId: string | null }
    | { name: "not-found"; path: string };

export const HREFS = {
    behavior: "#/",
    inventory: "#/inventory",
    history: "#/runs",
    compare: "#/compare",
};

export function runHref(runId: string): string {
    return `#/runs/${encodeURIComponent(runId)}`;
}

export function testHref(runId: string, testId: string): string {
    return withSearch(`${runHref(runId)}/test`, { id: testId });
}

export function compareHref(current: string, previous: string): string {
    return withSearch(HREFS.compare, { current, previous });
}

/**
 * Reads the route from `location.hash`. Fragments that are not routes, such as the skip link's
 * `#main`, keep `current` so in-page anchors do not replace the view.
 */
export function readRoute(hash: string, current?: Route): Route {
    if (hash !== "" && hash !== "#" && !hash.startsWith("#/")) {
        return current ?? readRoute(HREFS.behavior);
    }
    let url = new URL(ORIGIN + (hash.slice(1) || "/"));
    let segments: string[];
    try {
        segments = url.pathname
            .split("/")
            .filter(segment => segment !== "")
            .map(decodeURIComponent);
    } catch {
        return { name: "not-found", path: url.pathname };
    }
    let [section, runId, view] = segments;
    if (section === undefined) return { name: "behavior", url };
    if (segments.length === 1 && section === "inventory") return { name: "inventory", url };
    if (segments.length === 1 && section === "compare") {
        let { searchParams } = url;
        return {
            name: "compare",
            current: searchParams.get("current"),
            previous: searchParams.get("previous"),
            url,
        };
    }
    if (section === "runs") {
        if (runId === undefined) return { name: "history" };
        if (view === undefined) return { name: "run", runId, url };
        if (view === "test" && segments.length === 3) {
            return { name: "test", runId, testId: url.searchParams.get("id") };
        }
    }
    return { name: "not-found", path: url.pathname };
}

/**
 * The hash URL a native GET form would produce for a fragment action, or null when the browser
 * should submit it normally. Empty fields are dropped, so a new filter starts on its first page.
 */
export function formHref(
    action: string,
    fields: Iterable<[string, FormDataEntryValue]>,
): string | null {
    if (!action.startsWith("#/")) return null;
    let params: Record<string, string> = {};
    for (let [name, value] of fields) if (typeof value === "string") params[name] = value;
    return withSearch(action, params);
}
