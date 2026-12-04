import type { ScriptEntry, ScriptImportMap } from "remix/assets";

import { createHash } from "node:crypto";

/** Asset server mount for `node_modules`. Its packages move out of the package manager layout. */
export const PACKAGE_MOUNT = "npm";

const FINGERPRINTED = /^(?<stem>.+)\.@(?<fingerprint>[A-Za-z0-9_-]+)\.[A-Za-z0-9]+$/;
// Plain path segments only: no percent-encoding, no hidden names, nothing a host must decode.
const SAFE_SEGMENT = /^[A-Za-z0-9_@~+-][A-Za-z0-9._@~+-]*$/;
const SCOPE = /^(?:@|%40)/;

export interface ExportedScripts {
    /** Exported URL of the entry module. */
    entry: string;
    /** Exported URLs of the entry's static dependencies, shallowest first. */
    preloads: string[];
    importMap: ScriptImportMap;
    /** Module source keyed by its path relative to the site base. */
    files: Map<string, string>;
}

/** Returns the path of an exported URL relative to the site base, refusing unservable paths. */
export function siteFile(url: string, basePath: string): string {
    if (!url.startsWith(basePath)) {
        throw new Error(`Asset ${url} is outside the site base ${basePath}.`);
    }
    let file = url.slice(basePath.length);
    for (let segment of file.split("/")) {
        if (!SAFE_SEGMENT.test(segment)) {
            throw new Error(
                `Asset ${url} has a segment a static host cannot serve: ${JSON.stringify(segment)}.`,
            );
        }
    }
    return file;
}

/**
 * Copies one script entry's module graph to static `.js` files.
 *
 * Remix leaves relative imports and `#app/*` imports as authored, resolving them against each
 * module's directory and import map scopes. Files therefore keep their directory layout; only
 * each package's root moves to `npm/<name>@<digest>/` so no `.pnpm` or encoded segment ships.
 * Original stable keys stay in the import map for the absolute imports Remix writes into code.
 */
export async function exportScriptGraph(
    entry: ScriptEntry,
    load: (url: string) => Promise<string>,
    basePath: string,
): Promise<ExportedScripts> {
    let assetsPath = `${basePath}assets/`;
    let { imports, scopes = {} } = entry.importMap;
    let modules = new Set([
        entry.href,
        ...entry.preloads,
        ...Object.values(imports),
        ...Object.values(scopes).flatMap(scope => Object.values(scope)),
    ]);

    let roots = new Map<string, string>();
    for (let url of modules) {
        let root = packageRoot(url, assetsPath);
        if (root !== null && !roots.has(root)) roots.set(root, relocatedRoot(root, assetsPath));
    }
    if (new Set(roots.values()).size !== roots.size) {
        throw new Error("Two packages export to one directory.");
    }
    let longestFirst = [...roots.keys()].sort((left, right) => right.length - left.length);
    let relocate = (url: string) => {
        let root = longestFirst.find(candidate => url.startsWith(candidate));
        return root === undefined ? url : `${roots.get(root)}${url.slice(root.length)}`;
    };

    let exported = new Map<string, string>();
    for (let url of modules) {
        let directory = url.slice(0, url.lastIndexOf("/") + 1);
        let name = FINGERPRINTED.exec(url.slice(directory.length))?.groups;
        if (name === undefined) throw new Error(`Expected a fingerprinted script URL, not ${url}.`);
        exported.set(url, `${relocate(directory)}${name.stem}.@${name.fingerprint}.js`);
    }

    let files = new Map<string, string>();
    await Promise.all(
        [...exported].map(async ([url, target]) => {
            let file = siteFile(target, basePath);
            let source = await load(url);
            if (files.has(file) && files.get(file) !== source) {
                throw new Error(`Two different modules export to ${file}.`);
            }
            files.set(file, source);
        }),
    );

    let remap = (into: Record<string, string>, from: Record<string, string>) => {
        for (let [specifier, url] of Object.entries(from)) {
            let target = exported.get(url)!;
            into[specifier] = target;
            if (specifier.startsWith("/")) into[relocate(specifier)] = target;
        }
    };
    let remappedImports: Record<string, string> = {};
    remap(remappedImports, imports);

    // Referrers now live at exported URLs, so scopes follow them. A scope above a package root
    // (pnpm's shared `node_modules`) becomes a scope on each relocated root it covered. Shorter
    // prefixes merge first so more specific scopes keep precedence, as browsers apply them.
    let referrers = [...exported.values()];
    let remappedScopes: Record<string, Record<string, string>> = {};
    let byLength = Object.entries(scopes).sort(([left], [right]) => left.length - right.length);
    for (let [prefix, scope] of byLength) {
        let inside = longestFirst.some(root => prefix.startsWith(root));
        let covered = inside ? [] : longestFirst.filter(root => root.startsWith(prefix));
        let targets = covered.map(root => roots.get(root)!);
        if (inside || referrers.some(url => url.startsWith(prefix))) targets.push(relocate(prefix));
        for (let target of targets) remap((remappedScopes[target] ??= {}), scope);
    }

    let importMap: ScriptImportMap = { imports: remappedImports };
    if (Object.keys(remappedScopes).length > 0) importMap.scopes = remappedScopes;
    return {
        entry: exported.get(entry.href)!,
        preloads: entry.preloads.filter(url => url !== entry.href).map(url => exported.get(url)!),
        importMap,
        files,
    };
}

/** Finds the URL of the package directory holding a `node_modules` asset, or null for app files. */
function packageRoot(url: string, assetsPath: string): string | null {
    if (!url.startsWith(assetsPath)) throw new Error(`Asset ${url} is outside ${assetsPath}.`);
    let segments = url.slice(assetsPath.length).split("/");
    let modules = segments.lastIndexOf("node_modules");
    let start = modules >= 0 ? modules + 1 : segments[0] === PACKAGE_MOUNT ? 1 : -1;
    if (start < 0) return null;
    let end = start + (SCOPE.test(segments[start] ?? "") ? 2 : 1);
    if (end >= segments.length) throw new Error(`Cannot find the package directory of ${url}.`);
    return `${assetsPath}${segments.slice(0, end).join("/")}/`;
}

function relocatedRoot(root: string, assetsPath: string): string {
    let location = root.slice(assetsPath.length, -1);
    let segments = location.split("/");
    let name = segments.slice(SCOPE.test(segments.at(-2) ?? "") ? -2 : -1).map(decodeURIComponent);
    let digest = createHash("sha256").update(location).digest("hex").slice(0, 8);
    name.push(`${name.pop()}@${digest}`);
    return `${assetsPath}${PACKAGE_MOUNT}/${name.join("/")}/`;
}
