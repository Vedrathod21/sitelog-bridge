"""
Core data models for SITELOG BRIDGE.
Designed for construction daily logs / timesheets that must map cleanly
to payroll systems and job-costing cost codes.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import date, datetime, time
from typing import List, Optional, Dict, Any
from enum import Enum
import json
import uuid


class EntryStatus(str, Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    APPROVED = "approved"
    EXPORTED = "exported"


class PayType(str, Enum):
    REGULAR = "regular"
    OVERTIME = "overtime"
    DOUBLETIME = "doubletime"
    PREVAILING = "prevailing"
    TRAVEL = "travel"


@dataclass
class CostCode:
    code: str
    description: str
    phase: Optional[str] = None
    active: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class Worker:
    employee_id: str
    name: str
    classification: Optional[str] = None  # e.g. Laborer, Carpenter, Foreman
    union: Optional[str] = None
    default_rate: Optional[float] = None

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class TimeEntry:
    """Single worker time allocation against a cost code."""
    entry_id: str = field(default_factory=lambda: str(uuid.uuid4())[:8])
    employee_id: str = ""
    employee_name: str = ""
    project_id: str = ""
    project_name: str = ""
    cost_code: str = ""
    cost_code_desc: str = ""
    work_date: date = field(default_factory=date.today)
    hours_regular: float = 0.0
    hours_ot: float = 0.0
    hours_dt: float = 0.0
    pay_type: PayType = PayType.REGULAR
    notes: str = ""
    classification: str = ""
    status: EntryStatus = EntryStatus.DRAFT
    source: str = "manual"  # manual | paper_photo | voice | import
    created_at: datetime = field(default_factory=datetime.utcnow)
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None

    def total_hours(self) -> float:
        return round(self.hours_regular + self.hours_ot + self.hours_dt, 2)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        d["work_date"] = self.work_date.isoformat()
        d["created_at"] = self.created_at.isoformat()
        d["approved_at"] = self.approved_at.isoformat() if self.approved_at else None
        d["pay_type"] = self.pay_type.value
        d["status"] = self.status.value
        d["total_hours"] = self.total_hours()
        return d

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "TimeEntry":
        data = data.copy()
        if isinstance(data.get("work_date"), str):
            data["work_date"] = date.fromisoformat(data["work_date"])
        if isinstance(data.get("created_at"), str):
            data["created_at"] = datetime.fromisoformat(data["created_at"])
        if data.get("approved_at") and isinstance(data["approved_at"], str):
            data["approved_at"] = datetime.fromisoformat(data["approved_at"])
        if "pay_type" in data and isinstance(data["pay_type"], str):
            data["pay_type"] = PayType(data["pay_type"])
        if "status" in data and isinstance(data["status"], str):
            data["status"] = EntryStatus(data["status"])
        data.pop("total_hours", None)
        return cls(**{k: v for k, v in data.items() if k in cls.__dataclass_fields__})


@dataclass
class DailyLog:
    """Daily site log that can contain multiple time entries + site notes."""
    log_id: str = field(default_factory=lambda: str(uuid.uuid4())[:8])
    project_id: str = ""
    project_name: str = ""
    log_date: date = field(default_factory=date.today)
    weather: str = ""
    temperature: Optional[str] = None
    site_conditions: str = ""
    work_performed: str = ""
    delays: str = ""
    safety_notes: str = ""
    visitors: str = ""
    equipment: str = ""
    materials_received: str = ""
    superintendent: str = ""
    entries: List[TimeEntry] = field(default_factory=list)
    status: EntryStatus = EntryStatus.DRAFT
    source: str = "manual"
    created_at: datetime = field(default_factory=datetime.utcnow)
    paper_image_path: Optional[str] = None  # if captured from photo of paper log
    ocr_raw_text: Optional[str] = None

    def total_crew_hours(self) -> float:
        return round(sum(e.total_hours() for e in self.entries), 2)

    def to_dict(self) -> Dict[str, Any]:
        d = {
            "log_id": self.log_id,
            "project_id": self.project_id,
            "project_name": self.project_name,
            "log_date": self.log_date.isoformat(),
            "weather": self.weather,
            "temperature": self.temperature,
            "site_conditions": self.site_conditions,
            "work_performed": self.work_performed,
            "delays": self.delays,
            "safety_notes": self.safety_notes,
            "visitors": self.visitors,
            "equipment": self.equipment,
            "materials_received": self.materials_received,
            "superintendent": self.superintendent,
            "entries": [e.to_dict() for e in self.entries],
            "status": self.status.value,
            "source": self.source,
            "created_at": self.created_at.isoformat(),
            "paper_image_path": self.paper_image_path,
            "ocr_raw_text": self.ocr_raw_text,
            "total_crew_hours": self.total_crew_hours(),
        }
        return d

    def to_json(self, indent: int = 2) -> str:
        return json.dumps(self.to_dict(), indent=indent)


# Sample cost codes typical for commercial construction (CSI-inspired simplified)
DEFAULT_COST_CODES = [
    CostCode("01-100", "General Conditions / Supervision"),
    CostCode("03-100", "Concrete Formwork"),
    CostCode("03-200", "Reinforcing Steel"),
    CostCode("03-300", "Cast-in-Place Concrete"),
    CostCode("04-200", "Unit Masonry"),
    CostCode("05-100", "Structural Steel"),
    CostCode("06-100", "Rough Carpentry"),
    CostCode("07-200", "Insulation"),
    CostCode("08-100", "Doors & Frames"),
    CostCode("09-200", "Gypsum Board"),
    CostCode("09-900", "Painting"),
    CostCode("22-000", "Plumbing"),
    CostCode("23-000", "HVAC"),
    CostCode("26-000", "Electrical"),
    CostCode("31-000", "Earthwork"),
    CostCode("32-000", "Exterior Improvements"),
]

DEFAULT_WORKERS = [
    Worker("E001", "James Rivera", "Foreman"),
    Worker("E002", "Maria Santos", "Carpenter"),
    Worker("E003", "Omar Khan", "Laborer"),
    Worker("E004", "Lisa Chen", "Electrician"),
    Worker("E005", "Derek Brooks", "Laborer"),
]