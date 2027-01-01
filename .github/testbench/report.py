"""Publish only case metadata from ephemeral CI runs, never raw Jest output."""
import json
import os
import sys
from collections import Counter
from pathlib import Path


def cases(suite, raw):
    if suite == "multiuser":
        return [
            {"name": title.split(" · ", 1)[0] if not passed else title,
             "status": "passed" if passed else "failed"}
            for passed, title in raw
        ]
    return [
        {"file": Path(group["name"]).relative_to(Path.cwd()).as_posix(),
         "name": test["fullName"], "status": test["status"],
         "duration_ms": test.get("duration")}
        for group in raw["testResults"] for test in group["assertionResults"]
    ]


if __name__ == "__main__":
    suite, source = sys.argv[1:]
    rows = cases(suite, json.loads(Path(source).read_text()))
    if not rows:
        sys.exit("No cases recorded")
    counts = dict(Counter(row["status"] for row in rows))
    report = {
        "suite": suite, "commit": os.environ["GITHUB_SHA"],
        "run": os.environ["GITHUB_RUN_ID"], "attempt": os.environ["GITHUB_RUN_ATTEMPT"],
        "counts": counts, "tests": rows,
    }
    Path("cases.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        print(f"### {suite} · {len(rows)} tests", file=summary)
        print(" · ".join(f"{k} {v}" for k, v in counts.items()), file=summary)
