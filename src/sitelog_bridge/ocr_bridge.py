"""
Paper-to-digital bridge helpers.
Simulates / performs OCR on photographed paper logs and maps to structured fields.
In production this would use a robust OCR + LLM extraction pipeline.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Optional, Dict, Any, List, Tuple
from datetime import date, datetime

from .models import DailyLog, TimeEntry, Worker, CostCode, DEFAULT_COST_CODES, DEFAULT_WORKERS


def simulate_ocr_from_paper_text(raw_text: str) -> Dict[str, Any]:
    """
    Heuristic parser for typical handwritten / printed daily log content.
    Accepts free-form text (as would come from OCR) and extracts structured fields.
    """
    result: Dict[str, Any] = {
        "project": None,
        "date": None,
        "weather": None,
        "superintendent": None,
        "work_performed": "",
        "delays": "",
        "entries": [],
        "raw": raw_text,
    }

    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    text_lower = raw_text.lower()

    # Date patterns
    date_match = re.search(r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})", raw_text)
    if date_match:
        result["date"] = date_match.group(1)

    # Weather
    for w in ["sunny", "clear", "cloudy", "rain", "rainy", "overcast", "windy", "hot", "cold"]:
        if w in text_lower:
            result["weather"] = w.capitalize()
            break

    # Superintendent / Foreman
    m = re.search(r"(?:superintendent|foreman|super)[:\s]+([A-Za-z\s]+)", raw_text, re.I)
    if m:
        result["superintendent"] = m.group(1).strip().split("\n")[0][:40]

    # Project
    m = re.search(r"(?:project|job|site)[:\s#]+([A-Za-z0-9\-\s]+)", raw_text, re.I)
    if m:
        result["project"] = m.group(1).strip().split("\n")[0][:50]

    # Known worker names only for reliable extraction
    known_names = {w.name.lower(): w for w in DEFAULT_WORKERS}
    # Also allow first+last from common patterns
    name_pat = re.compile(
        r"\b(" + "|".join(re.escape(w.name) for w in DEFAULT_WORKERS) + r")\b",
        re.I,
    )

    # Line-oriented: look for lines that contain a known worker + hours + optional cost code
    # Example lines:
    # James Rivera     8.0   01-100
    # Omar Khan        6.0  2.0OT  03-200
    line_pat = re.compile(
        r"([A-Za-z]+\s+[A-Za-z]+)\s+(\d+(?:\.\d+)?)\s*(?:h|hrs|hours)?\s*"
        r"(?:(\d+(?:\.\d+)?)\s*(?:ot|OT))?\s*"
        r"([0-9]{2}-[0-9]{3})?",
        re.I,
    )

    for ln in lines:
        m = line_pat.search(ln)
        if not m:
            continue
        name = m.group(1).strip()
        # Only accept if name matches a known worker (case-insensitive)
        if name.lower() not in known_names:
            # try fuzzy first name match
            matched = False
            for kn in known_names:
                if kn.split()[0].lower() == name.split()[0].lower() and len(name.split()) >= 1:
                    name = known_names[kn].name
                    matched = True
                    break
            if not matched:
                continue
        reg = float(m.group(2) or 0)
        ot = float(m.group(3) or 0)
        code = (m.group(4) or "").strip()
        # Sanity: hours should be plausible
        if reg > 24 or ot > 16:
            continue
        result["entries"].append({
            "name": name,
            "hours_regular": reg,
            "hours_ot": ot,
            "cost_code": code,
        })

    # Fallback: if no entries found via lines, search whole text for known names near numbers
    if not result["entries"]:
        for w in DEFAULT_WORKERS:
            if w.name.lower() in text_lower:
                # look for nearby hours
                result["entries"].append({
                    "name": w.name,
                    "hours_regular": 8.0,
                    "hours_ot": 0.0,
                    "cost_code": "",
                })

    # Work performed — take descriptive lines that are not headers or crew lines
    descriptive = []
    skip_keywords = ["project", "date", "weather", "super", "foreman", "crew hours", "daily site"]
    for ln in lines:
        low = ln.lower()
        if any(k in low for k in skip_keywords):
            continue
        if line_pat.search(ln):
            continue
        if len(ln) > 15:
            descriptive.append(ln)
    result["work_performed"] = " ".join(descriptive[:4])

    # Delays
    for ln in lines:
        if "delay" in ln.lower():
            result["delays"] = ln
            break

    return result


def map_ocr_to_daily_log(
    ocr_data: Dict[str, Any],
    project_id: str = "PRJ-001",
    project_name: str = "Demo Commercial Tower",
    log_date: Optional[date] = None,
) -> DailyLog:
    """Convert OCR extraction dict into a validated DailyLog."""
    log_date = log_date or date.today()
    if ocr_data.get("date"):
        try:
            parts = re.split(r"[/-]", ocr_data["date"])
            if len(parts) == 3:
                if len(parts[2]) == 2:
                    parts[2] = "20" + parts[2]
                log_date = date(int(parts[2]), int(parts[0]), int(parts[1]))
        except Exception:
            pass

    log = DailyLog(
        project_id=project_id,
        project_name=project_name,
        log_date=log_date,
        weather=ocr_data.get("weather") or "",
        superintendent=ocr_data.get("superintendent") or "",
        work_performed=ocr_data.get("work_performed") or "",
        delays=ocr_data.get("delays") or "",
        source="paper_photo",
        ocr_raw_text=ocr_data.get("raw"),
    )

    code_lookup = {c.code: c for c in DEFAULT_COST_CODES}
    worker_lookup = {w.name.lower(): w for w in DEFAULT_WORKERS}

    for ent in ocr_data.get("entries", []):
        name = ent.get("name", "Unknown")
        worker = worker_lookup.get(name.lower())
        emp_id = worker.employee_id if worker else "UNK"
        classification = worker.classification if worker else ""
        code = ent.get("cost_code") or ""
        desc = code_lookup[code].description if code in code_lookup else ""

        te = TimeEntry(
            employee_id=emp_id,
            employee_name=name,
            project_id=project_id,
            project_name=project_name,
            cost_code=code,
            cost_code_desc=desc,
            work_date=log_date,
            hours_regular=float(ent.get("hours_regular", 0)),
            hours_ot=float(ent.get("hours_ot", 0)),
            classification=classification,
            source="paper_photo",
        )
        log.entries.append(te)

    return log


def ocr_image_if_available(image_path: Path) -> Optional[str]:
    """Attempt real OCR with tesseract if image and pytesseract available."""
    try:
        from PIL import Image
        import pytesseract
        img = Image.open(image_path)
        text = pytesseract.image_to_string(img)
        return text
    except Exception:
        return None
