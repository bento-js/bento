import type { TestContext } from "remix/test";

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import * as assert from "remix/assert";
import { it } from "remix/test";

import type { PublicSnapshot } from "./model.ts";

import { buildSite } from "./build.ts";
import { OUTPUT_MANIFEST, publishSite } from "./output.ts";

const APP_ROOT = path.resolve(import.meta.dirname, "..");
const PREVIEW_BASE = "/bento/pr-preview/pr-7/compat/";

function snapshot(): PublicSnapshot {
    let execution = { status: "passed", exitCode: 0, signal: null, durationMs: 12 } as const;
    return {
        schemaVersion: 1,
        publishedAt: "2026-12-04T00:00:00.000Z",
        runs: [
            {
                id: "run-1",
                kind: "behavior",
                state: "complete",
                startedAt: "2026-12-03T12:00:00.000Z",
                finishedAt: "2026-12-03T12:01:00.000Z",
                suiteVersion: "26.12.1",
                suiteRevision: "a".repeat(40),
                globalsNormalized: true,
                platform: "darwin",
                arch: "arm64",
                timeoutMs: 10000,
                node: { version: "26.12.1", sha256: "b".repeat(64) },
                bento: { version: "0.1.0", sha256: "c".repeat(64) },
                comparisonKey: "d".repeat(64),
                selection: { total: 5179, selected: 1 },
                counts: {
                    recorded: 1,
                    passed: 1,
                    failed: 0,
                    skipped: 0,
                    unsupported: 0,
                    timeout: 0,
                    crashed: 0,
                    notRun: 0,
                    baselineFailed: 0,
                    available: 0,
                    missing: 0,
                    typeMismatch: 0,
                    inspectionErrors: 0,
                },
                behavior: [
                    {
                        id: "parallel/test-buffer-alloc.js",
                        module: "buffer",
                        node: { ...execution },
                        bento: { ...execution },
                    },
                ],
                inventory: [],
            },
        ],
    };
}

async function workspace(t: TestContext) {
    let directory = await mkdtemp(path.join(tmpdir(), "bento-compat-site-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    let snapshotPath = path.join(directory, "snapshot.json");
    await writeFile(snapshotPath, JSON.stringify(snapshot()));
    return { directory, snapshotPath, outputDirectory: path.join(directory, "site") };
}

async function listFiles(root: string) {
    let entries = await readdir(root, { recursive: true, withFileTypes: true });
    return entries
        .filter(entry => entry.isFile())
        .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)))
        .map(file => file.split(path.sep).join("/"))
        .sort();
}

function capture(html: string, pattern: RegExp) {
    let match = pattern.exec(html);
    assert.ok(match?.[1] !== undefined, `index.html lacks ${pattern}`);
    return match[1];
}

it("serves every URL from static files under a preview base", { timeout: 120_000 }, async t => {
    let { directory, snapshotPath, outputDirectory } = await workspace(t);
    await buildSite({ snapshotPath, outputDirectory, basePath: PREVIEW_BASE });
    let files = await listFiles(outputDirectory);

    for (let file of files) {
        let shell = ["index.html", "snapshot.json", ".nojekyll", OUTPUT_MANIFEST].includes(file);
        assert.ok(shell || /^assets\/[^.][^%]*\.(?:js|css)$/.test(file), file);
        if (file !== ".nojekyll") assert.doesNotMatch(file, /(?:^|\/)\./);
    }
    assert.ok(files.includes(".nojekyll"));
    let published = await readFile(path.join(outputDirectory, "snapshot.json"), "utf8");
    assert.deepEqual(JSON.parse(published), snapshot());

    let html = await readFile(path.join(outputDirectory, "index.html"), "utf8");
    assert.match(html, /<div id="dashboard">[\s\S]*role="status"[\s\S]*<\/div>/);
    assert.match(html, /<noscript>[\s\S]+<\/noscript>/);
    assert.match(html, /--rmx-colors-text-primary/);
    for (let [, url] of html.matchAll(/\s(?:src|href)="([^"]*)"/g)) {
        assert.ok(url!.startsWith(PREVIEW_BASE), `${url} escapes the site base`);
    }

    let map = JSON.parse(capture(html, /<script type="importmap">([\s\S]*?)<\/script>/));
    let scoped = Object.values<Record<string, string>>(map.scopes ?? {});
    let scripts: string[] = [
        capture(html, /<script type="module" src="([^"]+)"><\/script>/),
        ...[...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(match => match[1]!),
        ...Object.values<string>(map.imports),
        ...scoped.flatMap(scope => Object.values(scope)),
    ];
    for (let url of scripts) {
        assert.match(url, /\.js$/);
        assert.ok(files.includes(url.slice(PREVIEW_BASE.length)), `${url} was not exported`);
    }
    let reachable = new Set(scripts.map(url => url.slice(PREVIEW_BASE.length)));
    let stylesheet = capture(html, /<link rel="stylesheet" href="([^"]+\.css)">/);
    reachable.add(stylesheet.slice(PREVIEW_BASE.length));
    for (let file of files.filter(name => name.startsWith("assets/"))) {
        assert.ok(reachable.has(file), `${file} is not part of the page's module graph`);
    }

    let sources = files.join("\n");
    assert.doesNotMatch(sources, /(?:^|\/)(?:collector|data|test)\/|\.test\.|\/document\.@/m);
    assert.doesNotMatch(sources, /publication\/(?:build|assets|project|export-data)\./);
    let privateText = [APP_ROOT, homedir(), directory, "results.sqlite", "sourceMappingURL"];
    for (let file of files) {
        let text = await readFile(path.join(outputDirectory, file), "utf8");
        for (let needle of privateText) {
            assert.ok(!text.includes(needle), `${file} contains ${needle}`);
        }
    }
});

