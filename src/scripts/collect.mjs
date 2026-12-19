import { runDaily } from "../src/pipeline.mjs";
import { ISSUE_PATH, REPORTS_DIR } from "../src/store.mjs";

const args = new Set(process.argv.slice(2));
const quiet = args.has("--quiet");
const force = args.has("--force");
const log = quiet ? () => {} : (line) => console.log(line);

const started = Date.now();
try {
  const { issue, run } = await runDaily({
    trigger: "cli",
    log,
    force,
  });
  console.log(
    JSON.stringify(
      {
        ok: true,
        issue: ISSUE_PATH,
        date: issue.meta.date,
        edition: issue.meta.edition,
        stats: issue.meta.stats,
        nextRun: issue.schedule.nextRun,
        report: `${REPORTS_DIR}\\${issue.meta.date}.md`,
        runId: run.id,
        elapsedMs: Date.now() - started,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("COLLECT_FAILED", error.message);
  process.exitCode = 1;
}
