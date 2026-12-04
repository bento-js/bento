import type { Handle } from "remix/component";

import { Chrome } from "#app/ui/chrome.tsx";
import { Notice, PageHeader, proseStyle } from "#app/ui/layout.tsx";

import type { Route } from "./routes.ts";
import type { SnapshotResult } from "./snapshot.ts";

import { formHref, HREFS, readRoute } from "./routes.ts";
import { loadSnapshot } from "./snapshot.ts";
import { NAVIGATION, SITE_NAME, SnapshotView } from "./view.tsx";

/** Loads the published snapshot once, then renders the view the location hash names. */
export function Viewer(handle: Handle<{ snapshotUrl: string }>) {
    let result: SnapshotResult | null = null;
    let route: Route = readRoute(location.hash);

    handle.queueTask(async () => {
        let { signal } = handle;
        window.addEventListener("hashchange", navigate, { signal });
        document.addEventListener(
            "click",
            event => {
                let anchor = event.target instanceof Element ? event.target.closest("a") : null;
                if (anchor?.getAttribute("href") !== "#main") return;
                event.preventDefault();
                document.getElementById("main")?.focus();
            },
            { signal },
        );
        // Native GET forms would put their fields in the page query and lose the hash route.
        document.addEventListener(
            "submit",
            event => {
                let form = event.target;
                if (!(form instanceof HTMLFormElement)) return;
                let fields = new FormData(form, event.submitter);
                let href = formHref(form.getAttribute("action") ?? "", fields);
                if (href === null) return;
                event.preventDefault();
                location.hash = href;
            },
            { signal },
        );
        result = await loadSnapshot(handle.props.snapshotUrl, fetch, signal);
        if (signal.aborted) return;
        handle.update();
    });

    async function navigate() {
        let next = readRoute(location.hash, route);
        if (next === route) return;
        route = next;
        let signal = await handle.update();
        if (signal.aborted) return;
        // Match a document navigation: start at the top with focus at the new content.
        window.scrollTo(0, 0);
        document.getElementById("main")?.focus({ preventScroll: true });
    }

    return () => {
        if (result?.ok) return <SnapshotView route={route} snapshot={result.snapshot} />;
        let title = result === null ? "Loading snapshot" : "Snapshot unavailable";
        handle.queueTask(() => {
            document.title = `${title} · ${SITE_NAME}`;
        });
        return (
            <Chrome homeHref={HREFS.behavior} navigation={NAVIGATION}>
                <PageHeader title={title}>
                    <p mix={proseStyle} role="status">
                        {result === null
                            ? "Loading the published compatibility snapshot…"
                            : "This page shows a static snapshot of Bento's Node compatibility results, and the snapshot could not be loaded."}
                    </p>
                </PageHeader>
                {result === null ? null : (
                    <Notice title="The snapshot could not be loaded" tone="fail">
                        <p>{result.message}</p>
                        <p>Reload the page to try again.</p>
                    </Notice>
                )}
            </Chrome>
        );
    };
}
