import type { TestContext } from "remix/test";

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as assert from "remix/assert";
import { it } from "remix/test";

import { publishSite } from "./output.ts";

async function workspace(t: TestContext) {
    let directory = await mkdtemp(path.join(tmpdir(), "bento-site-output-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    return { directory, output: path.join(directory, "site") };
}

it("preserves a generated file modified without changing its size", async t => {
    let { output } = await workspace(t);
    await publishSite(output, new Map([["index.html", "original"]]));
    await writeFile(path.join(output, "index.html"), "personal");
    await assert.rejects(publishSite(output, new Map([["index.html", "replacement"]])));
    assert.equal(await readFile(path.join(output, "index.html"), "utf8"), "personal");
});

it("does not follow a symlink replacing a generated file", async t => {
    let { directory, output } = await workspace(t);
    let privateFile = path.join(directory, "private.txt");
    await writeFile(privateFile, "original");
    await publishSite(output, new Map([["index.html", "original"]]));
    await unlink(path.join(output, "index.html"));
    await symlink(privateFile, path.join(output, "index.html"));
    await assert.rejects(publishSite(output, new Map([["index.html", "replacement"]])));
    assert.equal(await readFile(privateFile, "utf8"), "original");
    assert.equal(await readFile(path.join(output, "index.html"), "utf8"), "original");
});

for (let restoreFails of [false, true]) {
    it(
        restoreFails
            ? "preserves a recoverable backup when restore fails"
            : "restores the old site after a failed swap",
        async t => {
            let { directory, output } = await workspace(t);
            let script = `
            import assert from "node:assert/strict";
            import fs from "node:fs/promises";
            import { syncBuiltinESMExports } from "node:module";
            import path from "node:path";
            import { publishSite } from ${JSON.stringify(new URL("./output.ts", import.meta.url).href)};
            let directory = ${JSON.stringify(directory)};
            let output = ${JSON.stringify(output)};
            await publishSite(output, new Map([["index.html", "original"]]));
            let rename = fs.rename;
            fs.rename = async (from, to) => {
                if (path.basename(from) === "next") throw new Error("injected swap failure");
                if (${restoreFails} && path.basename(from) === "previous") throw new Error("injected restore failure");
                return rename(from, to);
            };
            syncBuiltinESMExports();
            let failure;
            try { await publishSite(output, new Map([["index.html", "replacement"]])); }
            catch (error) { failure = error; }
            assert.ok(failure);
            if (${restoreFails}) {
                assert.match(failure.message, /previous output is preserved/);
                let entries = await fs.readdir(directory);
                assert.equal(entries.length, 1);
                let backup = path.join(directory, entries[0], "previous", "index.html");
                assert.equal(await fs.readFile(backup, "utf8"), "original");
            } else {
                assert.equal(await fs.readFile(path.join(output, "index.html"), "utf8"), "original");
                assert.deepEqual(await fs.readdir(directory), ["site"]);
            }
        `;
            await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script], {
                env: { ...process.env, NODE_OPTIONS: "" },
                timeout: 10000,
            });
        },
    );
}
