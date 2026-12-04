import * as assert from "remix/assert";
import { renderToString } from "remix/component/server";
import { describe, it } from "remix/test";

import type { PublicSnapshot } from "../model.ts";

import { behavior, entry, REVISION, run, snapshot } from "./fixtures.ts";
import { readRoute } from "./routes.ts";
import { SnapshotView } from "./view.tsx";

function render(data: PublicSnapshot, hash: string) {
    return renderToString(<SnapshotView route={readRoute(hash)} snapshot={data} />);
}

function count(html: string, needle: string) {
    return html.split(needle).length - 1;
}

const MANY = Array.from({ length: 600 }, (_, index) =>
    behavior(
        `parallel/test-${String(index).padStart(4, "0")}.js`,
        index % 2 === 0 ? "passed" : "failed",
    ),
);

describe("snapshot views", () => {
    it("states when the snapshot was prepared and when the run was measured", async () => {
        let html = await render(snapshot([run()]), "#/");
        assert.match(html, /Snapshot prepared/);
        assert.match(html, /2026-12-04 00:00:00 UTC/);
        assert.match(html, /2026-11-27 12:00:00 UTC/);
        assert.match(html, /stay in the local dashboard/);
    });

    it("never renders more than one page of test rows and keeps the full denominator", async () => {
        let data = snapshot([run({ behavior: MANY })]);
        let first = await render(data, "#/");
        assert.equal(count(first, "/test?id="), 250);
        assert.match(first, /Showing 1–250 of 600 test files/);
        let last = await render(data, "#/runs/run-1?page=3");
        assert.equal(count(last, "/test?id="), 100);
        assert.match(last, /Showing 501–600 of 600 test files/);
    });

    it("applies status and module filters from the hash", async () => {
        let data = snapshot([
            run({
                behavior: [
                    behavior("parallel/test-a.js", "passed"),
                    behavior("parallel/test-b.js", "failed", "failed"),
                    behavior("parallel/test-c.js", "failed", "passed", "fs"),
                ],
            }),
        ]);
        let control = await render(data, "#/?status=control");
        assert.match(control, /Showing 1–1 of 1 test files/);
        assert.match(control, /test-b\.js/);
        let failing = await render(data, "#/?module=fs&status=not-passed");
        assert.match(failing, /test-c\.js/);
        assert.doesNotMatch(failing, /test-a\.js|test-b\.js/);
    });

    it("drills into a test with its pinned upstream source and says what is withheld", async () => {
        let current = run({ behavior: [behavior("parallel/test-a.js", "crashed")] });
        let earlier = run({
            id: "run-0",
            startedAt: "2026-11-20T12:00:00.000Z",
            finishedAt: "2026-11-20T12:01:00.000Z",
            behavior: [behavior("parallel/test-a.js", "passed")],
        });
        let html = await render(
            snapshot([current, earlier]),
            "#/runs/run-1/test?id=parallel%2Ftest-a.js",
        );
        assert.match(
            html,
            new RegExp(`https://github.com/nodejs/node/blob/${REVISION}/test/parallel/test-a.js`),
        );
        assert.match(html, /not published/);
        assert.doesNotMatch(html, /No output|Complete<\/dd>/);
        assert.match(html, /#\/runs\/run-0\/test\?id=parallel%2Ftest-a\.js/);
    });

    it("gives honest states for unknown runs, unknown tests, and inventory runs used as behavior", async () => {
        let data = snapshot([
            run(),
            run({ id: "inv-1", kind: "inventory", behavior: [], inventory: [entry("Buffer")] }),
        ]);
        let missingRun = await render(data, "#/runs/missing");
        assert.match(missingRun, /Run not found/);
        assert.match(missingRun, /No run with ID “missing” is in this snapshot/);
        assert.doesNotMatch(missingRun, /<table/);
        for (let hash of [
            "#/runs/run-1/test?id=parallel%2Ftest-nope.js",
            "#/runs/run-1/test",
            "#/runs/inv-1/test?id=parallel%2Ftest-buffer.js",
        ]) {
            assert.match(await render(data, hash), /Test file not found/, hash);
        }
        assert.match(await render(data, "#/elsewhere"), /Page not found/);
    });

    it("keeps interrupted runs incomplete and out of comparisons", async () => {
        let interrupted = run({
            state: "interrupted",
            finishedAt: null,
            selection: { total: 5179, selected: 3 },
        });
        let html = await render(
            snapshot([interrupted, run({ id: "run-0", startedAt: "2026-11-20T12:00:00.000Z" })]),
            "#/",
        );
        assert.match(html, /Collection was interrupted/);
        assert.match(html, /2 of 3 selected files have no result/);
        assert.match(html, /Not compared: only complete runs are compared/);
    });

    it("explains an empty snapshot instead of showing empty tables", async () => {
        for (let hash of ["#/", "#/inventory", "#/runs", "#/compare"]) {
            let html = await render(snapshot([]), hash);
            assert.doesNotMatch(html, /<table/, hash);
        }
        assert.match(
            await render(snapshot([]), "#/"),
            /No behavior run is published in this snapshot/,
        );
    });

    it("compares only runs with the same conditions fingerprint", async () => {
        let baseline = run({ id: "run-0", startedAt: "2026-11-20T12:00:00.000Z" });
        let different = run({ comparisonKey: "b".repeat(64) });
        let refused = await render(
            snapshot([different, baseline]),
            "#/compare?current=run-1&previous=run-0",
        );
        assert.match(refused, /These runs are not comparable/);
        assert.doesNotMatch(refused, /Regressions \(/);
        let regressed = run({ behavior: [behavior("parallel/test-buffer.js", "failed")] });
        let compared = await render(
            snapshot([regressed, baseline]),
            "#/compare?current=run-1&previous=run-0",
        );
        assert.match(compared, /Regressions \(1\)/);
        assert.match(
            await render(snapshot([regressed]), "#/compare?current=run-1&previous=gone"),
            /No run with ID “gone”/,
        );
    });

    it("lists inventory entries without inventing inspection error text", async () => {
        let inventory = run({
            id: "inv-1",
            kind: "inventory",
            behavior: [],
            inventory: [
                entry("Buffer"),
                entry("transcode", "missing"),
                entry("kMaxLength", "error"),
            ],
        });
        let html = await render(snapshot([inventory]), "#/inventory?status=problems");
        assert.match(html, /Showing 1–2 of 2 entries/);
        assert.doesNotMatch(html, /<th scope="col">Error<\/th>/);
    });
});