it("replaces its own earlier output and drops stale assets", { timeout: 120_000 }, async t => {
    let { snapshotPath, outputDirectory } = await workspace(t);
    await publishSite(
        outputDirectory,
        new Map([
            ["index.html", "earlier build"],
            ["assets/stale.js", ""],
        ]),
    );

    await buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" });

    let files = await listFiles(outputDirectory);
    assert.ok(!files.includes("assets/stale.js"));
    let html = await readFile(path.join(outputDirectory, "index.html"), "utf8");
    assert.match(html, /<script type="module" src="\/compat\/assets\/[^"]+\.js"><\/script>/);
});

it("refuses a snapshot with private fields and keeps the existing output", async t => {
    let { snapshotPath, outputDirectory } = await workspace(t);
    let leaked = snapshot();
    Object.assign(leaked.runs[0]!.behavior[0]!.bento, { stderr: "/Users/someone/secret" });
    await writeFile(snapshotPath, JSON.stringify(leaked));
    await publishSite(outputDirectory, new Map([["index.html", "earlier build"]]));

    await assert.rejects(buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" }), {
        message: /public snapshot/,
    });
    assert.equal(await readFile(path.join(outputDirectory, "index.html"), "utf8"), "earlier build");
});

it("refuses output directories whose replacement would destroy other files", async t => {
    let { directory } = await workspace(t);
    // A missing snapshot means a broken guard fails on the read, before anything is removed.
    let snapshotPath = path.join(directory, "missing.json");
    let notes = path.join(directory, "notes");
    await mkdir(notes);
    await writeFile(path.join(notes, "plan.md"), "keep");
    let outputs = [
        path.parse(APP_ROOT).root,
        homedir(),
        path.dirname(APP_ROOT),
        APP_ROOT,
        path.join(APP_ROOT, "publication"),
        path.join(APP_ROOT, "app", "site"),
        path.join(APP_ROOT, ".data", "site"),
        directory,
        notes,
    ];
    for (let outputDirectory of outputs) {
        await assert.rejects(
            buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" }),
            { message: /^Refusing/ },
            outputDirectory,
        );
    }
    assert.equal(await readFile(path.join(notes, "plan.md"), "utf8"), "keep");
});

it("preserves unrelated files nested under an assets directory", async t => {
    let { snapshotPath, outputDirectory } = await workspace(t);
    await mkdir(path.join(outputDirectory, "assets"), { recursive: true });
    await writeFile(path.join(outputDirectory, "index.html"), "unrelated site");
    let privateFile = path.join(outputDirectory, "assets/private.txt");
    await writeFile(privateFile, "keep");
    await assert.rejects(buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" }));
    assert.equal(await readFile(privateFile, "utf8"), "keep");
});

it("refuses foreign files added inside an earlier generated site", async t => {
    let { snapshotPath, outputDirectory } = await workspace(t);
    await buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" });
    let privateFile = path.join(outputDirectory, "assets/private.txt");
    await writeFile(privateFile, "keep");
    await assert.rejects(buildSite({ snapshotPath, outputDirectory, basePath: "/compat/" }));
    assert.equal(await readFile(privateFile, "utf8"), "keep");
});

it("rejects base paths that cannot address the site on a static host", async t => {
    let { directory } = await workspace(t);
    let invalid = [
        "compat/",
        "/compat",
        "/bento//compat/",
        "/bento/../compat/",
        "/bento compat/",
        "/compat/?preview=1",
        "https://example.com/compat/",
    ];
    for (let basePath of invalid) {
        await assert.rejects(
            buildSite({
                snapshotPath: path.join(directory, "missing.json"),
                outputDirectory: path.join(directory, "site"),
                basePath,
            }),
            { message: /base path/ },
            basePath,
        );
    }
});
