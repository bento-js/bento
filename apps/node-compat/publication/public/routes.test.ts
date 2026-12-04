import * as assert from "remix/assert";
import { describe, it } from "remix/test";

import { CASE_FILTERS } from "#app/ui/behavior/results.ts";
import { readQuery } from "#app/ui/query.ts";

import { compareHref, formHref, readRoute, runHref, testHref } from "./routes.ts";

describe("hash routes", () => {
    it("opens the latest behavior run for the bare page and an empty hash", () => {
        for (let hash of ["", "#", "#/"]) assert.equal(readRoute(hash).name, "behavior");
    });

    it("keeps the current view when the hash is an in-page anchor such as the skip link", () => {
        let current = readRoute("#/runs/run-1?status=failed");
        assert.equal(readRoute("#main", current), current);
        assert.equal(readRoute("#main").name, "behavior");
    });

    it("round-trips run and test links, including test paths with slashes", () => {
        let route = readRoute(
            testHref("2026-11-27T18-14-37-440Z-behavior-498f73", "parallel/test-buffer-alloc.js"),
        );
        assert.deepEqual(route, {
            name: "test",
            runId: "2026-11-27T18-14-37-440Z-behavior-498f73",
            testId: "parallel/test-buffer-alloc.js",
        });
        let run = readRoute(runHref("run-1"));
        assert.equal(run.name, "run");
        assert.equal(run.name === "run" ? run.runId : null, "run-1");
    });

    it("reads filters from the hash query with the shared query rules", () => {
        let route = readRoute("#/runs/run-1?module=buffer&status=bogus&q=%20alloc%20&page=-2");
        assert.equal(route.name, "run");
        if (route.name !== "run") return;
        assert.deepEqual(readQuery(route.url, CASE_FILTERS), {
            module: "buffer",
            status: "",
            q: "alloc",
            page: 1,
        });
    });

    it("reads both sides of a comparison and tolerates missing ones", () => {
        let route = readRoute(compareHref("run-2", "run-1"));
        assert.equal(route.name, "compare");
        if (route.name !== "compare") return;
        assert.deepEqual([route.current, route.previous], ["run-2", "run-1"]);
        let partial = readRoute("#/compare?current=run-2");
        assert.equal(partial.name === "compare" ? partial.previous : "unexpected", null);
    });

    it("treats unknown, malformed, and host-like paths as not found instead of throwing", () => {
        for (let hash of [
            "#/nope",
            "#/runs/a/b/c",
            "#/runs/%E0%A4%A",
            "#//evil.example/runs",
            "#/inventory/x",
        ]) {
            assert.equal(readRoute(hash).name, "not-found", hash);
        }
        assert.equal(readRoute("#/runs/").name, "history");
    });
});

describe("filter form submissions", () => {
    it("moves GET form fields into the hash query, dropping empty fields and the page", () => {
        let href = formHref("#/runs/run-1", [
            ["module", ""],
            ["status", "failed"],
            ["q", "alloc"],
        ]);
        assert.equal(href, "#/runs/run-1?status=failed&q=alloc");
        assert.equal(readRoute(href!).name, "run");
    });

    it("clears every filter when all fields are empty", () => {
        assert.equal(
            formHref("#/", [
                ["module", ""],
                ["status", ""],
                ["q", ""],
            ]),
            "#/",
        );
    });

    it("leaves forms that do not target a hash route to the browser", () => {
        assert.equal(formHref("https://example.com/search", [["q", "x"]]), null);
        assert.equal(formHref("", [["q", "x"]]), null);
    });
});
