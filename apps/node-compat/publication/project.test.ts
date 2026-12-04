import * as assert from "remix/assert";
import { it } from "remix/test";

import { behavior, report } from "../test/fixtures.ts";
import { projectSnapshot } from "./project.ts";
import { validateSnapshot } from "./validate.ts";

function privateReport() {
    let run = report({
        id: "run-1",
        suite: {
            version: "26.12.1",
            revision: "a".repeat(40),
            source: "private-sentinel",
            scope: "NODE_TEST_KNOWN_GLOBALS=0 private-sentinel",
        },
        selection: { filter: "private-sentinel", selected: 1, total: 5179 },
        behavior: [behavior("parallel/test-buffer.js", "failed")],
        error: "private-sentinel",
    });
    for (let runtime of Object.values(run.runtimes)) {
        runtime.sha256 = "b".repeat(64);
        runtime.executable = "/Users/private-sentinel/runtime";
        runtime.arguments = ["--private-sentinel"];
    }
    for (let execution of [run.behavior[0]!.node, run.behavior[0]!.bento]) {
        execution.command = ["/Users/private-sentinel/runtime"];
        execution.stdout = "private-sentinel";
        execution.stderr = "private-sentinel";
        execution.reason = "private-sentinel";
    }
    return run;
}

it("publishes outcomes without copying private diagnostics or unknown fields", () => {
    let input = privateReport();
    Object.assign(input, { token: "private-sentinel" });
    let snapshot = projectSnapshot([input], "2026-12-04T00:00:00.000Z");
    let serialized = JSON.stringify(snapshot);
    assert.doesNotMatch(
        serialized,
        /private-sentinel|\/Users\/|stdout|stderr|executable|arguments|command/,
    );
    assert.equal(snapshot.runs[0]!.counts.failed, 1);
    assert.equal(snapshot.runs[0]!.selection.total, 5179);
    assert.equal(snapshot.runs[0]!.globalsNormalized, true);
    assert.equal(validateSnapshot(JSON.parse(serialized)).runs.length, 1);
    assert.equal(input.behavior[0]!.bento.stderr, "private-sentinel");
});

it("retains comparison boundaries without publishing the private launch settings", () => {
    let first = privateReport();
    let changed = privateReport();
    changed.runtimes.bento.arguments.push("--different-permission");
    let newerBinary = privateReport();
    newerBinary.runtimes.bento.sha256 = "c".repeat(64);
    let [a, b, c] = [first, changed, newerBinary].map(
        run => projectSnapshot([run], "2026-12-04T00:00:00.000Z").runs[0]!,
    );
    assert.notEqual(a.comparisonKey, b.comparisonKey);
    assert.equal(a.comparisonKey, c.comparisonKey);
});

it("keeps a failed Node control out of Bento passes and preserves unrecorded cases", () => {
    let input = privateReport();
    input.state = "interrupted";
    input.selection.selected = 3;
    input.behavior = [behavior("parallel/test-buffer.js", "passed", "failed")];
    let run = projectSnapshot([input], "2026-12-04T00:00:00.000Z").runs[0]!;
    assert.equal(run.counts.passed, 0);
    assert.equal(run.counts.baselineFailed, 1);
    assert.equal(run.counts.notRun, 2);
    assert.equal(run.state, "interrupted");
});

it("rejects private fields injected into a public snapshot and unsafe test identities", () => {
    let snapshot = projectSnapshot([privateReport()], "2026-12-04T00:00:00.000Z");
    Object.assign(snapshot.runs[0]!.behavior[0]!.bento, { stderr: "private-sentinel" });
    assert.throws(() => validateSnapshot(snapshot));
    let input = privateReport();
    input.behavior[0]!.id = "/Users/private-sentinel/test.js";
    assert.throws(() => projectSnapshot([input], "2026-12-04T00:00:00.000Z"));
});

it("retains inspection errors without publishing their diagnostic text", () => {
    let input = privateReport();
    input.kind = "inventory";
    input.behavior = [];
    input.inventory = [
        {
            module: "node:ffi",
            name: "dlopen",
            node: "function",
            bento: null,
            status: "error",
            error: "/Users/private-sentinel/source.js",
        },
    ];
    let snapshot = projectSnapshot([input], "2026-12-04T00:00:00.000Z");
    assert.equal(snapshot.runs[0]!.counts.inspectionErrors, 1);
    assert.equal(snapshot.runs[0]!.counts.missing, 0);
    assert.doesNotMatch(JSON.stringify(snapshot), /private-sentinel/);
});

it("rejects fabricated totals, false completion, and non-string statuses", () => {
    let counts = projectSnapshot([privateReport()], "2026-12-04T00:00:00.000Z");
    counts.runs[0]!.counts.passed = 1;
    assert.throws(() => validateSnapshot(counts));

    let complete = projectSnapshot([privateReport()], "2026-12-04T00:00:00.000Z");
    complete.runs[0]!.selection.selected = 2;
    complete.runs[0]!.counts.notRun = 1;
    assert.throws(() => validateSnapshot(complete));

    let status = projectSnapshot([privateReport()], "2026-12-04T00:00:00.000Z");
    Object.assign(status.runs[0]!.behavior[0]!.bento, { status: ["failed"] });
    assert.throws(() => validateSnapshot(status));
});

it("rejects path-like behavior module labels", () => {
    for (let module of ["file:/Users/alice/secret", "/Users/alice/secret", "C:\\Users\\alice"]) {
        let input = privateReport();
        input.behavior[0]!.module = module;
        assert.throws(() => projectSnapshot([input], "2026-12-04T00:00:00.000Z"));
    }
});
