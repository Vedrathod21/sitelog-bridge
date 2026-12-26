"""Integration tests for SiteLogService and paper bridge."""

from datetime import date
from pathlib import Path

from sitelog_bridge.service import SiteLogService
from sitelog_bridge.models import EntryStatus


SAMPLE_PAPER = """
DAILY SITE LOG
Project: Test Tower  Job# PRJ-99
Date: 12/26/2026
Weather: Sunny
Superintendent: James Rivera

James Rivera     8.0   01-100
Maria Santos     8.0   03-100
Omar Khan        6.0  2.0OT  03-200
"""


def test_ingest_paper_text():
    svc = SiteLogService()
    log = svc.ingest_paper_text(
        SAMPLE_PAPER,
        project_id="PRJ-99",
        project_name="Test Tower",
        log_date=date(2026, 12, 26),
    )
    assert log.project_id == "PRJ-99"
    assert len(log.entries) >= 2
    assert log.source == "paper_photo"
    names = {e.employee_name for e in log.entries}
    assert "James Rivera" in names or any("James" in n for n in names)


def test_manual_create_and_export(tmp_path):
    svc = SiteLogService(storage_dir=tmp_path)
    log = svc.create_log("PRJ-001", "Manual Demo", superintendent="Boss")
    svc.add_time_entry(log, "E001", "01-100", hours_regular=8.0)
    svc.add_time_entry(log, "E002", "03-300", hours_regular=7.5, hours_ot=0.5)
    assert log.total_crew_hours() == 16.0
    issues = svc.validate(log)
    assert issues == []
    svc.approve(log, "Boss")
    assert log.status == EntryStatus.APPROVED
    paths = svc.export(log, out_dir=tmp_path / "exports")
    assert paths["payroll_csv"].exists()
    content = paths["payroll_csv"].read_text()
    assert "E001" in content
    assert "03-300" in content


def test_validation_catches_missing_code():
    svc = SiteLogService()
    log = svc.create_log("P1", "X")
    # force missing cost code
    from sitelog_bridge.models import TimeEntry
    te = TimeEntry(employee_id="E001", employee_name="Test", hours_regular=8.0)
    log.entries.append(te)
    issues = svc.validate(log)
    assert any("CostCode" in i for i in issues)