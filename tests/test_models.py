"""Unit tests for SITELOG BRIDGE models."""

from datetime import date
from sitelog_bridge.models import TimeEntry, DailyLog, PayType, EntryStatus, DEFAULT_COST_CODES


def test_time_entry_total_hours():
    e = TimeEntry(hours_regular=8.0, hours_ot=2.0, hours_dt=0.0)
    assert e.total_hours() == 10.0


def test_time_entry_to_dict_roundtrip():
    e = TimeEntry(
        employee_id="E001",
        employee_name="Test Worker",
        project_id="P1",
        cost_code="03-300",
        hours_regular=8.0,
        work_date=date(2026, 12, 26),
        pay_type=PayType.REGULAR,
        status=EntryStatus.SUBMITTED,
    )
    d = e.to_dict()
    assert d["EmployeeID"] if False else d["employee_id"] == "E001"
    assert d["total_hours"] == 8.0
    e2 = TimeEntry.from_dict(d)
    assert e2.employee_id == e.employee_id
    assert e2.work_date == e.work_date
    assert e2.total_hours() == 8.0


def test_daily_log_total_crew_hours():
    log = DailyLog(project_id="P1", project_name="Test")
    log.entries.append(TimeEntry(hours_regular=8.0))
    log.entries.append(TimeEntry(hours_regular=6.0, hours_ot=2.0))
    assert log.total_crew_hours() == 16.0


def test_default_cost_codes_present():
    codes = {c.code for c in DEFAULT_COST_CODES}
    assert "03-300" in codes
    assert "26-000" in codes