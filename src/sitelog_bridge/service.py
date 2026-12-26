"""
SITELOG BRIDGE core service — orchestrates capture, validation, export.
"""

from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
from typing import List, Optional, Dict, Any

from .models import (
    DailyLog, TimeEntry, EntryStatus, PayType,
    DEFAULT_COST_CODES, DEFAULT_WORKERS, CostCode, Worker,
)
from .export import export_same_day_bundle, validate_for_payroll
from .ocr_bridge import simulate_ocr_from_paper_text, map_ocr_to_daily_log


class SiteLogService:
    def __init__(self, storage_dir: Optional[Path] = None):
        self.storage_dir = Path(storage_dir or Path.cwd() / "data")
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.logs: Dict[str, DailyLog] = {}
        self.cost_codes = {c.code: c for c in DEFAULT_COST_CODES}
        self.workers = {w.employee_id: w for w in DEFAULT_WORKERS}

    def add_cost_code(self, code: str, description: str, phase: str = None) -> CostCode:
        cc = CostCode(code=code, description=description, phase=phase)
        self.cost_codes[code] = cc
        return cc

    def add_worker(self, employee_id: str, name: str, classification: str = None) -> Worker:
        w = Worker(employee_id=employee_id, name=name, classification=classification)
        self.workers[employee_id] = w
        return w

    def create_log(
        self,
        project_id: str,
        project_name: str,
        log_date: Optional[date] = None,
        superintendent: str = "",
        weather: str = "",
    ) -> DailyLog:
        log = DailyLog(
            project_id=project_id,
            project_name=project_name,
            log_date=log_date or date.today(),
            superintendent=superintendent,
            weather=weather,
        )
        self.logs[log.log_id] = log
        return log

    def add_time_entry(
        self,
        log: DailyLog,
        employee_id: str,
        cost_code: str,
        hours_regular: float = 8.0,
        hours_ot: float = 0.0,
        hours_dt: float = 0.0,
        notes: str = "",
        source: str = "manual",
    ) -> TimeEntry:
        worker = self.workers.get(employee_id)
        cc = self.cost_codes.get(cost_code)
        te = TimeEntry(
            employee_id=employee_id,
            employee_name=worker.name if worker else employee_id,
            project_id=log.project_id,
            project_name=log.project_name,
            cost_code=cost_code,
            cost_code_desc=cc.description if cc else "",
            work_date=log.log_date,
            hours_regular=hours_regular,
            hours_ot=hours_ot,
            hours_dt=hours_dt,
            classification=worker.classification if worker else "",
            notes=notes,
            source=source,
            status=EntryStatus.SUBMITTED,
        )
        log.entries.append(te)
        return te

    def ingest_paper_text(
        self,
        raw_text: str,
        project_id: str = "PRJ-001",
        project_name: str = "Demo Commercial Tower",
        log_date: Optional[date] = None,
    ) -> DailyLog:
        """Primary paper-to-digital path: OCR text → structured DailyLog."""
        ocr_data = simulate_ocr_from_paper_text(raw_text)
        log = map_ocr_to_daily_log(ocr_data, project_id, project_name, log_date)
        # Enrich with known workers / codes
        for e in log.entries:
            if e.employee_id == "UNK":
                for wid, w in self.workers.items():
                    if w.name.lower() == e.employee_name.lower():
                        e.employee_id = wid
                        e.classification = w.classification or ""
                        break
            if e.cost_code and e.cost_code in self.cost_codes:
                e.cost_code_desc = self.cost_codes[e.cost_code].description
            e.status = EntryStatus.SUBMITTED
        self.logs[log.log_id] = log
        return log

    def validate(self, log: DailyLog) -> List[str]:
        return validate_for_payroll(log.entries)

    def approve(self, log: DailyLog, approved_by: str) -> DailyLog:
        log.status = EntryStatus.APPROVED
        now = datetime.utcnow()
        for e in log.entries:
            e.status = EntryStatus.APPROVED
            e.approved_by = approved_by
            e.approved_at = now
        return log

    def export(self, log: DailyLog, out_dir: Optional[Path] = None) -> Dict[str, Path]:
        issues = self.validate(log)
        if issues:
            # still allow export but caller should check
            pass
        out = Path(out_dir or self.storage_dir / "exports")
        paths = export_same_day_bundle(log, out)
        log.status = EntryStatus.EXPORTED
        for e in log.entries:
            e.status = EntryStatus.EXPORTED
        return paths

    def get_log(self, log_id: str) -> Optional[DailyLog]:
        return self.logs.get(log_id)

    def list_logs(self) -> List[DailyLog]:
        return list(self.logs.values())