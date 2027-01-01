"""Pick a provisioned simulator, without substituting a newer OS for the SE."""

import json
import re
import sys


def choose(devices, profile):
    family, os_major = {
        "ios": ("iPhone 17", 26),
        "ios-se": ("iPhone SE (3rd generation)", 18),
        "ipad": ("iPad (A16)", 26),
    }[profile]
    candidates = []
    for key, rows in devices.items():
        match = re.search(r"\.iOS-(\d+)-(\d+)(?:-(\d+))?$", key)
        if not match or int(match[1]) != os_major:
            continue
        for row in rows:
            if row["name"] == family and row["isAvailable"]:
                candidates.append((int(match[2]), int(match[3] or 0), key, row["udid"]))
    if not candidates:
        raise RuntimeError(f"{family} with iOS {os_major} unavailable")
    _, _, runtime, device_id = max(candidates)
    return {"name": family, "runtime": runtime, "udid": device_id}


if __name__ == "__main__":
    device = choose(json.load(sys.stdin)["devices"], sys.argv[1])
    with open("evidence/device.json", "w") as report:
        json.dump(device, report)
    print(device["udid"])
