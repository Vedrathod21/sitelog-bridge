"""
Export engine — produces payroll / cost-code ready structured files.
Supports common formats used by ADP, Paychex, QuickBooks, Sage, etc.
"""

from __future__ import annotations

import csv
import io
import json
from datetime import date
from pathlib import Path
from typing import List, Optional, Dict, Any

from .models import DailyLog, TimeEntry, EntryStatus


# Standard column sets used by many construction payroll / job-cost systems
PAYROLL_COLUMNS = [
    "EmployeeID",
    "EmployeeName",
    "WorkDate",
    "ProjectID",
    "ProjectName",
    "CostCode",
    "CostCodeDescription",
    "HoursRegular",
    "HoursOT",
    "HoursDT",
    "TotalHours",
    "PayType",
    "Classification",
    "Notes",
    "Status",
    "Source",
    "EntryID",
    "ApprovedBy",
]

JOBCOST_COLUMNS = [
    "ProjectID",
    "ProjectName",
    "CostCode",
    "CostCodeDescription",
    "WorkDate",
    "EmployeeID",
    "EmployeeName",
    "Hours",
    "PayType",
    "Classification",
]


def entries_to_payroll_rows(entries: List[TimeEntry]) -> List[Dict[str, Any]]:
    rows = []
    for e in entries:
        rows.append({
            "EmployeeID": e.employee_id,
            "EmployeeName": e.employee_name,
            "WorkDate": e.work_date.isoformat(),
            "ProjectID": e.project_id,
            "ProjectName": e.project_name,
            "CostCode": e.cost_code,
            "CostCodeDescription": e.cost_code_desc,
            "HoursRegular": f"{e.hours_regular:.2f}",
            "HoursOT": f"{e.hours_ot:.2f}",
            "HoursDT": f"{e.hours_dt:.2f}",
            "TotalHours": f"{e.total_hours():.2f}",
            "PayType": e.pay_type.value,
            "Classification": e.classification,
            "Notes": e.notes,
            "Status": e.status.value,
            "Source": e.source,
            "EntryID": e.entry_id,
            "ApprovedBy": e.approved_by or "",
        })
    return rows


def log_to_payroll_rows(log: DailyLog) -> List[Dict[str, Any]]:
    return entries_to_payroll_rows(log.entries)


def write_csv(rows: List[Dict[str, Any]], path: Path, columns: List[str]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
    return path


def write_payroll_csv(entries: List[TimeEntry], path: Path) -> Path:
    rows = entries_to_payroll_rows(entries)
    return write_csv(rows, path, PAYROLL_COLUMNS)


def write_jobcost_csv(entries: List[TimeEntry], path: Path) -> Path:
    rows = []
    for e in entries:
        rows.append({
            "ProjectID": e.project_id,
            "ProjectName": e.project_name,
            "CostCode": e.cost_code,
            "CostCodeDescription": e.cost_code_desc,
            "WorkDate": e.work_date.isoformat(),
            "EmployeeID": e.employee_id,
            "EmployeeName": e.employee_name,
            "Hours": f"{e.total_hours():.2f}",
            "PayType": e.pay_type.value,
            "Classification": e.classification,
        })
    return write_csv(rows, path, JOBCOST_COLUMNS)


def write_json(log: DailyLog, path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(log.to_json(), encoding="utf-8")
    return path


def export_same_day_bundle(
    log: DailyLog,
    out_dir: Path,
    prefix: Optional[str] = None,
) -> Dict[str, Path]:
    """
    Produce a same-day export bundle:
    - payroll-ready CSV
    - job-cost CSV
    - full daily log JSON
    """
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    prefix = prefix or f"sitelog_{log.project_id}_{log.log_date.isoformat()}"

    payroll_path = write_payroll_csv(log.entries, out_dir / f"{prefix}_payroll.csv")
    jobcost_path = write_jobcost_csv(log.entries, out_dir / f"{prefix}_jobcost.csv")
    json_path = write_json(log, out_dir / f"{prefix}_dailylog.json")

    # Simple summary text for human review
    summary_path = out_dir / f"{prefix}_summary.txt"
    lines = [
        "SITELOG BRIDGE — SAME-DAY FIELD EXPORT",
        "Cloud Dynasty | Beyond Boundaries. Beyond Time.",
        "=" * 50,
        f"Project      : {log.project_name} ({log.project_id})",
        f"Date         : {log.log_date.isoformat()}",
        f"Superintendent: {log.superintendent}",
        f"Weather      : {log.weather} {log.temperature or ''}".strip(),
        f"Crew Hours   : {log.total_crew_hours()}",
        f"Entries      : {len(log.entries)}",
        f"Status       : {log.status.value}",
        f"Source       : {log.source}",
        "",
        "Work Performed:",
        log.work_performed or "(none)",
        "",
        "Delays / Issues:",
        log.delays or "(none)",
        "",
        "Safety Notes:",
        log.safety_notes or "(none)",
        "",
        "Time Entries:",
    ]
    for e in log.entries:
        lines.append(
            f"  {e.employee_name} ({e.employee_id}) | {e.cost_code} | "
            f"R:{e.hours_regular} OT:{e.hours_ot} DT:{e.hours_dt} | {e.total_hours()}h"
        )
    lines.append("")
    lines.append("Files generated:")
    lines.append(f"  - {payroll_path.name}")
    lines.append(f"  - {jobcost_path.name}")
    lines.append(f"  - {json_path.name}")
    summary_path.write_text("\n".join(lines), encoding="utf-8")

    return {
        "payroll_csv": payroll_path,
        "jobcost_csv": jobcost_path,
        "json": json_path,
        "summary": summary_path,
    }


def validate_for_payroll(entries: List[TimeEntry]) -> List[str]:
    """Return list of validation warnings/errors before export."""
    issues = []
    for e in entries:
        if not e.employee_id:
            issues.append(f"Entry {e.entry_id}: missing EmployeeID")
        if not e.cost_code:
            issues.append(f"Entry {e.entry_id} ({e.employee_name}): missing CostCode")
        if e.total_hours() <= 0:
            issues.append(f"Entry {e.entry_id} ({e.employee_name}): zero hours")
        if e.hours_regular < 0 or e.hours_ot < 0 or e.hours_dt < 0:
            issues.append(f"Entry {e.entry_id}: negative hours")
        if e.total_hours() > 24:
            issues.append(f"Entry {e.entry_id} ({e.employee_name}): >24 hours in one day")
    return issues