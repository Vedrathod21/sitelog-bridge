"""
SITELOG BRIDGE command-line interface for demo & field use.
"""

from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

from .service import SiteLogService
from .models import DEFAULT_COST_CODES, DEFAULT_WORKERS


SAMPLE_PAPER_LOG = """
DAILY SITE LOG
Project: Downtown Commercial Tower  Job# PRJ-2026-014
Date: 12/26/2026
Weather: Clear / Sunny  62F
Superintendent: James Rivera

Work Performed:
Continued formwork on Level 3. Placed reinforcing steel for columns C12-C18.
Electrical rough-in started on Level 2 mechanical room.

Crew Hours:
James Rivera     8.0   01-100
Maria Santos     8.0   03-100
Omar Khan        6.0  2.0OT  03-200
Lisa Chen        8.0   26-000
Derek Brooks     8.0   03-300

Delays: Concrete truck delayed 45 min due to traffic.
Safety: Toolbox talk completed. No incidents.
"""


def cmd_demo(args):
    print("=" * 60)
    print("  SITELOG BRIDGE  ·  Cloud Dynasty")
    print("  Paper → Digital → Payroll/Cost-Code Ready")
    print("  Beyond Boundaries. Beyond Time.")
    print("=" * 60)
    print()

    svc = SiteLogService(storage_dir=Path(args.out) if args.out else Path("./demo_output"))

    print("[1] Ingesting simulated paper log (OCR text)...")
    log = svc.ingest_paper_text(
        SAMPLE_PAPER_LOG,
        project_id="PRJ-2026-014",
        project_name="Downtown Commercial Tower",
        log_date=date(2026, 12, 26),
    )
    print(f"    Log ID      : {log.log_id}")
    print(f"    Project     : {log.project_name}")
    print(f"    Date        : {log.log_date}")
    print(f"    Weather     : {log.weather}")
    print(f"    Super       : {log.superintendent}")
    print(f"    Entries     : {len(log.entries)}")
    print(f"    Total Hours : {log.total_crew_hours()}")
    print()

    print("[2] Extracted time entries:")
    for e in log.entries:
        print(f"    · {e.employee_name:16} {e.employee_id:6}  "
              f"{e.cost_code:8}  R={e.hours_regular:4.1f} OT={e.hours_ot:4.1f}  "
              f"→ {e.total_hours():.1f}h  [{e.source}]")
    print()

    print("[3] Validation...")
    issues = svc.validate(log)
    if issues:
        for i in issues:
            print(f"    ⚠ {i}")
    else:
        print("    ✓ All entries valid for payroll export")
    print()

    print("[4] Approving as Superintendent...")
    svc.approve(log, approved_by="James Rivera")
    print(f"    Status → {log.status.value}")
    print()

    print("[5] Exporting same-day payroll / job-cost bundle...")
    paths = svc.export(log)
    for kind, p in paths.items():
        print(f"    {kind:12} → {p}")
    print()

    print("[6] Summary file content:")
    print("-" * 40)
    print(paths["summary"].read_text())
    print("-" * 40)
    print()
    print("DEMO COMPLETE — files ready for office / payroll systems.")
    return 0


def cmd_list_codes(args):
    print("Default Cost Codes (CSI-inspired sample set):")
    for c in DEFAULT_COST_CODES:
        print(f"  {c.code:8}  {c.description}")
    return 0


def cmd_list_workers(args):
    print("Default Workers (demo crew):")
    for w in DEFAULT_WORKERS:
        print(f"  {w.employee_id:6}  {w.name:20}  {w.classification or ''}")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="sitelog",
        description="SITELOG BRIDGE — Cloud Dynasty field reporting bridge",
    )
    sub = parser.add_subparsers(dest="command")

    p_demo = sub.add_parser("demo", help="Run full paper→digital→export demo")
    p_demo.add_argument("--out", default="./demo_output", help="Output directory")
    p_demo.set_defaults(func=cmd_demo)

    p_codes = sub.add_parser("codes", help="List sample cost codes")
    p_codes.set_defaults(func=cmd_list_codes)

    p_workers = sub.add_parser("workers", help="List sample workers")
    p_workers.set_defaults(func=cmd_list_workers)

    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 1
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())