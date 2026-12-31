import test from "node:test";
import assert from "node:assert/strict";
import { area, syntheticPath, diff } from "./targets.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("route generated paths and reject partial prefixes", () => {
  for (const key of ["mobile", "database", "server", "shared", "automation", "other"]) {
    const path = syntheticPath(key, "Örnek");
    assert.equal(area(path), key);
    assert.equal(area("docs/" + path), "other");
  }
  assert.throws(() => diff("HEAD"));
});
test("missing and failed assertions must block a green baseline", () => {
  const dir = mkdtempSync(join(tmpdir(), "tb-verify-"));
  try {
    for (const status of ["missing", "failed", "passed"]) {
      const suite = "sample.test.ts";
      const file = join(dir, "testbench-ai.json");
      writeFileSync(
        file,
        JSON.stringify({
          state: "generated",
          sha: "abc",
          cases: [{ suite, title: "ai" }],
          scenario: { suite: "none" },
          noLinkedSuite: [],
        }),
      );
      writeFileSync(
        join(dir, "jest.json"),
        JSON.stringify({
          success: true,
          testResults: [
            {
              name: join(process.cwd(), suite),
              assertionResults: status === "missing" ? [] : [{ title: "ai", status }],
            },
          ],
        }),
      );
      const result = spawnSync(process.execPath, [".github/testbench/verify-ai.mjs"], {
        env: { GITHUB_SHA: "abc", RUNNER_TEMP: dir },
      });
      assert.equal(result.status === 0, status === "passed");
      assert.equal(JSON.parse(readFileSync(file)).state, status === "passed" ? "passed" : "failed");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
