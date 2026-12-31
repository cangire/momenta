import { execFileSync } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import { basename } from "node:path";

export function area(file) {
  if (file.startsWith("apps/mobile/src/")) return "mobile";
  if (file.startsWith("packages/shared/")) return "shared";
  if (file.startsWith("supabase/") && file.endsWith(".sql")) return "database";
  if (/^(supabase|share-worker|poll-worker|web-host)\//.test(file)) return "server";
  if (file.startsWith(".github/")) return "automation";
  return "other";
}

export function diff(base) {
  if (!/^[a-f0-9]{40}$/.test(base)) throw Error("Invalid base SHA");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const files = git("diff", "--name-only", "-z", base, "HEAD", "--").split("\0").filter(Boolean);
  const tests = git("ls-files", "-z", "apps/mobile/src")
    .split("\0")
    .filter((f) => /\.test\.tsx?$/.test(f) && lstatSync(f).isFile());
  const imports = new Map();
  for (const test of tests) {
    const source = readFileSync(test, "utf8");
    for (const [, key] of source.matchAll(/from\s*["']@\/([^"']+)["']/g)) {
      const list = imports.get(key) ?? [];
      list.push(test);
      imports.set(key, list);
    }
  }
  const linked = [];
  for (const file of files) {
    const key = file.slice("apps/mobile/src/".length).replace(/\.tsx?$/, "");
    const suites = area(file) === "mobile" ? (imports.get(key) ?? []) : [];
    if (tests.includes(file)) suites.push(file);
    for (const suite of suites) linked.push({ file, suite });
  }
  linked.sort((a, b) => Number(a.file === a.suite) - Number(b.file === b.suite));
  // Supply a bounded excerpt of the actual diff. Never include environment files or arbitrary build output.
  const samples = [...new Set([...linked.map((x) => x.file), ...files])]
    .filter((f) => /\.(?:[cm]?[tj]sx?|sql|ya?ml|md|swift|kt|css)$/.test(f) && !/secret|token|credential|\.env/i.test(f))
    .slice(0, 8);
  const excerpts = samples.map((file) => {
    const patch = git("diff", "--no-ext-diff", "--no-textconv", "-U1", base, "HEAD", "--", ":(literal)" + file);
    return [
      file,
      patch
        .split("\n")
        .filter((l) => /^[+-][^+-]/.test(l) && !/password|secret|bearer|api.?key|token/i.test(l))
        .join("\n")
        .slice(0, 410),
    ];
  });
  // Rank existing user flows by changed feature names when no direct import is available.
  const terms = new Set(
    files
      .join("/")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4),
  );
  const rank = (f) =>
    basename(f)
      .split(".")[0]
      .split("-")
      .filter((t) => terms.has(t)).length;
  const screens = tests.filter((f) => f.includes("/__tests__/screens/")).sort((a, b) => rank(b) - rank(a));
  return { files, linked, excerpts, screens };
}

export function syntheticPath(group, seed) {
  const root = {
    mobile: "apps/mobile/src/",
    shared: "packages/shared/",
    database: "supabase/migrations/",
    server: "supabase/functions/",
    automation: ".github/workflows/",
    other: "docs/",
  }[group];
  return root + seed + "/" + basename(seed) + ({ database: ".sql", automation: ".yml", other: ".md" }[group] ?? ".ts");
}
