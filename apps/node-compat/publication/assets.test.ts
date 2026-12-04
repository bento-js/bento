import type { ScriptEntry, ScriptImportMap } from "remix/assets";

import * as assert from "remix/assert";
import { it } from "remix/test";

import { exportScriptGraph } from "./assets.ts";

const BASE = "/bento/pr-preview/pr-7/compat/";
const ASSETS = `${BASE}assets/`;
const PNPM = `${ASSETS}npm/.pnpm/`;
const STORE = `${PNPM}%40remix-run%2Bcomponent%401.3.0/node_modules/`;
const COMPONENT = `${STORE}%40remix-run/component/dist/`;
const INTERACTION_STORE = `${PNPM}%40remix-run%2Binteraction%400.1.0/node_modules/`;
const INTERACTION = `${INTERACTION_STORE}%40remix-run/interaction/dist/`;

// Mirrors what Remix 3.3 emits: npm modules keep relative imports, app modules keep `#app/*`
// imports resolved through referrer scopes, and barrel-optimized imports use stable URLs.
function scriptEntry(): ScriptEntry {
    return {
        href: `${ASSETS}publication/public/entry.@E1.tsx`,
        preloads: [
            `${ASSETS}publication/public/entry.@E1.tsx`,
            `${COMPONENT}runtime/core/vnode.@V1.js`,
            `${ASSETS}app/ui/table.@B1.tsx`,
        ],
        importMap: {
            imports: {
                [`${COMPONENT}runtime/core/vnode.js`]: `${COMPONENT}runtime/core/vnode.@V1.js`,
                [`${COMPONENT}runtime/invariant.js`]: `${COMPONENT}runtime/invariant.@I1.js`,
                [`${ASSETS}app/ui/table.tsx`]: `${ASSETS}app/ui/table.@B1.tsx`,
                [`${ASSETS}app/ui/theme.tsx`]: `${ASSETS}app/ui/theme.@T1.tsx`,
                [`${ASSETS}lib/summary.ts`]: `${ASSETS}lib/summary.@S1.ts`,
            },
            scopes: {
                [`${ASSETS}`]: { "#app/ui/table.tsx": `${ASSETS}app/ui/table.@B1.tsx` },
                [`${ASSETS}app/`]: { "#app/ui/theme.tsx": `${ASSETS}app/ui/theme.@T1.tsx` },
                [STORE]: { "@remix-run/interaction": `${INTERACTION}index.@N1.js` },
            },
        },
    };
}

async function load(url: string) {
    return `export const source = ${JSON.stringify(url.slice(ASSETS.length))};`;
}

// The subset of the browser's import map resolution that the exported graph relies on.
function resolve(map: ScriptImportMap, specifier: string, referrer: string): string {
    let address = /^\.{0,2}\//.test(specifier)
        ? new URL(specifier, `https://pages.test${referrer}`).pathname
        : null;
    let key = address ?? specifier;
    let scopes = Object.entries(map.scopes ?? {})
        .filter(([prefix]) => referrer.startsWith(prefix))
        .sort(([left], [right]) => right.length - left.length);
    for (let [, imports] of scopes) {
        if (Object.hasOwn(imports, key)) return imports[key]!;
    }
    if (Object.hasOwn(map.imports, key)) return map.imports[key]!;
    if (address !== null) return address;
    throw new Error(`Unresolved bare specifier ${specifier} from ${referrer}`);
}

function exported(files: Map<string, string>, url: string) {
    assert.ok(url.startsWith(BASE), `${url} is outside the site base`);
    assert.ok(files.has(url.slice(BASE.length)), `${url} was not exported`);
}

it("exports a module graph whose relative, scoped and stable imports resolve", async () => {
    let site = await exportScriptGraph(scriptEntry(), load, BASE);
    let paths = [...site.files.keys()];

    assert.equal(paths.length, 7);
    for (let file of paths) {
        assert.match(file, /^assets\/.+\.js$/);
        for (let segment of file.split("/")) assert.match(segment, /^[^.%][^%]*$/);
    }
    let vnode = paths.find(file => file.endsWith("/vnode.@V1.js"))!;
    assert.match(
        vnode,
        /^assets\/npm\/@remix-run\/component@[0-9a-f]{8}\/dist\/runtime\/core\/vnode\.@V1\.js$/,
    );
    assert.ok(paths.includes("assets/app/ui/table.@B1.js"));
    assert.equal(site.files.get(vnode), await load(`${COMPONENT}runtime/core/vnode.@V1.js`));

    let entry = site.entry;
    let relocatedVnode = `${BASE}${vnode}`;
    let table = `${BASE}assets/app/ui/table.@B1.js`;
    assert.equal(entry, `${BASE}assets/publication/public/entry.@E1.js`);
    assert.deepEqual(site.preloads, [relocatedVnode, table]);

    let map = site.importMap;
    let invariant = resolve(map, "../invariant.js", relocatedVnode);
    assert.match(invariant, /\/component@[0-9a-f]{8}\/dist\/runtime\/invariant\.@I1\.js$/);
    exported(site.files, invariant);
    assert.equal(resolve(map, `${COMPONENT}runtime/core/vnode.js`, entry), relocatedVnode);
    let interaction = resolve(map, "@remix-run/interaction", relocatedVnode);
    assert.match(interaction, /\/interaction@[0-9a-f]{8}\/dist\/index\.@N1\.js$/);
    exported(site.files, interaction);
    assert.equal(resolve(map, "#app/ui/table.tsx", entry), table);
    assert.equal(resolve(map, "#app/ui/theme.tsx", table), `${BASE}assets/app/ui/theme.@T1.js`);
    assert.equal(resolve(map, "../../lib/summary.ts", table), `${BASE}assets/lib/summary.@S1.js`);
    assert.throws(() => resolve(map, "@remix-run/interaction", table));

    for (let target of Object.values(map.imports)) exported(site.files, target);
    for (let scope of Object.values(map.scopes ?? {})) {
        for (let target of Object.values(scope)) exported(site.files, target);
    }
});

it("refuses asset URLs that a static host could not serve from the exported layout", async () => {
    let cases: [string, RegExp][] = [
        [`${ASSETS}app/.cache/entry.@E1.ts`, /static host/],
        [`${ASSETS}app/a%2F..%2Fb/entry.@E1.ts`, /static host/],
        [`${ASSETS}publication/public/entry.tsx`, /fingerprinted/],
        ["/assets/publication/public/entry.@E1.ts", /outside/],
    ];
    for (let [href, message] of cases) {
        let entry = scriptEntry();
        entry.href = href;
        await assert.rejects(exportScriptGraph(entry, load, BASE), { message }, href);
    }
});
