// CI-only input generation. Keep assertions independent of the implementation under test.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const mobile = "apps/mobile/src/";
const out = process.env.RUNNER_TEMP;
const planPath = resolve(out, "testbench.json");
const reportPath = resolve(out, "jest.json");
const write = (plan) => writeFileSync(planPath, JSON.stringify(plan, null, 2));
const summary = (line) => {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n");
};

if (process.argv[2] === "generate") {
  const base = process.env.BASE_SHA;
  assert.match(base, /^[a-f0-9]{40}$/);
  const changed = execFileSync("git", ["diff", "--name-only", "-z", base, "HEAD", "--"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const plan = { base, sha: process.env.GITHUB_SHA, changed, generated: [], affectedTests: [] };
  const generatorChanged = changed.includes(".github/testbench/functional.mjs");
  const relevant = (re) => generatorChanged || changed.some((path) => re.test(path));
  function add(file, title, body) {
    assert(existsSync(mobile + file), "Test fixture missing: " + file);
    const name = "Testbench · " + title;
    appendFileSync(mobile + file, "\nit(" + JSON.stringify(name) + ", async () => {\n" + body + "\n});\n");
    plan.generated.push({ file: mobile + file, name });
  }
  if (relevant(/\/(search|search-filters|search-suggestions|content-types)(\.test)?\.tsx?$/)) {
    const file = "__tests__/screens/search.test.tsx";
    for (const input of [" ", "  ı  ", "\tİ\n", " ş "]) {
      add(
        file,
        "Kısa sorgu " + JSON.stringify(input),
        [
          "await render(<SearchScreen />);",
          "await search(" + JSON.stringify(input) + ");",
          'expect(mockDb.count("fn:search")).toBe(0);',
        ].join("\n"),
      );
    }
    for (const term of ["film", "iki kelime", "çağrı"]) {
      add(
        file,
        "Sorgu ve gizli tür · " + term,
        [
          'mockDb.respond("fn:search", {data:{results:[result("1","Visible"),result("2","Hidden","podcast")],people:[]}});',
          "await render(<SearchScreen />);",
          "await search(" + JSON.stringify("  " + term + "  ") + ");",
          'await waitFor(() => expect(screen.getByText("Visible")).toBeTruthy());',
          'expect(screen.queryByText("Hidden")).toBeNull();',
          'expect(mockDb.call("fn:search").first("invoke")).toMatchObject({body:{query:' +
            JSON.stringify(term) +
            "}});",
        ].join("\n"),
      );
    }
  }
  if (existsSync(mobile + "lib/fold.ts") && relevant(/\/(fold|search|i18n)(\.test)?\.tsx?$/)) {
    for (const [input, expected] of [
      ["IĞDIR", "igdir"],
      ["İzmir", "izmir"],
      ["Café", "cafe"],
      ["S\u0327", "s"],
      ["", ""],
    ]) {
      add(
        "lib/__tests__/fold.test.ts",
        "Arama eşlemesi · " + JSON.stringify(input),
        "expect(fold(" + JSON.stringify(input) + ")).toBe(" + JSON.stringify(expected) + ");",
      );
    }
  }
  if (existsSync(mobile + "lib/month-grid.ts") && relevant(/\/(month-grid|calendar|finished)(\.test)?\.tsx?$/)) {
    for (const year of [1900, 2000, 2024, 2025]) {
      for (const month of [0, 1, 11]) {
        const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
        add(
          "lib/__tests__/month-grid.test.ts",
          "Takvim · " + year + "-" + (month + 1),
          [
            "const grid = monthGrid(" + year + "," + month + ");",
            "expect(grid.every(row => row.length===7)).toBe(true);",
            "expect(grid.flat().indexOf(1)).toBe(" + offset + ");",
            "expect(grid.flat().filter(Boolean)).toEqual(Array.from({length:" + days + "},(_,i)=>i+1));",
          ].join("\n"),
        );
      }
    }
  }
  write(plan);
  summary("## Testbench · " + changed.length + " değişen dosya · " + plan.generated.length + " yeni sınama");
} else if (process.argv[2] === "verify") {
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const files = new Map(report.testResults.map((s) => [s.name, s.assertionResults]));
  for (const c of plan.generated) {
    c.status = files.get(resolve(c.file))?.find((t) => t.title === c.name)?.status ?? "missing";
  }
  const targets = plan.changed.filter((f) => f.startsWith(mobile) && /\.tsx?$/.test(f) && !f.includes("__tests__/"));
  const covered = new Set();
  for (const [name, tests] of files) {
    const text = readFileSync(name, "utf8");
    const related = targets.filter((f) => text.includes('"@/' + f.slice(mobile.length).replace(/\.tsx?$/, "") + '"'));
    if (!related.length && !plan.changed.includes(name.slice(process.cwd().length + 1))) continue;
    const passed = tests.filter((t) => t.status === "passed").map((t) => t.fullName);
    plan.affectedTests.push({ suite: name.slice(process.cwd().length + 1), related, passed });
    if (passed.length) for (const file of related) covered.add(file);
  }
  const aiPath = resolve(out, "testbench-ai.json");
  const ai = existsSync(aiPath) ? JSON.parse(readFileSync(aiPath, "utf8")) : null;
  if (ai?.coverage && ai.sha === plan.sha) {
    // Relative and alias imports are resolved before creating the transient suite.
    const missing = [];
    const removed = [];
    for (const t of ai.coverage.targets) {
      if (!targets.includes(t.file)) continue;
      if (t.kind === "removed") {
        removed.push(t.file);
        continue;
      }
      const generated = ai.cases.find((c) => c.level && c.target === t.file);
      const suite = generated?.suite ?? t.suite;
      const evidence = files.get(resolve(suite)) ?? [];
      if (!evidence.some((c) => c.status === "passed" && (!generated || c.title === generated.title)))
        missing.push(t.file);
    }
    plan.removed = removed;
    plan.noDirectImport = missing;
    plan.generatedCoverage = ai.cases
      .filter((c) => c.level)
      .map(({ level, target, title }) => ({ level, target, title }));
  } else plan.noDirectImport = targets.filter((f) => !covered.has(f));
  plan.passed = report.numPassedTests;
  plan.failed = report.numFailedTests;
  plan.skipped = report.numPendingTests;
  write(plan);
  summary("Jest · " + plan.passed + " geçti · " + plan.failed + " başarısız · " + plan.skipped + " atlandı");
  summary(
    "İlgili test dosyaları · " +
      plan.affectedTests.length +
      " · Doğrudan test bağlantısı bulunamayan mobil kaynaklar · " +
      plan.noDirectImport.length,
  );
  if (ai?.coverage && ai.sha === plan.sha) assert.deepEqual(plan.noDirectImport, [], "Missing executed mobile checks");
  assert(report.success && plan.passed > 0, "Jest failed or produced no passing tests");
  assert(
    plan.generated.every((c) => c.status === "passed"),
    "A generated case failed or was not executed",
  );
} else throw new Error("Specify generate or verify");
