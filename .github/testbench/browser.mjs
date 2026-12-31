// Reuse the project's temporary database, logins, routes and isolated browser.
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const tmp = process.env.RUNNER_TEMP;
const ai = JSON.parse(readFileSync(resolve(tmp, "testbench-ai.json"), "utf8"));
const screens = ai.cases.filter((c) => c.level && c.kind === "screen");
const report = resolve(tmp, "testbench-browser.json");
if (!screens.length || !existsSync("e2e/sayfalar.test.mjs")) {
  const state = screens.length ? "missing_route_map" : "not_applicable";
  writeFileSync(report, JSON.stringify({ state, pending: screens.map((s) => s.target) }));
  if (screens.length) {
    console.log("::warning::Tarayıcı testleri için sayfa haritası yok. Bekleyen ekran sayısı " + screens.length);
    appendFileSync(process.env.GITHUB_OUTPUT, "pending=true\n");
  }
} else {
  const routes = readFileSync("e2e/sayfalar.test.mjs", "utf8").split("let env;")[0];
  assert(routes.includes("const UYE") && routes.includes("const YONETICI") && routes.includes("const ZIYARETCI"));
  const jobs = screens.map((c) => {
    const file = c.target.slice("apps/mobile/src/app/".length).replace(/\.tsx?$/, "");
    const key = file.startsWith("(app)/") ? file.slice(6) : "../" + file;
    const data = ai.coverage.batches[c.batch];
    return { key, file: c.target, width: 320 + data.month * 5, tablet: 768 + data.month * 12, input: data.sample };
  });
  const spec = "e2e/testbench-generated.test.mjs";
  const script = readFileSync("e2e/calistir.sh", "utf8");
  assert(script.includes("e2e/*.test.mjs"), "Browser runner changed");
  const template = readFileSync(new URL("./browser-fixtures.txt", import.meta.url), "utf8");
  writeFileSync(spec, routes + "\nconst jobs=" + JSON.stringify(jobs) + ";\n" + template, { flag: "wx" });
  writeFileSync("e2e/testbench-run.sh", script.replace("e2e/*.test.mjs", spec), { flag: "wx" });
  writeFileSync(report, JSON.stringify({ state: "pending", jobs }));
  appendFileSync(process.env.GITHUB_OUTPUT, "browser=true\n");
}
