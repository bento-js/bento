import * as assert from "remix/assert";
import { it } from "remix/test";

import { run, snapshot } from "./fixtures.ts";
import { loadSnapshot } from "./snapshot.ts";

const SNAPSHOT_URL = "https://bento-js.github.io/bento/compat/snapshot.json";

function serve(response: Response | Error): typeof fetch {
    return async () => {
        if (response instanceof Error) throw response;
        return response;
    };
}

it("returns a validated snapshot from the published file", async () => {
    let result = await loadSnapshot(SNAPSHOT_URL, serve(Response.json(snapshot([run()]))));
    assert.equal(result.ok, true);
    assert.equal(result.ok ? result.snapshot.runs[0]!.id : null, "run-1");
});

it("turns every load failure into a visible explanation instead of waiting forever", async () => {
    let cases: [Response | Error, RegExp][] = [
        [new Response("Not Found", { status: 404 }), /HTTP 404/],
        [new Response("{", { headers: { "Content-Type": "application/json" } }), /not valid JSON/],
        [Response.json({ ...snapshot([]), schemaVersion: 2 }), /failed validation.*schemaVersion/],
        [new TypeError("Failed to fetch"), /could not be requested.*Failed to fetch/],
    ];
    for (let [response, message] of cases) {
        let result = await loadSnapshot(SNAPSHOT_URL, serve(response));
        assert.equal(result.ok, false);
        assert.match(result.ok ? "" : result.message, message);
    }
});

it("rejects a snapshot carrying private fields", async () => {
    let leaked = snapshot([run()]);
    Object.assign(leaked.runs[0]!.behavior[0]!.bento, { stderr: "secret" });
    let result = await loadSnapshot(SNAPSHOT_URL, serve(Response.json(leaked)));
    assert.equal(result.ok, false);
});
