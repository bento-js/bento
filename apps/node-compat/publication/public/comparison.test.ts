import * as assert from "remix/assert";
import { describe, it } from "remix/test";

import { comparePrevious, compareRuns } from "./comparison.ts";
import { behavior, run } from "./fixtures.ts";

describe("public comparisons", () => {
    it("matches tests by identity and allows a different Bento build", () => {
        let previous = run({
            id: "before",
            behavior: [
                behavior("parallel/test-a.js", "passed"),
                behavior("parallel/test-b.js", "failed"),
            ],
        });
        let current = run({
            id: "after",
            bento: { version: "0.2.0", sha256: "3".repeat(64) },
            behavior: [
                behavior("parallel/test-b.js", "passed"),
                behavior("parallel/test-a.js", "timeout"),
            ],
        });
        let changes = compareRuns(current, previous);
        assert.equal(changes.comparable, true);
        assert.deepEqual(
            changes.regressions.map(test => test.id),
            ["parallel/test-a.js"],
        );
        assert.deepEqual(
            changes.improvements.map(test => test.id),
            ["parallel/test-b.js"],
        );
    });

    it("refuses runs whose private conditions fingerprint differs, naming visible causes", () => {
        let previous = run();
        let reasons = [
            run({ comparisonKey: "b".repeat(64), suiteRevision: "c".repeat(40) }),
            run({ comparisonKey: "b".repeat(64), platform: "linux" }),
            run({ comparisonKey: "b".repeat(64), timeoutMs: 20000 }),
            run({ comparisonKey: "b".repeat(64) }),
        ].map(current => compareRuns(current, previous));
        assert.ok(reasons.every(result => !result.comparable && result.regressions.length === 0));
        assert.match(reasons[0]!.reason!, /corpus/);
        assert.match(reasons[1]!.reason!, /operating system/);
        assert.match(reasons[2]!.reason!, /deadline/);
        assert.match(reasons[3]!.reason!, /not published/);
    });

    it("refuses incomplete, inventory, and partially recorded runs even with an equal fingerprint", () => {
        let previous = run();
        for (let current of [
            run({ state: "interrupted", finishedAt: null }),
            run({ kind: "inventory", behavior: [] }),
            run({ selection: { total: 5179, selected: 2 } }),
            run({ behavior: [behavior("parallel/test-other.js", "passed")] }),
        ]) {
            assert.equal(compareRuns(current, previous).comparable, false);
        }
    });

    it("does not count a failed Node control in either run as a regression or improvement", () => {
        let changes = compareRuns(
            run({ behavior: [behavior("parallel/test-a.js", "failed", "failed")] }),
            run({ behavior: [behavior("parallel/test-a.js", "passed")] }),
        );
        assert.equal(changes.comparable, true);
        assert.equal(changes.regressions.length, 0);
        let recovered = compareRuns(
            run({ behavior: [behavior("parallel/test-a.js", "passed")] }),
            run({ behavior: [behavior("parallel/test-a.js", "failed", "crashed")] }),
        );
        assert.equal(recovered.improvements.length, 0);
    });
});

describe("previous run comparison", () => {
    let older = run({ id: "older", startedAt: "2026-11-25T12:00:00.000Z" });
    let other = run({
        id: "other",
        startedAt: "2026-11-26T12:00:00.000Z",
        comparisonKey: "b".repeat(64),
    });
    let previous = run({ id: "previous", startedAt: "2026-11-26T18:00:00.000Z" });
    let current = run({ id: "current", startedAt: "2026-11-27T12:00:00.000Z" });
    let later = run({ id: "later", startedAt: "2026-11-28T12:00:00.000Z" });

    it("uses the newest earlier complete run with the same fingerprint, whatever the snapshot order", () => {
        let result = comparePrevious([older, later, other, current, previous], current);
        assert.equal(result.kind, "compared");
        assert.equal(result.kind === "compared" ? result.previous.id : null, "previous");
    });

    it("reports an earlier same-fingerprint run whose recorded files differ as incomparable", () => {
        let changed = run({
            id: "changed",
            startedAt: "2026-11-26T18:00:00.000Z",
            behavior: [behavior("parallel/test-other.js", "passed")],
        });
        let result = comparePrevious([current, changed], current);
        assert.equal(result.kind, "incomparable");
    });

    it("explains when there is nothing to compare", () => {
        assert.equal(comparePrevious([current, other, later], current).kind, "none");
        let interrupted = run({ id: "interrupted", state: "interrupted", finishedAt: null });
        assert.equal(comparePrevious([interrupted, older], interrupted).kind, "incomplete");
    });
});
