"""Apply the SupplyLens dependency-scan severity gate to OSV-Scanner output."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SUMMARY_PATTERN = re.compile(
    r"\\((?P<critical>\\d+) Critical, (?P<high>\\d+) High, "
    r"(?P<medium>\\d+) Medium, (?P<low>\\d+) Low, "
    r"(?P<unknown>\\d+) Unknown\\)"
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", required=True, type=Path)
    parser.add_argument("--scanner-exit-code", required=True, type=int)
    args = parser.parse_args()

    report = args.report.read_text(encoding="utf-8")
    match = SUMMARY_PATTERN.search(report)

    if args.scanner_exit_code == 0:
        if match:
            print(f"OSV-Scanner summary: {match.group(0)}")
        print("Dependency vulnerability gate passed: no findings reported.")
        return 0

    if args.scanner_exit_code != 1:
        print(
            f"::error::Unexpected OSV-Scanner exit code: {args.scanner_exit_code}",
            file=sys.stderr,
        )
        return 2

    if match is None:
        print(
            "::error::OSV-Scanner reported findings but its severity summary "
            "could not be parsed; failing closed.",
            file=sys.stderr,
        )
        return 2

    critical = int(match.group("critical"))
    high = int(match.group("high"))
    print(f"OSV-Scanner summary: {match.group(0)}")

    if critical or high:
        print(
            f"::error::Dependency vulnerability gate failed: "
            f"{critical} Critical and {high} High finding(s).",
            file=sys.stderr,
        )
        return 1

    print(
        "Dependency vulnerability gate passed: no High or Critical findings. "
        "Medium, Low and Unknown findings remain visible in the report."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
