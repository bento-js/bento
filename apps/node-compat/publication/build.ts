import type { AssetServer } from "remix/assets";

import {
    chmod,
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    realpath,
    rename,
    rm,
    writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { createAssetServer } from "remix/assets";

import type { PublicSnapshot } from "./model.ts";

import { exportScriptGraph, PACKAGE_MOUNT, siteFile } from "./assets.ts";
import { renderShell } from "./shell.ts";
import { validateSnapshot } from "./validate.ts";

const APP_ROOT = path.resolve(import.meta.dirname, "..");
const ENTRY = path.join(APP_ROOT, "publication/public/entry.tsx");
const STYLESHEET = path.join(APP_ROOT, "app/ui/public/base.css");
const DEFAULT_BASE = "/bento/compat/";
const SITE_ENTRIES = [".nojekyll", "assets", "index.html", "snapshot.json"];
// Sources, dependencies and private results: output never lands inside these.
const PROTECTED = [
    ".data",
    "app",
    "collector",
    "data",
    "lib",
    "node_modules",
    "publication",
    "test",
];
const BASE_SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;

export interface BuildSiteOptions {
    /** Public snapshot to publish; it must pass `validateSnapshot`. */
    snapshotPath: string;
    /** Directory replaced with the site. It may only hold an earlier build's files. */
    outputDirectory: string;
    /** URL path the site is served from, with leading and trailing slashes. */
    basePath: string;
}

/** Builds the static public dashboard from a validated public snapshot. */
export async function buildSite(options: BuildSiteOptions): Promise<void> {
    let basePath = checkBasePath(options.basePath);
    let snapshotPath = path.resolve(options.snapshotPath);
    let outputDirectory = await checkOutput(path.resolve(options.outputDirectory), snapshotPath);
    let snapshot = validateSnapshot(JSON.parse(await readFile(snapshotPath, "utf8")));
    let files = await compileSite(basePath, snapshot);
    await assertPublic(files);
    await publish(outputDirectory, files);
}

function checkBasePath(basePath: string) {
    let segments = basePath.split("/").slice(1, -1);
    let valid = segments.every(segment => BASE_SEGMENT.test(segment));
    if (!basePath.startsWith("/") || !basePath.endsWith("/") || !valid) {
        throw new Error(
            `The base path must look like /bento/compat/, with leading and trailing slashes, not ${JSON.stringify(basePath)}.`,
        );
    }
    return basePath;
}

async function checkOutput(output: string, snapshotPath: string) {
    let refuse = (reason: string) => new Error(`Refusing to replace ${output}: ${reason}.`);
    let target = await realLocation(output);
    let app = await realpath(APP_ROOT);
    for (let directory of [path.parse(target).root, homedir(), app, process.cwd()]) {
        if (within(await realLocation(directory), target)) throw refuse(`it holds ${directory}`);
    }
    for (let name of PROTECTED) {
        if (within(target, path.join(app, name))) {
            throw refuse(`it is inside the dashboard's ${name}`);
        }
    }
    if (within(await realLocation(snapshotPath), target)) throw refuse("it holds the snapshot");

    let entries = await readdir(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error.code === "ENOTDIR" ? refuse("it is not a directory") : error;
    });
    let foreign = entries.filter(entry => !SITE_ENTRIES.includes(entry));
    if (foreign.length > 0) {
        throw refuse(`it holds files an earlier site build did not write (${foreign.join(", ")})`);
    }
    return target;
}

async function compileSite(basePath: string, snapshot: PublicSnapshot) {
    let assets = createAssetServer({
        rootDir: APP_ROOT,
        basePath: `${basePath}assets`,
        mounts: {
            app: "app",
            lib: "lib",
            publication: "publication",
            [PACKAGE_MOUNT]: "node_modules",
        },
        // The public entry plus the pure modules it shares with the local dashboard.
        allowFiles: [
            "app/routes.ts",
            "app/ui/**",
            "lib/**",
            "publication/model.ts",
            "publication/public/**",
            "publication/validate.ts",
        ],
        allowPackages: ["remix"],
        // Test data must never reach the published page, and the document shell loads Node APIs.
        denyFiles: ["**/*.test.*", "**/fixtures.*", "app/ui/document.tsx"],
        fingerprint: true,
        minify: true,
        watch: false,
    });
    try {
        let scripts = await exportScriptGraph(
            await assets.getScriptEntry(ENTRY),
            url => load(assets, url, "application/javascript"),
            basePath,
        );
        let stylesheet = await assets.getHref(STYLESHEET);
        let css = await load(assets, stylesheet, "text/css");
        if (/@import|url\(/i.test(css)) {
            throw new Error(`${STYLESHEET} references other files, which the site does not copy.`);
        }
        let files = new Map(scripts.files);
        files.set(siteFile(stylesheet, basePath), css);
        files.set("index.html", await renderShell({ basePath, stylesheet, ...scripts }));
        files.set("snapshot.json", `${JSON.stringify(snapshot)}\n`);
        files.set(".nojekyll", "");
        return files;
    } finally {
        await assets.close();
    }
}

async function load(assets: AssetServer, url: string, type: string) {
    let response = await assets.fetch(new Request(new URL(url, "http://localhost")));
    if (response === null || !response.ok) {
        throw new Error(`The asset server could not produce ${url} (${response?.status ?? 404}).`);
    }
    let contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith(type)) throw new Error(`${url} is ${contentType}, not ${type}.`);
    return response.text();
}

// Last line of defense for the private boundary: nothing local or debug-only ships.
async function assertPublic(files: Map<string, string>) {
    let markers = new Set([APP_ROOT, await realpath(APP_ROOT), "sourceMappingURL"]);
    if (homedir().length > 1) markers.add(homedir());
    for (let [file, text] of files) {
        for (let marker of markers) {
            if (text.includes(marker)) throw new Error(`${file} would publish ${marker}.`);
        }
    }
}

async function publish(output: string, files: Map<string, string>) {
    await mkdir(path.dirname(output), { recursive: true });
    let staging = await mkdtemp(path.join(path.dirname(output), `.${path.basename(output)}-`));
    try {
        for (let [file, contents] of files) {
            let destination = path.join(staging, ...file.split("/"));
            await mkdir(path.dirname(destination), { recursive: true });
            await writeFile(destination, contents);
        }
        await chmod(staging, 0o755);
        await rm(output, { recursive: true, force: true });
        await rename(staging, output);
    } catch (error) {
        await rm(staging, { recursive: true, force: true });
        throw error;
    }
}

/** Resolves symlinks through the deepest existing ancestor of a possibly missing path. */
async function realLocation(location: string): Promise<string> {
    try {
        return await realpath(location);
    } catch (error) {
        let parent = path.dirname(location);
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === location) throw error;
        return path.join(await realLocation(parent), path.basename(location));
    }
}

function within(child: string, parent: string) {
    let relative = path.relative(parent, child);
    return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

if (import.meta.main) {
    let { values } = parseArgs({
        options: {
            snapshot: { type: "string", default: path.join(APP_ROOT, "publication/snapshot.json") },
            out: { type: "string", default: path.join(APP_ROOT, "dist/site") },
            base: { type: "string", default: process.env.PAGES_BASE || DEFAULT_BASE },
        },
    });
    try {
        await buildSite({
            snapshotPath: values.snapshot,
            outputDirectory: values.out,
            basePath: values.base,
        });
        console.log(`Published ${values.base} to ${path.resolve(values.out)}.`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
