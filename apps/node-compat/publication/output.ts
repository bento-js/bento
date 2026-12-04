import { createHash } from "node:crypto";
import {
    chmod,
    lstat,
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rename,
    rm,
    writeFile,
} from "node:fs/promises";
import path from "node:path";

export const OUTPUT_MANIFEST = "compat-manifest.json";
interface FileDigest {
    bytes: number;
    sha256: string;
}
interface OutputManifest {
    schemaVersion: 1;
    files: Record<string, FileDigest>;
}

function refuse(directory: string, reason: string): never {
    throw new Error(`Refusing to replace ${directory}: ${reason}.`);
}

function safeFile(file: string) {
    if (["index.html", "snapshot.json", ".nojekyll"].includes(file)) return true;
    return (
        file.startsWith("assets/") &&
        file.split("/").every(segment => /^[A-Za-z0-9_@~+-][A-Za-z0-9._@~+-]*$/.test(segment))
    );
}

function readManifest(text: string, directory: string): OutputManifest {
    let value: unknown = JSON.parse(text);
    if (
        typeof value !== "object" ||
        value === null ||
        Object.keys(value).length !== 2 ||
        !Object.hasOwn(value, "schemaVersion") ||
        !("schemaVersion" in value) ||
        value.schemaVersion !== 1 ||
        !Object.hasOwn(value, "files") ||
        !("files" in value) ||
        typeof value.files !== "object" ||
        value.files === null ||
        Array.isArray(value.files)
    ) {
        refuse(directory, "invalid build manifest");
    }
    for (let [file, digest] of Object.entries(value.files)) {
        if (
            !safeFile(file) ||
            typeof digest !== "object" ||
            digest === null ||
            Object.keys(digest).length !== 2 ||
            !Object.hasOwn(digest, "bytes") ||
            !Object.hasOwn(digest, "sha256") ||
            !Number.isSafeInteger(digest.bytes) ||
            digest.bytes < 0 ||
            typeof digest.sha256 !== "string" ||
            !/^[a-f0-9]{64}$/.test(digest.sha256)
        ) {
            refuse(directory, "invalid build manifest entry");
        }
    }
    return value as OutputManifest;
}

export async function assertOwnedOutput(directory: string): Promise<boolean> {
    let entries = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
    });
    if (entries === null) return false;
    if (entries.length === 0) return true;
    if (!entries.includes(OUTPUT_MANIFEST)) refuse(directory, "no previous-build manifest");
    let manifestPath = path.join(directory, OUTPUT_MANIFEST);
    if (!(await lstat(manifestPath)).isFile())
        refuse(directory, "build manifest is not a regular file");
    let manifest = readManifest(await readFile(manifestPath, "utf8"), directory);
    let pending = new Set(Object.keys(manifest.files));
    let directories = new Set<string>();
    for (let file of pending) {
        let segments = file.split("/");
        for (let length = 1; length < segments.length; length++)
            directories.add(segments.slice(0, length).join("/"));
    }
    for (let entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
        let absolute = path.join(entry.parentPath, entry.name);
        let file = path.relative(directory, absolute).split(path.sep).join("/");
        if (file === OUTPUT_MANIFEST) continue;
        if (entry.isDirectory() && directories.has(file)) continue;
        if (!entry.isFile() || !pending.delete(file)) refuse(directory, `untracked output ${file}`);
        let expected = manifest.files[file]!;
        let stats = await lstat(absolute);
        if (!stats.isFile() || stats.size !== expected.bytes)
            refuse(directory, `modified output ${file}`);
        let bytes = await readFile(absolute);
        if (createHash("sha256").update(bytes).digest("hex") !== expected.sha256) {
            refuse(directory, `modified output ${file}`);
        }
    }
    if (pending.size !== 0) refuse(directory, "files are missing from the previous build");
    return true;
}

export async function publishSite(output: string, files: Map<string, string>): Promise<void> {
    await mkdir(path.dirname(output), { recursive: true });
    let staging = await mkdtemp(path.join(path.dirname(output), `.${path.basename(output)}-`));
    let previous = path.join(staging, "previous");
    let next = path.join(staging, "next");
    await mkdir(next);
    let preserveBackup = false;
    try {
        let manifest: OutputManifest = { schemaVersion: 1, files: {} };
        for (let [file, contents] of files) {
            if (!safeFile(file)) throw new Error(`Unsafe site output path: ${file}`);
            let bytes = Buffer.from(contents);
            manifest.files[file] = {
                bytes: bytes.length,
                sha256: createHash("sha256").update(bytes).digest("hex"),
            };
            let destination = path.join(next, ...file.split("/"));
            await mkdir(path.dirname(destination), { recursive: true });
            await writeFile(destination, bytes);
        }
        await writeFile(path.join(next, OUTPUT_MANIFEST), `${JSON.stringify(manifest)}\n`);
        await chmod(next, 0o755);
        // Recheck after compilation so additions to the output are not discarded.
        let exists = await assertOwnedOutput(output);
        if (exists) await rename(output, previous);
        try {
            await rename(next, output);
        } catch (error) {
            if (exists) {
                try {
                    await rename(previous, output);
                } catch (restoreError) {
                    preserveBackup = true;
                    throw new AggregateError(
                        [error, restoreError],
                        `Replacement failed; previous output is preserved at ${previous}.`,
                    );
                }
            }
            throw error;
        }
    } finally {
        if (!preserveBackup) await rm(staging, { recursive: true, force: true });
    }
}
