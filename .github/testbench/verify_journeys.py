"""Cross-check JUnit against every declared test and the loopback API log."""

import json
import xml.etree.ElementTree as ET
from pathlib import Path

required = {
    "notifications-retry": ["push-error", "push-muted", "push-restored"],
    "privacy-retry": ["private-error", "private", "public"],
    "content-toggle": ["hidden", "visible"],
    "email-verification": ["signup", "verify", "resend"],
    "reset-code": ["recover"],
    "age-blocked": ["login-underage"],
    "age-check": ["login-unknownage"],
    "onboarding": ["login-newprofile"],
    "group-retry": ["create-rejected", "create-retried"],
    "assistant": ["assistant-offline", "assistant-retried"],
    "edit-offline": ["profile-offline"],
    "bug-retry": ["feedback-offline", "feedback-ok"],
    "post-retry": ["post-offline"],
    "list-offline": ["list-offline"],
    "bulk-add": ["bulk-offline"],
    "privacy-settings": ["comments-followers", "comments-everyone"],
    "search": ["search-compass"],
    "discover": ["discover-1"],
    "missing-title": ["search-notitle"],
    "search-offline": ["search-offline"],
    **{
        "invite-" + code: ["join-" + code]
        for code in ["full", "expired", "broken", "limit", "valid"]
    },
}


def verify(folder):
    catalog = json.loads((folder / "flows/catalog.json").read_text())
    catalog["Momenta native group journey"] = dict(
        suite="results", kind="interaction", route="group/[id]"
    )
    events = json.loads((folder / "events.json").read_text())
    outcomes = {}
    for suite in ["guest", "member", "results"]:
        source = folder / (suite + ".xml")
        if not source.exists():
            continue
        for node in ET.parse(source).iter("testcase"):
            name = node.get("name")
            if (
                name in outcomes
                or name not in catalog
                or catalog[name]["suite"] != suite
            ):
                raise ValueError("Unexpected result " + name)
            outcomes[name] = node.get("status", "UNKNOWN")
    rows = []
    for name, c in catalog.items():
        result = outcomes.get(name, "MISSING")
        remaining = iter(events)
        if result == "SUCCESS" and any(
            e not in remaining for e in required.get(name, [])
        ):
            result = "MISSING_API_EVIDENCE"
        rows.append(dict(name=name, route=c["route"], kind=c["kind"], status=result))
    (folder / "journeys.json").write_text(json.dumps(rows, indent=2))
    failures = [r for r in rows if r["status"] != "SUCCESS"]
    print(f"{len(rows)-len(failures)}/{len(rows)} verified")
    for r in failures:
        print(r["name"], r["status"])
    return not failures


if __name__ == "__main__":
    raise SystemExit(0 if verify(Path("evidence")) else 1)
