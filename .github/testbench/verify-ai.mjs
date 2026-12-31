import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { resolve, relative } from "node:path";

const tmp = process.env.RUNNER_TEMP;
const dest = resolve(tmp, "testbench-ai.json");
const ai = JSON.parse(readFileSync(dest, "utf8"));
assert.equal(ai.state, "generated");
assert.equal(ai.sha, process.env.GITHUB_SHA);
const jest = JSON.parse(readFileSync(resolve(tmp, "jest.json"), "utf8"));
const { suite, timezone } = ai.scenario;
const suites = new Map(jest.testResults.map((t) => [t.name, t.assertionResults]));
try {
  for (const c of ai.cases) {
    if (c.suite) c.status = suites.get(resolve(c.suite))?.find((t) => t.title === c.title)?.status ?? "missing";
  }
  if (ai.coverage) {
    const expected = ai.coverage.targets.filter((t) => t.symbols).map((t) => t.file);
    assert.deepEqual(
      ai.cases.filter((t) => t.level).map((t) => t.target),
      expected,
      "Missing AI gap cases",
    );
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
  assert(ai.cases.length && ai.cases.every((t) => t.status === "passed"), "Missing or failed AI scenario");
  ai.state = "passed";
} finally {
  if (ai.state !== "passed") ai.state = "failed";
  ai.applicationCases = ai.cases.filter((c) => c.suite).length;
  ai.newJestCases = ai.cases.filter((c) => c.title).length;
  const gaps = ai.cases.filter((c) => c.level);
  ai.gapSummary = Object.fromEntries(
    ["behavior", "translation", "widget-jsx", "resource", "module"].map((level) => [
      level,
      gaps.filter((c) => c.level === level && c.status === "passed").length,
    ]),
  );
  ai.needsFlow = gaps.filter((c) => c.status !== "passed" || c.level !== "behavior").map((c) => c.target);
  writeFileSync(dest, JSON.stringify(ai, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      "## Testbench AI · " +
        ai.state +
        (ai.selection === "exploratory" ? "\n\nDoğrudan bağlantı yok. AI keşif amaçlı bir ekran seçti." : "") +
        "\n\nYeni Jest testleri · " +
        ai.newJestCases +
        "\n\nSaat dilimi dahil uygulama senaryoları · " +
        ai.applicationCases +
        "\n\nDenetleyici senaryoları · " +
        (ai.cases.length - ai.applicationCases) +
        "\n\nYeni kontroller · " +
        ai.gapSummary.behavior +
        " davranış, " +
        ai.gapSummary.translation +
        " çeviri, " +
        ai.gapSummary["widget-jsx"] +
        " widget görünümü, " +
        ai.gapSummary.resource +
        " kaynak, " +
        ai.gapSummary.module +
        " modül yükleme" +
        "\n\nDoğrudan Jest bağlantısı bulunmayan dosya · " +
        ai.noLinkedSuite.length +
        "\n\n" +
        (ai.applicationCases ? "" : "Bu değişiklik için uygulama davranışı doğrulanmadı. ") +
        "Girdiler, kapsam ve sonuçlar testbench-ai.json içinde.\n",
    );
}
