import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { area, syntheticPath } from "./targets.mjs";

const tmp = process.env.RUNNER_TEMP;
const dest = resolve(tmp, "testbench-ai.json");
const ai = JSON.parse(readFileSync(dest, "utf8"));
assert.equal(ai.state, "generated");
assert.equal(ai.sha, process.env.GITHUB_SHA);
const jest = JSON.parse(readFileSync(resolve(tmp, "jest.json"), "utf8"));
const { suite, timezone, sample, boundary } = ai.scenario;
const suites = new Map(jest.testResults.map((t) => [t.name, t.assertionResults]));
try {
  for (const c of ai.cases) {
    if (c.suite) c.status = suites.get(resolve(c.suite))?.find((t) => t.title === c.title)?.status ?? "missing";
  }
  if (suite !== "none") {
    const original = suites.get(resolve(suite));
    assert(original?.length, "Missing baseline suite");
    const successful = original.filter((t) => t.status === "passed").map((t) => t.fullName);
    assert(successful.length > 0, "No successful baseline");
    const report = resolve(tmp, "ai-jest.json");
    const item = { kind: "Saat dilimi değişince aynı davranış", suite, timezone, status: "failed" };
    ai.cases.push(item);
    const run = spawnSync(
      "pnpm",
      [
        "--filter",
        "mobile",
        "exec",
        "jest",
        "--runInBand",
        "--json",
        "--outputFile=" + report,
        "--runTestsByPath",
        relative("apps/mobile", suite),
      ],
      { env: { ...process.env, TZ: timezone }, stdio: "inherit", timeout: 150000 },
    );
    assert.equal(run.status, 0, "AI timezone scenario failed");
    const rerun = JSON.parse(readFileSync(report, "utf8"));
    item.passed = rerun.testResults
      .find((r) => r.name === resolve(suite))
      ?.assertionResults.filter((t) => t.status === "passed")
      .map((t) => t.fullName);
    assert.deepEqual(item.passed?.sort(), successful.sort(), "Missing tests in AI scenario");
    item.status = "passed";
  }
  if (!ai.cases.length) {
    // No application fixture. Check routing with synthetic files in each affected area.
    // Report separately so this never implies a verified user flow.
    for (const group of new Set(ai.files.map(area))) {
      for (const seed of [sample, boundary]) {
        const file = syntheticPath(group, seed.replace(/[\/\\\x00]/g, "_"));
        assert.equal(area(file), group);
        assert.equal(area("docs/" + file), "other");
        ai.cases.push({
          kind: "Değişiklik yönlendirme",
          target: ".github/testbench/targets.mjs",
          data: { file, group },
          status: "passed",
        });
      }
    }
  }
  assert(ai.cases.length && ai.cases.every((t) => t.status === "passed"), "Missing or failed AI scenario");
  ai.state = "passed";
} finally {
  if (ai.state !== "passed") ai.state = "failed";
  ai.applicationCases = ai.cases.filter((c) => c.suite).length;
  writeFileSync(dest, JSON.stringify(ai, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      "## Testbench AI · " +
        ai.state +
        "\n\nUygulama senaryoları · " +
        ai.applicationCases +
        "\n\nDenetleyici senaryoları · " +
        (ai.cases.length - ai.applicationCases) +
        "\n\nDoğrudan Jest bağlantısı bulunmayan dosya · " +
        ai.noLinkedSuite.length +
        "\n\n" +
        (ai.applicationCases ? "" : "Bu değişiklik için uygulama davranışı doğrulanmadı. ") +
        "Girdiler, kapsam ve sonuçlar testbench-ai.json içinde.\n",
    );
}
