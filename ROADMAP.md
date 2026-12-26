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
- Both **downloadable CSV import templates** and **live server-side OAuth 2.0 / REST API connectors** are implemented for **ADP**, **Paychex**, **QuickBooks**, **Sage**, and **Procore** (with idempotency keys, HTTPS host allowlisting, approval gating, popup OAuth flow, and sync audit history).
- No third-party credentials are configured in the workspace yet, so live sync calls return HTTP `503` naming the exact secrets required in **Settings > Secrets** (never fabricated sync successes).

**Remaining production setup:**
- Register OAuth apps in each provider portal with the app's `/auth/callback` URL and supply `<PROVIDER>_CLIENT_ID` / `<PROVIDER>_CLIENT_SECRET` (plus `PAYCHEX_COMPANY_ID`, `PROCORE_COMPANY_ID`, or `QUICKBOOKS_ENVIRONMENT` as needed).
- Optionally add background retry scheduling and webhook receivers for async payroll batch confirmations.

---

## 3. Environment & AI Operational Setup

**Current state (v2.0.0):**
- Multimodal photo/PDF OCR and the record-grounded AI Site Assistant use server-side Gemini (`gemini-helium`) and return HTTP `503` whenever `GEMINI_API_KEY` is not set.
- Browser-native Web Speech API dictation (`VoiceInputButton`) is implemented for Daily Log `work_performed` notes with graceful fallback where unsupported.
- Standalone binary **Word (`.docx`)** and **PDF (`.pdf`)** executive dossiers are generated server-side alongside `.xlsx`, CSV, JSON, TXT, and printable HTML reports.

**Planned upgrade:**
- Configure `GEMINI_API_KEY` in production secrets to enable live document extraction and assistant queries.
- Add batch multi-page PDF queueing and side-by-side image bounding-box review.

---

## 4. Field Offline Resilience (Mobile-First)

**Current state (v2.0.0):**
- `localStorage`-backed offline daily-log draft queueing (`OfflineSyncBar`) is implemented with `client_request_id` idempotent replay protection on `POST /api/logs`.
- **IndexedDB binary photo/PDF offline upload queueing** (`offlineMediaQueue.ts`) is implemented inside OCR Intake, preserving raw `Blob` files across reloads with auto-flush on reconnect, retry error tracking, and SHA-256 duplicate protection on the server.

**Planned upgrade:**
- Add Service Worker app-shell caching and full multi-device CRDT/conflict resolution when crews reconnect from low-signal job sites.

---

© Cloud Dynasty · SITELOG BRIDGE Roadmap
