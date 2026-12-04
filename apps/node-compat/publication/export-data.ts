import { access, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { openStore } from "../data/store.ts";
import { projectSnapshot } from "./project.ts";

const APP_ROOT = path.resolve(import.meta.dirname, "..");

let { values } = parseArgs({
    options: {
        database: { type: "string", default: path.join(APP_ROOT, ".data/results.sqlite") },
        out: { type: "string", default: path.join(import.meta.dirname, "snapshot.json") },
    },
});
let database = path.resolve(values.database);
let destination = path.resolve(values.out);
if (database === destination)
    throw new Error("Snapshot output must not replace the source database.");
await access(database);
let store = await openStore(database);
try {
    let summaries = await store.list();
    if (summaries.length === 0)
        throw new Error("No measured runs to publish. Collect evidence first.");
    let reports = [];
    for (let summary of summaries) {
        let report = await store.get(summary.id);
        if (report === null) throw new Error(`Saved run ${summary.id} disappeared during export.`);
        reports.push(report);
    }
    let snapshot = projectSnapshot(reports);
    await mkdir(path.dirname(destination), { recursive: true });
    let temporary = `${destination}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { flag: "wx" });
    await rename(temporary, destination);
    console.log(
        `Exported ${snapshot.runs.length} public runs to ${destination}. Raw diagnostics and local paths were excluded.`,
    );
} finally {
    await store.close();
}
