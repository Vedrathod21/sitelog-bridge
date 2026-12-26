# SITELOG BRIDGE v2.0

**Cloud Dynasty** · *Beyond Boundaries. Beyond Time.*

Field-first construction daily logging, AI-assisted document OCR, workforce & cost management, safety/equipment/materials tracking, and same-day payroll/job-cost export platform.

---

## Architecture

Migrated and upgraded from the original Python package (`Vedrathod21/sitelog-bridge`) to a full-stack **React + Vite + Express + TypeScript** platform while preserving 100% backward compatibility with the original 18-column Payroll CSV, 10-column Job-Cost CSV, JSON, Summary TXT, 16 CSI cost codes, 5 roster workers, and `PRJ-2026-014` demo log.

| Layer | Files | Responsibility |
|---|---|---|
| Domain Models & Math | `src/lib/models.ts` | Projects, milestones, workers, payroll policy, decimal-safe hundredths-hour & integer-cent cost math, 9-role RBAC matrix |
| OCR & AI Engine | `src/lib/ocrBridge.ts`, `src/lib/aiService.ts` | Offline heuristic text parser + server-side Gemini multimodal OCR (`gemini-helium`) & record-grounded Site Assistant |
| Exports & Templates | `src/lib/exportEngine.ts`, `src/lib/excelExport.ts` | Exact CSV/JSON/summary exports with formula-injection protection, Excel `.xlsx` workbooks, escaped printable HTML/PDF reports, ADP/Paychex/QuickBooks/Sage/Procore CSV import templates |
| Core Service | `src/lib/service.ts` | Atomic JSON persistence, multi-project isolation, SHA-256 duplicate OCR detection, immutable OCR correction history, audit trail, deterministic anomaly detection, live dashboard metrics |
| Backend API | `server.ts` | Express REST API with Zod validation, backend RBAC middleware, MIME/size upload caps, and Vite middleware in dev |
| UI | `src/App.tsx`, `src/components/*` | Dual-theme (light/dark) responsive workspace with Dashboard analytics, Daily Logs, AI OCR Intake, Site Assistant, Projects & Costs, Operations (Safety/Equipment/Materials), and Governance |

---

## Setup & Commands

```bash
npm install
npm run dev              # Start Express + Vite dev server on http://0.0.0.0:3000
npm run lint             # TypeScript check (tsc --noEmit)
npm run build            # Production frontend build (vite build)
npm start                # Production server (node server.ts)
npx tsx scripts/verify_sitelog.ts   # Run regression & enterprise verification suite
```

### Environment Variables

See `.env.example`:
- `GEMINI_API_KEY` — Server-side only; required for live photo/PDF OCR extraction and the AI Construction Site Assistant. When absent, those endpoints return HTTP `503` without fabricating results.
- `SITELOG_DATA_PATH` — Optional path for atomic JSON persistence (defaults to `./data/sitelog_store.json`).

---

## Key Safeguards & Honest Scope Notes

- **No fabricated financial or safety data**: Default workers have `default_rate: null`; labor costs display only when real hourly rates are configured. No demo incidents, expenses, or fake analytics are seeded.
- **Role preview vs. SSO**: The 9-role RBAC permission matrix is enforced on backend API routes via request headers for workspace preview. Production multi-user login requires provisioning an authentication provider and hosted database (e.g., Cloud SQL/PostgreSQL or Firebase).
- **Local atomic storage**: Current persistence uses an atomic temp-file + rename JSON store (`./data/sitelog_store.json`), ready to be backed by PostgreSQL or Firestore.
- **Integration templates**: ADP, Paychex, QuickBooks, Sage, and Procore outputs are downloadable CSV import templates—no live third-party API sync credentials are connected.

See [`ROADMAP.md`](./ROADMAP.md) for planned upgrades to hosted persistence, production authentication, and live external payroll/ERP API connectors.

---

© Cloud Dynasty · SITELOG BRIDGE v2.0.0
