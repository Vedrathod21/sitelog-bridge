"""Tests for export engine."""

from datetime import date
from pathlib import Path
import csv

from sitelog_bridge.models import TimeEntry, DailyLog, EntryStatus
from sitelog_bridge.export import (
    write_payroll_csv,
    write_jobcost_csv,
    export_same_day_bundle,
    validate_for_payroll,
)


def _sample_entries():
    return [
        TimeEntry(
            employee_id="E001",
            employee_name="James Rivera",
            project_id="PRJ-001",
            project_name="Tower A",
            cost_code="01-100",
            cost_code_desc="Supervision",
            work_date=date(2026, 12, 26),
            hours_regular=8.0,
            status=EntryStatus.APPROVED,
        ),
        TimeEntry(
            employee_id="E002",
            employee_name="Maria Santos",
            project_id="PRJ-001",
            project_name="Tower A",
            cost_code="03-100",
            cost_code_desc="Formwork",
            work_date=date(2026, 12, 26),
            hours_regular=8.0,
            hours_ot=1.5,
            status=EntryStatus.APPROVED,
        ),
    ]


def test_validate_clean():
    issues = validate_for_payroll(_sample_entries())
    assert issues == []


def test_validate_missing_cost_code():
    e = TimeEntry(employee_id="E001", employee_name="X", hours_regular=8.0)
    issues = validate_for_payroll([e])
    assert any("CostCode" in i for i in issues)


def test_validate_zero_hours():
    e = TimeEntry(employee_id="E001", employee_name="X", cost_code="03-300", hours_regular=0)
    issues = validate_for_payroll([e])
    assert any("zero hours" in i for i in issues)


def test_payroll_csv_write(tmp_path):
    path = write_payroll_csv(_sample_entries(), tmp_path / "pay.csv")
    assert path.exists()
    with open(path, newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 2
    assert rows[0]["EmployeeID"] == "E001"
    assert rows[1]["HoursOT"] == "1.50"
    assert "CostCode" in rows[0]


def test_jobcost_csv_write(tmp_path):
    path = write_jobcost_csv(_sample_entries(), tmp_path / "jc.csv")
    assert path.exists()
    with open(path, newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 2
    assert rows[0]["Hours"] == "8.00"


def test_export_bundle(tmp_path):
    log = DailyLog(
        project_id="PRJ-001",
        project_name="Tower A",
        log_date=date(2026, 12, 26),
        superintendent="James Rivera",
        weather="Clear",
        entries=_sample_entries(),
        status=EntryStatus.APPROVED,
    )
    paths = export_same_day_bundle(log, tmp_path)
    assert paths["payroll_csv"].exists()
    assert paths["jobcost_csv"].exists()
    assert paths["json"].exists()
    assert paths["summary"].exists()
    text = paths["summary"].read_text()
    assert "SITELOG BRIDGE" in text
    assert "Cloud Dynasty" in text
    assert "17.5" in text or "Crew Hours" in text