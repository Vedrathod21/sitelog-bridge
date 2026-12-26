# SITELOG BRIDGE — Future Roadmap

**Cloud Dynasty** · *Beyond Boundaries. Beyond Time.*

This document tracks planned production upgrades and integrations beyond the current **v2.0.0** release. Items listed here are **not yet implemented** in the running app.

---

## 1. Hosted Persistence & Production Authentication

**Current state (v2.0.0):**
- Data persists locally in an atomic JSON file (`./data/sitelog_store.json`, configurable via `SITELOG_DATA_PATH`).
- The 9-role RBAC permission matrix is enforced on backend API routes using a workspace role preview header (`x-sitelog-role`) rather than verified user sessions.

**Planned upgrade:**
- Provision **Cloud SQL (PostgreSQL)** or **Firebase (Firestore)** for durable, multi-device hosted storage, backups, and project-level relational/document isolation.
- Replace workspace role preview headers with real **user authentication** (email/password or SSO/OAuth), server-verified sessions/JWTs, password hashing, and per-project access control lists.
- Store original uploaded OCR photographs and PDFs in durable object/cloud storage with signed access URLs.
- Support cross-device audit trails tied to authenticated user IDs.

---

## 2. Live External Payroll & ERP API Integrations

**Current state (v2.0.0):**
- Exports for **ADP**, **Paychex**, **QuickBooks**, **Sage**, and **Procore** are downloadable **CSV import templates** mapped from SITELOG BRIDGE records.
- No live third-party API sync credentials, OAuth tokens, or webhook receivers are connected.

**Planned upgrade:**
- Build authenticated API connectors (with server-side secret storage and per-tenant OAuth where required) for:
  - **ADP** — direct timesheet batch submission and status polling
  - **Paychex** — payroll run import sync
  - **QuickBooks** — time activity & job-cost expense sync
  - **Sage** — job-costing ledger and cost-code sync
  - **Procore** — daily log, manpower, and document push/pull
- Add scheduled retry queues, failed-sync alerting, idempotency reconciliation, and detailed integration logs.

---

## 3. Environment & AI Operational Setup

**Current state (v2.0.0):**
- Multimodal photo/PDF OCR and the record-grounded AI Site Assistant use server-side Gemini (`gemini-helium`) and return HTTP `503` whenever `GEMINI_API_KEY` is not set.

**Planned upgrade:**
- Configure `GEMINI_API_KEY` in production secrets to enable live document extraction and assistant queries.
- Add batch multi-page PDF queueing, side-by-side image bounding-box review, and voice-to-text field capture.

---

## 4. Field Offline Resilience (Mobile-First)

**Planned upgrade:**
- Add IndexedDB offline draft capture and background sync queue with conflict resolution and duplicate-submission protection when crews reconnect from low-signal job sites.

---

© Cloud Dynasty · SITELOG BRIDGE Roadmap
