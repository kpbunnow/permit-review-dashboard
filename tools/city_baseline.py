"""Paired local SQL audit for the separate no-Git developer kit.

Offline unless --live is explicit. Use the same fixed query registry, typed
requests, profile checks and baseline format as sql_dev audit.
"""
import argparse
import datetime as dt
import getpass
import hashlib
from pathlib import Path
import sys
import tempfile

import sql_dev as dev


def stamp():
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def fingerprint(root):
    folder, commit = dev.current(root)
    # A fresh no-Git kit identifies itself as "bundled". Pin it by its
    # verified contents too, so two different kits cannot be paired.
    dev.verify(folder)
    digest = hashlib.sha256((folder / "CONTENTS.json").read_bytes()).hexdigest()
    return commit, digest


def summarize(audit):
    """Only registry keys, hashes, aggregate counts and timings can leave."""
    facts = {}
    for entry in audit["queries"]:
        run = entry.get("run", {})
        fields = dev.PROFILE_PHASES + ("total_ms", "bytes", "rows")
        measured = run.get("ok") and all(type(run.get(k)) is int and run[k] >= 0 for k in fields)
        item = {"sha256": entry["query_sha256"], "warnings": len(entry["warnings"]),
                "problems": len(entry["problems"])}
        if measured:
            item.update({k: run[k] for k in fields})
            item["largest_phase"] = max(dev.PROFILE_PHASES, key=run.get)
        item["state"] = ("failed" if entry["problems"] else "measured" if measured else
                         "unprofiled" if "compile" in entry else "skipped")
        facts[entry["report"]] = item
    return {"queries": facts, **{key: [item["report"] for item in audit["performance"][key]]
                                for key in ("slowest_sql", "slowest_total")}}


ISSUED = ("issued", "issued_contacts", "issued_inspections")


def collect(root, output, params=(), issued_only=False):
    commit, digest = fingerprint(root)
    started = stamp()
    result = {"format": "city-sql-timings-v1", "started": started, "commit": commit,
              "manifest_sha256": digest, "paired": False}
    result["scope"] = "issued" if issued_only else "registry"
    expected = None
    candidate = output / "first-profile.json"
    for phase in ("first", "repeat"):
        if fingerprint(root) != (commit, digest) or stamp()[:10] != started[:10]:
            raise dev.DevError("The day or candidate changed. Start a new pair.")
        print("Running the %s pass. Leave this window open." % phase, flush=True)
        audit = dev.run_audit(live=True, params=params, only=ISSUED if issued_only else (),
                              baseline=candidate if expected else None, root=root)
        if (audit.get("commit") != commit or fingerprint(root) != (commit, digest)
                or stamp()[:10] != started[:10]):
            raise dev.DevError("The day or candidate changed. Start a new pair.")
        # A rejected parameter or worker failure can return only a problem.
        # Never copy that message or the local permit into a timing summary.
        if "queries" not in audit or "performance" not in audit:
            raise dev.DevError("Audit preflight or execution failed. Check the kit and any local permit, then retry.")
        dev.write_report(output / (phase + ".json"), audit)
        stats = result[phase] = summarize(audit)
        stats["finished"] = stamp()
        result["version"] = audit["version"]
        profiles = dev.baseline_of(audit)
        measured = profiles["queries"]
        skipped = {k for k, q in stats["queries"].items() if q["state"] == "skipped"}
        result["excluded"] = sorted(skipped)
        keys = {k: q["query_sha256"] for k, q in measured.items()}
        if (not audit["ok"] or not audit["sql_executed"] or not measured
                or skipped != (set() if params or issued_only else {"inspections"})
                or (issued_only and set(keys) != set(ISSUED))
                or any(q["state"] not in ("measured", "skipped") for q in stats["queries"].values())
                or not all(dev.valid_baseline_query(q) for q in measured.values())
                or (expected is not None and keys != expected)):
            break
        if phase == "first":
            dev.write_report(candidate, profiles, dev.BASELINE_FORMAT)
            expected = keys
        else:
            candidate.rename(output / "baseline.json")
            result["paired"] = True
    dev.write_report(output / "TIMINGS.json", result, result["format"])
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Run two SQL passes on an authorized PC")
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--issued-only", action="store_true", help="Only the three Issued Permits queries")
    scope.add_argument("--include-record", action="store_true", help="Prompt locally for a permit for inspection details")
    args = parser.parse_args(argv)
    try:
        if not args.live:
            audit = dev.run_audit(only=ISSUED if args.issued_only else ())
            if "queries" not in audit:
                raise dev.DevError("Offline preflight failed. Check the extracted kit and retry.")
            print("Offline checks only. SQL executed: no. Queries checked: %d" % len(audit["queries"]))
            return 0 if audit["ok"] else 1
        if sys.version_info < (3, 14) or sys.platform != "win32":
            raise dev.DevError("Use Windows with Python 3.14 or newer on the authorized workstation.")
        params = []
        if args.include_record:
            record = getpass.getpass("Local test permit (hidden): ").strip()
            if not record:
                raise dev.DevError("No permit entered. Run without --include-record to skip this query.")
            params.append("inspections:record=" + record)
        runs = dev.ROOT / ".sql-dev"
        runs.mkdir(exist_ok=True)
        folder = Path(tempfile.mkdtemp(dir=runs, prefix="timing-" + stamp()[:10] + "-"))
        print("Local results folder: .sql-dev/" + folder.name)
        result = collect(dev.ROOT, folder, params, args.issued_only)
        if not result["paired"]:
            print("No paired baseline. Check the failed or skipped queries in the local audit files.")
            return 1
        print("Saved baseline.json. Review TIMINGS.json before sharing only that file.")
        if result["excluded"]:
            print("Excluded: inspections (single permit, no local record supplied).")
        return 0
    except dev.DevError as exc:
        print(str(exc))
    except (OSError, EOFError):
        print("Check that the extracted kit folder is writable and the terminal is available.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
