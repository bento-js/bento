import type { ScriptImportMap } from "remix/assets";

import { createElement } from "remix/component";
import { renderToString } from "remix/component/server";

import { Theme } from "#app/ui/theme.tsx";

export interface ShellOptions {
    basePath: string;
    stylesheet: string;
    entry: string;
    preloads: readonly string[];
    importMap: ScriptImportMap;
}

const TITLE = "Bento Node compatibility";
const DESCRIPTION =
    "A published snapshot of how Bento runs Node.js's own test suite and matches its exports.";

// Matches the dashboard's main column until the entry replaces the message.
const SHELL_CSS = `.shell-message {
    max-width: 90rem;
    margin: 0 auto;
    padding: var(--rmx-space-xxl);
    color: var(--rmx-colors-text-muted);
}`;

// Module graph failures never reach the entry, so the shell says so instead of loading forever.
const LOAD_FAILURE = `addEventListener("error", function (event) {
    var status = document.querySelector("[data-shell-status]");
    if (!status || (event.target !== window && event.target.tagName !== "SCRIPT")) return;
    status.textContent = "The dashboard's scripts could not load or start. Reload to try again.";
}, true);`;

/** Renders the static document the browser entry mounts into at `#dashboard`. */
export async function renderShell(options: ShellOptions): Promise<string> {
    let { basePath, stylesheet, entry, preloads, importMap } = options;
    let theme = await renderToString(createElement(Theme, {}));
    let snapshot = attribute(`${basePath}snapshot.json`);
    return [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta content="width=device-width, initial-scale=1" name="viewport">',
        `<title>${TITLE}</title>`,
        `<meta content="${DESCRIPTION}" name="description">`,
        theme,
        `<link rel="stylesheet" href="${attribute(stylesheet)}">`,
        `<style>${SHELL_CSS}</style>`,
        `<script>${LOAD_FAILURE}</script>`,
        `<script type="importmap">${JSON.stringify(importMap).replaceAll("<", "\\u003c")}</script>`,
        ...preloads.map(url => `<link rel="modulepreload" href="${attribute(url)}">`),
        `<script type="module" src="${attribute(entry)}"></script>`,
        "</head>",
        "<body>",
        '<div id="dashboard">',
        '<p class="shell-message" data-shell-status role="status">Loading the published snapshot…</p>',
        "</div>",
        "<noscript>",
        '<p class="shell-message">This dashboard needs JavaScript to show the published snapshot.',
        `The same public data is available as <a href="${snapshot}">snapshot.json</a>.`,
        "Raw logs and exact commands stay with the local dashboard.</p>",
        "</noscript>",
        "</body>",
        "</html>",
        "",
    ].join("\n");
}

function attribute(value: string) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}
