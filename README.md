# SITELOG BRIDGE

**Cloud Dynasty** · Beyond Boundaries. Beyond Time.

Paper-to-digital **same-day** field reporting that outputs **payroll / cost-code ready** data.

---

## Problem

Construction daily logs and timesheets still start on paper or informal notes.  
Office staff re-enter data into payroll, job-costing and compliance systems → errors, delays, and “Frankenstack” friction.

## Solution

SITELOG BRIDGE is a **field-first bridge**:

1. Capture from paper (photo + OCR text) **or** simple structured entry.
2. Validate against known workers & cost codes.
3. Approve in the field / trailer.
4. Export **same-day** CSV + JSON packages ready for ADP, Paychex, QuickBooks, Sage, Procore imports, etc.

No full “another heavy app” forced on the crew — structured data that the office can trust.

---

## Brand

Built under **Cloud Dynasty** architecture:

- Eternal Luxury × Celestial Futurism × Architectural Minimalism × Digital Sovereignty
- Palette: Infinite Black, Midnight Navy, Cloud Silver, Dynasty Gold, Cosmic Blue, Nebula Violet
- Tagline: *Beyond Boundaries. Beyond Time.*

---

## Quick Start

```bash
# From the project root
export PYTHONPATH=src
python -m sitelog_bridge.cli demo --out ./demo_output

# Or install editable
pip install -e .
sitelog demo
```

## Commands

```bash
sitelog demo          # Full paper → digital → export demo
sitelog codes         # List sample cost codes
sitelog workers       # List sample crew
```

## Tests

```bash
export PYTHONPATH=src
pytest tests/ -v
```

## Output Files (demo)

- `*_payroll.csv` — columns ready for common payroll imports
- `*_jobcost.csv` — project / cost-code hours for job costing
- `*_dailylog.json` — full structured daily log
- `*_summary.txt` — human-readable same-day summary

## Architecture (core modules)

| Module | Role |
|--------|------|
| `models.py` | TimeEntry, DailyLog, CostCode, Worker |
| `ocr_bridge.py` | Paper text / OCR → structured fields |
| `export.py` | Payroll & job-cost CSV / JSON writers + validation |
| `service.py` | Orchestration: ingest → validate → approve → export |
| `cli.py` | Demo & field CLI |

## Design Principles (from Cloud Dynasty)

1. Field-first, office-ready.
2. Cost codes mandatory before export.
3. Same-day turnaround.
4. Transparent validation.
5. No fabricated data — every export is evidence-based.

---

© Cloud Dynasty · SITELOG BRIDGE v1.0.0
