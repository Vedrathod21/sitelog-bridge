<!--
  README.md — SITELOG BRIDGE by Cloud Dynasty
  Built with clean GitHub-flavoured Markdown; no custom CSS or JavaScript required.
-->

<!-- ========================= HERO / BRANDING ========================= -->
<div align="center">
  <img src="https://placehold.co/1200x320/080B18/00F5FF?text=SITELOG+BRIDGE+%E2%80%94+CLOUD+DYNASTY" alt="SITELOG BRIDGE — futuristic project banner" width="100%" />

  <h1>⚡ SITELOG BRIDGE</h1>

  <p>
    <strong>Field-first construction daily logging, AI-assisted document OCR, workforce &amp; cost tracking, and same-day payroll/job-cost export platform by Cloud Dynasty.</strong>
  </p>

  <p>
    <a href="./ROADMAP.md">📚 Documentation &amp; Roadmap</a> ·
    <a href="https://github.com/Vedrathod21/sitelog-bridge/discussions">💬 Discussions</a> ·
    <a href="https://github.com/Vedrathod21/sitelog-bridge/issues">🐛 Report an Issue</a>
  </p>

  <p>
    <img src="https://img.shields.io/github/stars/Vedrathod21/sitelog-bridge?style=for-the-badge&logo=github&color=00F5FF&label=STARS" alt="GitHub stars" />
    <img src="https://img.shields.io/github/forks/Vedrathod21/sitelog-bridge?style=for-the-badge&logo=github&color=9D4EDD&label=FORKS" alt="GitHub forks" />
    <img src="https://img.shields.io/github/issues/Vedrathod21/sitelog-bridge?style=for-the-badge&logo=github&color=FF4D9D&label=ISSUES" alt="Open issues" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/status-Active_Development-00F5FF?style=flat-square" alt="Project status" />
    <img src="https://img.shields.io/badge/version-2.0.0-9D4EDD?style=flat-square" alt="Project version" />
    <img src="https://img.shields.io/badge/platform-Web_%7C_Node.js_22_%7C_Express_%7C_React_18-FF4D9D?style=flat-square" alt="Supported platforms" />
  </p>

  <p>
    Convert handwritten site logs, PDFs, voice notes, and field entries into validated labor hours, cost-coded budgets, safety records, executive DOCX/PDF dossiers, and payroll-ready exports—without fabricating financial or operational data.
  </p>
</div>

---

## 🧭 Navigation

- [🧑‍🔬 Introduction](#-introduction--who-i-am)
- [🎁 What I Build](#-what-i-build)
- [📌 Project Overview](#-what-is-this-project)
- [🎯 Problem Statement](#-problem-statement)
- [✨ Features](#-features)
- [🛠️ Tech Stack](#️-tech-stack)
- [📥 Installation](#-installation)
- [🚀 How to Use](#-how-to-use)
- [🏗️ Project Architecture](#️-project-architecture)
- [📊 Experiments &amp; Benchmarks](#-engineering-experiments--benchmarks)
- [💡 Why Use This Project?](#-why-use-this-project)
- [🗺️ Roadmap](#️-roadmap)
- [❓ FAQ](#-frequently-asked-questions-faq)
- [🤝 Contributing](#-contributing)
- [🐛 Issues &amp; Feedback](#-issues-and-feedback)
- [📄 License](#-license)
- [⭐ Support](#-support)
- [👤 Author](#-author--credits)

---

## 🧑‍🔬 Introduction — Who I Am

Hello! I'm **Rathod Ved Manishkumar**, an independent technology enthusiast passionate about innovation, programming, artificial intelligence, and building useful digital solutions. I enjoy exploring emerging technologies, learning new concepts, experimenting with ideas, and developing projects that can solve real-world problems.

My mission is to explore the possibilities of technology and contribute to the developer community by building meaningful, practical, and innovative projects.

### Areas of Interest

- Artificial Intelligence (AI), Generative AI, and Large Language Models (LLMs)
- Agentic AI, AI agents, and intelligent systems
- Software development, automation, and productivity
- Open-source technology and developer tools
- Research, innovation, and emerging technologies
- Human emotional systems

### What I Do

- Explore modern technologies and AI innovations.
- Build and experiment with software projects.
- Research AI-powered tools and applications.
- Explore automation and intelligent systems.
- Learn through practical implementation.
- Share knowledge and contribute to developer initiatives.

### My Technology Perspective

I am particularly interested in understanding how AI, intelligent agents, automation, and modern software technologies can work together to create useful solutions.

### Open-Source Vision

I believe open-source technology makes innovation accessible to everyone. My vision is to build, improve, and share ideas that developers, learners, and technology enthusiasts can explore and benefit from—while clearly documenting the licensing terms of each repository.

### Collaboration

I welcome opportunities to connect with developers, researchers, innovators, and technology enthusiasts. I am always interested in learning, exchanging ideas, and exploring meaningful collaborations.

### Personal Philosophy

Keep learning. · Think creatively. · Build practically. · Experiment continuously. · Share knowledge. · Innovate responsibly. · Quality over quantity. · Faith over time. · Trust beyond time. · **Beyond boundaries. Beyond time.**

*Exploring Technology. Building Ideas. Creating Possibilities.*

---

## 🎁 What I Build

- **Core domain:** Construction operations technology, AI-assisted document OCR, workforce &amp; cost management, and workflow automation.
- **Primary capability:** Captures daily construction logs from web forms, voice dictation, pasted text, photos, or PDFs; validates hours and CSI cost codes; tracks safety, equipment, and materials; and exports payroll, job-cost, spreadsheet, and executive dossier packages.
- **Target audience:** Site superintendents, foremen, project managers, payroll managers, estimators, and safety officers.
- **Main outcome:** Reduces manual re-keying from paper timesheets while maintaining decimal-safe math, approval gating, audit trails, and exact export schemas.
- **Project type:** Full-stack Web Application, REST API, and Serverless-compatible Deployment Package (React 18 + Vite 6 + Express 4 + TypeScript).

---

## 📌 What Is This Project?

**SITELOG BRIDGE** is a full-stack construction daily logging and site-operations platform developed under **Cloud Dynasty**. It preserves backward compatibility with the original 18-column Payroll CSV, 10-column Job-Cost CSV, JSON, Summary TXT, 16 CSI cost codes, 5 roster workers, and the deterministic `PRJ-2026-014` (`Downtown Commercial Tower`) demo log (`LOG-DEMO-014`)—while adding Gemini multimodal OCR intake, client cache hydration (`POST /api/logs/hydrate`), offline queues, RBAC governance, executive DOCX/PDF dossiers, and OAuth 2.0 ERP/payroll connector plumbing.

### At a Glance

| Item | Details |
| :--- | :--- |
| **Project** | SITELOG BRIDGE |
| **Brand Initiative** | Cloud Dynasty (*Beyond Boundaries. Beyond Time.*) |
| **Category** | Construction Operations / Workforce &amp; Cost Management |
| **Main Purpose** | Convert field logs and site documents into validated, export-ready payroll, job-cost, safety, and executive reporting packages |
| **Audience** | Construction field teams, project managers, payroll &amp; finance teams |
| **Current Version** | `2.0.0` (API runtime version; `package.json` lists `1.0.0`) |
| **Status** | Active / In development |
| **Documentation** | [`ROADMAP.md`](./ROADMAP.md) · [`docs/`](./docs) |

---

## 🎯 Problem Statement

Construction field and office teams commonly face:

1. **Fragmented paper-to-payroll workflows:** Handwritten daily logs, photos, and PDFs are manually re-keyed into spreadsheets and payroll systems, causing transcription errors and closing delays.
2. **Floating-point &amp; unverified cost math:** Naive decimal math produces rounding drift in hours and overtime/double-time totals, while demo tools often invent fake pay rates or incidents that distort reporting.
3. **Unreliable job-site connectivity &amp; ephemeral cold starts:** Superintendents lose drafts and evidence when cellular signal drops, and serverless cold starts can drop in-memory log state mid-session.
4. **Weak governance &amp; unsafe exports:** Unapproved logs get exported prematurely, OCR edits overwrite original source values, and CSV exports can expose formula-injection risks.

### Our Approach

- **Decimal-safe domain math:** Tracks time in integer hundredths of an hour and labor costs in integer cents (`src/lib/models.ts`). Default workers carry `default_rate: null` so labor costs never display fabricated dollar amounts.
- **Dual-path OCR &amp; immutable evidence:** Pairs an offline heuristic parser with server-side Gemini multimodal OCR (`@google/genai`), SHA-256 duplicate detection, and immutable edit/correction history.
- **Offline resilience &amp; hydration recovery:** Queues daily-log drafts in `localStorage` with `client_request_id` idempotent replay, queues raw photo/PDF `Blob` files in **IndexedDB**, remembers recent logs client-side (`rememberLogs`), and transparently re-hydrates missing logs on cold instances via `POST /api/logs/hydrate`.
- **Governance &amp; safe exports:** Enforces a 9-role RBAC matrix on API routes, gates payroll exports behind approval (with audited override), neutralizes CSV formula injection, escapes HTML reports, validates IDs against traversal/whitespace consistently across client and server, and never fakes third-party sync successes.

---

## ✨ Features

| **SITELOG BRIDGE** Feature | Description |
| :--- | :--- |
| ⚡ **Daily Logs, Workforce &amp; Quick Navigation** | Create/edit daily logs with weather, crew hours, overtime/double-time, delays, safety notes, deterministic CSI cost-code suggestions (`costCodeSuggest.ts`), browser-native Web Speech API dictation (`VoiceInputButton.tsx`), collapsible desktop sidebar, and a keyboard-accessible **`Ctrl/Cmd+K` Command Palette** (`CommandPalette.tsx`). |
| 🧠 **Site Intelligence &amp; Risk Center** | Deterministic health scoring (`healthy` / `watch` / `at_risk`, 0–100), combined labor + non-labor expense budget variance (counting labor only for workers with configured rates), formula-safe CSV export, and filterable signals explicitly labeled `verified_fact` or `calculated_estimate` (`intelligenceEngine.ts`, `IntelligenceView.tsx`). |
| 🤖 **AI OCR Intake &amp; Site Assistant** | Extract structured entries from photos, PDFs, or pasted text via server-side Gemini (`GEMINI_API_KEY`) or offline heuristic parsing; query live project records via the Site Assistant. Returns HTTP `503` honestly when `GEMINI_API_KEY` is unset. |
| 📴 **Offline Queues &amp; Log Hydration** | `localStorage` daily-log draft queue (`OfflineSyncBar.tsx` + `offlineQueue.ts`) with idempotent `client_request_id` replay, **IndexedDB** binary photo/PDF queue (`offlineMediaQueue.ts`), and client-cache recovery via `POST /api/logs/hydrate` with date-filter-preserving dashboard refreshes. |
| 📤 **Multi-Format Exports &amp; Executive Dossiers** | Preserves **18-column Payroll CSV**, **10-column Job-Cost CSV**, JSON, and Summary TXT. Generates **Excel `.xlsx`** (`exceljs`), escaped printable HTML (`report`), and server-side binary **Word (`.docx`)** &amp; **PDF (`.pdf`)** dossiers (`docx`, `pdfkit`) via fetch-based blob downloads with offline fallback for text/JSON/CSV/HTML. |
| 🔌 **Payroll &amp; ERP Templates + OAuth 2.0 Connectors** | Downloadable CSV import templates **and** live server-side OAuth 2.0 / REST connector plumbing for **ADP**, **Paychex**, **QuickBooks**, **Sage**, and **Procore** (idempotency keys, HTTPS host allowlisting, approval gating, popup callback). Returns HTTP `503` with exact missing env vars until credentials are supplied. |
| 🏗️ **Projects, Gantt Milestones, Costs &amp; Operations** | Multi-project isolation, milestones with `start_date`, `due_date`, `depends_on`, and **Gantt timeline bars**, combined labor+expense cost-code variance, safety incidents with inline corrective-action editing, equipment logs, materials tracking, and live Dashboard analytics (`recharts`). |
| 🛡️ **RBAC, Audit Trail, Rate Limits &amp; Safeguards** | 9-role permission matrix enforced via `x-sitelog-role` header (workspace preview mode), global response headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), partitioned cookies, sliding-window rate limits on AI/OCR/ingest/backup/sync routes, export approval gate, atomic temp-file + rename JSON persistence, CSV/HTML sanitization, React `ErrorBoundary`, and secret-free backup snapshots. |
| 🌌 **Cloud Dynasty Dual-Theme Design System** | Eternal Ivory light mode and Celestial Sovereignty dark mode using `Cormorant Garamond`, `Instrument Serif`, `Manrope`, `Space Grotesk`, and `IBM Plex Mono`, an original geometric emblem, lazy-loaded secondary views (`React.lazy` + `Suspense`), and a dedicated Seven Pillars view (`BrandArchitectureView.tsx`). |

---

## 🛠️ Tech Stack

Only technologies verified in `package.json`, `vite.config.ts`, `vercel.json`, and `src/` are listed below.

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Language** | TypeScript `^5.7.2` (ES Modules) | End-to-end typed client, shared domain models, and server |
| **Framework** | React `^18.3.1`, Vite `^6.0.5` | Modular SPA workspace and production asset bundling |
| **Styling &amp; UI** | Tailwind CSS `^4.0.0`, Lucide React `^0.469.0`, Recharts `^3.11.3` | Responsive dual-theme design system, icons, and live analytics charts |
| **Backend** | Node.js `22` (`tsx ^4.19.2`), Express `^4.21.2`, `cookie-parser ^1.4.7`, Zod `^4.6.7` | REST API (`src/serverApp.ts`), Vite dev middleware (`server.ts`), CSRF/OAuth cookie handling, and request validation |
| **AI / OCR** | `@google/genai ^3.12.0` + heuristic parser | Server-side multimodal OCR extraction &amp; record-grounded Site Assistant |
| **Document Exports** | `exceljs ^4.4.0`, `docx ^9.21.0`, `pdfkit ^0.21.0` | `.xlsx` workbooks, standalone binary `.docx` &amp; `.pdf` dossiers, CSV/JSON/TXT/HTML |
| **Persistence** | Atomic local JSON (`data/sitelog_store.json`) + `localStorage` + IndexedDB | Server atomic temp-file + rename store; client offline draft, hydration cache, and binary upload queues |
| **Deployment** | `vercel.json` + `scripts/build_api.mjs` + `src/vercelEntry.ts` | Builds `.vercel/output` Build Output API v3 bundle with lazy-loaded export/AI chunks |
| **Testing** | `tsc --noEmit`, `vite build`, `scripts/verify_sitelog.ts` | Static type checking, build verification, and automated regression suite (`node:assert/strict`) |

---

### ❤️‍🔥 Technical Expertise — Verified Technologies

<p align="left">
  <img src="https://skillicons.dev/icons?i=ts,react,vite,tailwind,nodejs,express&theme=dark" alt="Technologies used in this project: TypeScript, React, Vite, Tailwind CSS, Node.js, Express" />
</p>

*Verification note:* The icons above are a visual summary, not proof of implementation. Confirm each technology against `package.json` and the source files under `src/`, `scripts/`, and `server.ts`.

---

## 📥 Installation

### Prerequisites

- **Node.js** `22.x` (verified with `v22.24.0`)
- **npm** `10.x`
- Optional: A **Gemini API key** (`GEMINI_API_KEY`) for live multimodal OCR and Site Assistant responses
- Optional: Third-party OAuth 2.0 credentials for live ADP, Paychex, QuickBooks, Sage, or Procore API sync

### Clone the Repository

```bash
git clone https://github.com/Vedrathod21/sitelog-bridge.git
cd sitelog-bridge
```

### Install Dependencies

```bash
npm install
```

### Configure Environment

Copy `.env.example` to `.env` and populate only the variables you need:

```bash
cp .env.example .env
```

All environment variables documented in `.env.example`:

```env
# Server-side Gemini API key (optional; AI endpoints return HTTP 503 when unset)
GEMINI_API_KEY=

# Runtime application URL (used to build OAuth /auth/callback redirect URIs)
APP_URL=

# Optional persistent JSON store path (defaults to ./data/sitelog_store.json, or /tmp on serverless)
SITELOG_DATA_PATH=

# Optional Live Payroll & ERP OAuth 2.0 Connectors (leave blank to use CSV templates)
ADP_API_BASE_URL=
ADP_CLIENT_ID=
ADP_CLIENT_SECRET=

PAYCHEX_CLIENT_ID=
PAYCHEX_CLIENT_SECRET=
PAYCHEX_COMPANY_ID=

PROCORE_CLIENT_ID=
PROCORE_CLIENT_SECRET=
PROCORE_COMPANY_ID=

QUICKBOOKS_CLIENT_ID=
QUICKBOOKS_CLIENT_SECRET=
QUICKBOOKS_ENVIRONMENT=

SAGE_API_BASE_URL=
SAGE_CLIENT_ID=
SAGE_CLIENT_SECRET=
```

> **Security:** Never commit `.env` files, secrets, access tokens, passwords, or private keys.

---

## 🚀 How to Use

### Quick Start

```bash
# Start full-stack Express + Vite dev server on http://0.0.0.0:3000
npm run dev

# Type-check with TypeScript (tsc --noEmit)
npm run lint

# Build production frontend bundle + Vercel Build Output API v3 artifact
npm run build

# Run production server (Node.js 22)
npm start

# Execute the automated regression & enterprise verification suite
npx tsx scripts/verify_sitelog.ts
```

### API Usage (Selected Endpoints)

All endpoints are registered in `src/serverApp.ts` and served on port `3000` via `server.ts` (or as a serverless handler via `src/vercelEntry.ts`). Protected routes check the `x-sitelog-role` header against the 9-role RBAC matrix.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check, runtime (`node-server` / `vercel-serverless`), version, AI status, and storage mode |
| `GET` | `/api/dashboard` | Live metrics with optional `project_id`, `date_from`, and `date_to` filters |
| `GET` | `/api/intelligence` | Deterministic project health scorecards, combined labor+expense cost-code variance, and basis-labeled signals (`verified_fact` / `calculated_estimate`) |
| `GET` / `POST` | `/api/logs` | List or create daily logs (supports `client_request_id` idempotent offline replay) |
| `POST` | `/api/logs/ingest` | Parse pasted paper log text via offline heuristic parser with SHA-256 duplicate detection (rate-limited) |
| `POST` | `/api/logs/hydrate` | Re-hydrate or merge a client-cached daily log snapshot onto the active server/serverless instance |
| `POST` / `PATCH` | `/api/milestones` / `/:id` | Create or update project milestones including `start_date`, `due_date`, `depends_on`, and `status` |
| `POST` | `/api/ocr/extract` | Upload a photo or PDF (base64) for Gemini multimodal OCR extraction (rate-limited) |
| `POST` | `/api/logs/:logId/approve` | Approve a daily log for payroll/ERP export |
| `GET` | `/api/logs/:logId/export/:kind` | Download `payroll`, `jobcost`, `json`, `summary`, `xlsx`, `docx`, `pdf`, or `report` (printable HTML) |
| `GET` | `/api/integrations` | List ADP, Paychex, QuickBooks, Sage, and Procore connector statuses &amp; missing env vars |
| `POST` | `/api/integrations/:connectorId/sync/:logId` | Dispatch an approval-gated live API sync (rate-limited; returns HTTP `503` when credentials are unset) |
| `POST` | `/api/ai/assistant` | Record-grounded Site Assistant (rate-limited; returns HTTP `503` without `GEMINI_API_KEY`) |
| `GET` | `/api/system/backup` | Export a secret-free JSON snapshot of the workspace store (rate-limited) |

*Example requests:*

```bash
# Health check
curl -sS http://127.0.0.1:3000/api/health

# Fetch the seeded deterministic demo log
curl -sS http://127.0.0.1:3000/api/logs/LOG-DEMO-014

# Create a daily log (with idempotency key)
curl -X POST "http://127.0.0.1:3000/api/logs" \
  -H "Content-Type: application/json" \
  -H "x-sitelog-role: superintendent" \
  -d '{
    "project_id": "PRJ-2026-014",
    "project_name": "Downtown Commercial Tower",
    "log_date": "2026-12-27",
    "weather": "Clear",
    "client_request_id": "demo-req-001"
  }'
```

---

## 🏗️ Project Architecture

SITELOG BRIDGE follows a **modular layered client-server TypeScript architecture** where the React SPA, shared domain libraries, Express REST API, and Vercel serverless entry point share one codebase.

### Architecture Layers

| Layer | Responsibility | Actual Files |
| :--- | :--- | :--- |
| **Input Layer** | Receives user forms, `Ctrl/Cmd+K` commands, voice dictation, offline queues, uploaded photos/PDFs, and rate-limited REST calls with Zod validation &amp; RBAC middleware. | `src/App.tsx`, `src/components/CommandPalette.tsx`, `src/components/OcrIntakeView.tsx`, `src/components/VoiceInputButton.tsx`, `src/lib/offlineQueue.ts`, `src/lib/offlineMediaQueue.ts`, `src/lib/api.ts`, `src/serverApp.ts` |
| **Processing Layer** | Runs offline heuristic text parsing, server-side Gemini multimodal extraction, SHA-256 duplicate checks, and cost-code keyword matching. | `src/lib/ocrBridge.ts`, `src/lib/aiService.ts`, `src/lib/costCodeSuggest.ts` |
| **Logic Layer** | Enforces domain models, hundredths-hour &amp; integer-cent math, deterministic risk/health scoring &amp; combined budget variance, 9-role RBAC rules, audit trail, hydration merge, and atomic JSON persistence. | `src/lib/models.ts`, `src/lib/intelligenceEngine.ts`, `src/lib/service.ts`, `src/lib/oauthHelpers.ts` |
| **Output Layer** | Renders lazy-loaded dual-theme analytics, Intelligence &amp; Gantt views, generates CSV/JSON/TXT/XLSX/HTML/DOCX/PDF exports, and dispatches OAuth 2.0 ERP/payroll sync payloads. | `src/components/IntelligenceView.tsx`, `src/components/ProjectsCostsView.tsx`, `src/lib/exportEngine.ts`, `src/lib/excelExport.ts`, `src/lib/dossierExport.ts`, `src/lib/integrations.ts`, `src/components/ExportPanel.tsx` |

### System Workflow

```mermaid
flowchart TD
    A["⌨️ Input Layer"] --> B["⚙️ Processing Layer"]
    B --> C["🧠 Logic Layer"]
    C --> D["📤 Output Layer"]
    D -. "Audit / Hydration / Re-sync" .-> A

    style A fill:#101B35,stroke:#00F5FF,color:#FFFFFF
    style B fill:#17142E,stroke:#9D4EDD,color:#FFFFFF
    style C fill:#24132C,stroke:#FF4D9D,color:#FFFFFF
    style D fill:#102B2A,stroke:#00D1B2,color:#FFFFFF
```

### Repository Structure

Only real files and directories currently present in the workspace are shown:

```text
sitelog-bridge/
├── data/
│   └── sitelog_store.json              # Runtime atomic JSON store (seeded with LOG-DEMO-014)
├── demo_output/
│   └── exports/                        # Reference CSV/JSON/TXT exports for PRJ-2026-014
├── docs/
│   ├── SITELOG_BRIDGE_Cloud_Dynasty_Dossier.docx
│   ├── SITELOG_BRIDGE_Cloud_Dynasty_Dossier.pdf
│   └── generate_report.js
├── public/
│   └── assets/                         # Static public assets
├── scripts/
│   ├── build_api.mjs                   # Bundles .vercel/output Build Output API v3 + lazy chunks
│   └── verify_sitelog.ts               # Automated regression & enterprise test suite
├── src/
│   ├── components/
│   │   ├── AssistantView.tsx
│   │   ├── BrandArchitectureView.tsx
│   │   ├── CloudDynastyEmblem.tsx
│   │   ├── CommandPalette.tsx
│   │   ├── DashboardView.tsx
│   │   ├── ErrorBoundary.tsx
│   │   ├── ExportPanel.tsx
│   │   ├── GovernanceView.tsx
│   │   ├── IntelligenceView.tsx
│   │   ├── OcrIntakeView.tsx
│   │   ├── OfflineSyncBar.tsx
│   │   ├── OperationsView.tsx
│   │   ├── ProjectsCostsView.tsx
│   │   └── VoiceInputButton.tsx
│   ├── lib/
│   │   ├── aiService.ts
│   │   ├── api.ts
│   │   ├── costCodeSuggest.ts
│   │   ├── dossierExport.ts
│   │   ├── excelExport.ts
│   │   ├── exportEngine.ts
│   │   ├── integrations.ts
│   │   ├── intelligenceEngine.ts
│   │   ├── models.ts
│   │   ├── oauthHelpers.ts
│   │   ├── ocrBridge.ts
│   │   ├── offlineMediaQueue.ts
│   │   ├── offlineQueue.ts
│   │   └── service.ts
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   ├── serverApp.ts                    # Shared Express API routes & middleware
│   └── vercelEntry.ts                  # Serverless HTTP adapter for Vercel
├── .env.example
├── .gitignore
├── index.html
├── metadata.json
├── package.json
├── README.md
├── ROADMAP.md
├── server.ts                           # Local/Node dev & prod HTTP entry (port 3000)
├── tsconfig.json
├── vercel.json
└── vite.config.ts
```

---

## 📊 Engineering Experiments &amp; Benchmarks

Only verified checks executed directly in this workspace are reported below; no latency or throughput numbers are invented.

| Experiment / Check | Environment | Metric | Result |
| :--- | :--- | :--- | :--- |
| Regression &amp; Enterprise Suite (`npx tsx scripts/verify_sitelog.ts`) | Node.js `v22.24.0` | Decimal math, null rates, OCR parsing, validation, 18/10-col CSV contracts, CSV/HTML escaping, XLSX/DOCX/PDF magic headers, SHA-256 duplicate check, OCR edit history, RBAC, security headers, milestone `start_date`/`depends_on` round-trip, `/api/intelligence` health &amp; combined labor+expense variance, export gate, hydration cache, backup snapshot, `client_request_id` replay, date filters, connector `503` guard | **PASS** (exit code `0`) |
| TypeScript Static Check (`npm run lint`) | TypeScript `^5.7.2` (`tsc --noEmit`) | Type &amp; import errors | **0 errors** |
| Production Build &amp; Code Splitting (`npm run build`) | Vite `^6.0.5` + `scripts/build_api.mjs` | Main entry JS bundle vs. previous single-bundle build | **`770K` → `690K`** (`dist/assets/`); split lazy chunks: `AssistantView` `5.6K`, `IntelligenceView` `13K`, `BrandArchitectureView` `16K`, `GovernanceView` `16K`, `OperationsView` `16K`, `OcrIntakeView` `23K`, `ProjectsCostsView` `25K` |
| Live Endpoint &amp; Header Smoke Check (`curl` on port `3000`) | Local Express + Vite server | `/api/health` (with `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), `/api/intelligence`, `/api/logs`, `/` | **HTTP 200** |

*Reproducibility:* Run `npm run lint`, `npm run build`, and `npx tsx scripts/verify_sitelog.ts` after `npm install` on Node.js 22. Throughput/load benchmarks are not yet measured and remain planned.

---

## 💡 Why Use This Project?

- **Practical purpose:** Directly bridges messy field documentation (paper sheets, voice notes, photos, PDFs) to payroll-ready and job-cost-ready deliverables.
- **Honest data integrity:** Refuses to invent worker hourly rates, safety incidents, expenses, or fake API sync confirmations.
- **Developer experience:** Single-repo TypeScript stack (`server.ts` + `src/serverApp.ts` + `src/`), strict Zod validation, deterministic demo seeding (`LOG-DEMO-014`), atomic JSON persistence, and a self-contained regression suite.
- **Extensibility:** Clean modular libraries for adding export templates, CSI cost codes, OCR parsers, or swapping `SiteLogService`'s local JSON store for PostgreSQL or Firestore.
- **Use-case fit:** Built for construction teams evaluating AI-assisted daily logging workflows, office teams standardizing exports, or engineers extending a full-stack operations platform.

---

## 🗺️ Roadmap

See [`ROADMAP.md`](./ROADMAP.md) for detailed scope notes.

- [x] Full-stack TypeScript platform preserving 18-col Payroll CSV, 10-col Job-Cost CSV, JSON, TXT, 16 CSI cost codes, and `PRJ-2026-014` (`LOG-DEMO-014`)
- [x] Site Intelligence &amp; Risk Center (`GET /api/intelligence`), combined labor+expense budget variance, Gantt milestone timeline (`start_date` / `depends_on`), `Ctrl/Cmd+K` Command Palette, collapsible sidebar, and lazy-loaded view chunks
- [x] Express response protection headers, partitioned cookies, sliding-window rate limits, and caught inline async UI error handling
- [x] Offline `localStorage` daily-log draft queue (`client_request_id` replay), IndexedDB binary photo/PDF queue, and `POST /api/logs/hydrate` cold-start recovery
- [x] Standalone binary Word (`.docx`), PDF (`.pdf`), and Excel (`.xlsx`) export generators with fetch-based blob downloads
- [x] Live OAuth 2.0 / REST API connector plumbing &amp; CSV templates for ADP, Paychex, QuickBooks, Sage, and Procore
- [x] Cloud Dynasty dual-theme design system, five-font typography, original emblem, and Seven Pillars view
- [ ] Hosted persistence (**Cloud SQL / PostgreSQL** or **Firebase / Firestore**) and durable object storage for uploaded site media
- [ ] Production user authentication (SSO/OAuth or email/password sessions) replacing the `x-sitelog-role` preview header
- [ ] Live provider credential onboarding, webhook confirmation listeners, and background retry queues for ERP connectors
- [ ] Service Worker app-shell caching and multi-device conflict resolution for low-signal job sites
- [ ] Measured load/latency benchmarks and batch multi-page PDF bounding-box review

*Roadmap items are intentions, not delivery commitments.*

---

## ❓ Frequently Asked Questions (FAQ)

**What is SITELOG BRIDGE?**
A full-stack construction daily logging, AI-assisted OCR, workforce/cost tracking, safety/equipment/materials management, and multi-format export platform built under Cloud Dynasty.

**Is this project free or open source?**
This repository is kept open to explore and experiment with. No formal `LICENSE` file has been added yet; third-party npm dependencies remain under their respective open-source licenses.

**How can I install it?**
Follow the [Installation](#-installation) and [How to Use](#-how-to-use) sections (`npm install`, copy `.env.example` to `.env`, then `npm run dev`).

**Can developers contribute?**
Please open an issue or discussion to coordinate before submitting pull requests, as no standalone `CONTRIBUTING.md` file is configured yet.

**Is it suitable for beginners?**
Basic familiarity with Node.js, TypeScript, React, and REST APIs is recommended. You can explore the seeded `LOG-DEMO-014` demo log immediately without configuring any external API keys.

**Does it support APIs or integrations?**
Yes. Core daily logging, offline heuristic text OCR, validation, dashboards, CSV/JSON/TXT/XLSX/DOCX/PDF/HTML exports, and downloadable ERP templates work out of the box. Gemini multimodal OCR/Assistant (`GEMINI_API_KEY`) and live OAuth 2.0 ERP sync endpoints (ADP, Paychex, QuickBooks, Sage, Procore) are implemented and honestly return HTTP `503` naming the missing secret until credentials are supplied.

---

## 🤝 Contributing

Contributions, suggestions, documentation improvements, and bug reports are welcome via GitHub Issues and Discussions (note: a dedicated `CONTRIBUTING.md` file has not been added yet):

1. Check existing issues and discussions first.
2. Fork the repository.
3. Create a focused feature or fix branch.
4. Make changes and add or update assertions in `scripts/verify_sitelog.ts`.
5. Run `npm run lint`, `npm run build`, and `npx tsx scripts/verify_sitelog.ts`.
6. Open a pull request with a clear explanation.

---

## 🐛 Issues and Feedback

Found a bug or have a feature request?

- Search existing issues at [Vedrathod21/sitelog-bridge/issues](https://github.com/Vedrathod21/sitelog-bridge/issues) before opening a new one.
- Include steps to reproduce, expected behavior, actual behavior, environment details, and relevant sanitized logs.
- **Do not** publish credentials, personal data, or security-sensitive information in public issues.

---

## 📄 License

No `LICENSE` file has been added to this repository yet. The project is kept open for viewing, learning, and experimentation while a license file is decided. Third-party npm dependencies remain subject to their respective open-source licenses.

---

## ⭐ Support

If this project is useful:

- ⭐ Star the repository.
- 🍴 Fork it and experiment.
- 🐛 Report reproducible issues.
- 💡 Suggest improvements.
- 📣 Share it with developers who may benefit.

<div align="center">
  <p><strong>BUILD · EXPERIMENT · ITERATE · SHARE</strong></p>
  <p><sub>SITELOG BRIDGE — Beyond Boundaries. Beyond Time.</sub></p>
  <p><a href="#-sitelog-bridge">⬆ Back to top</a></p>
</div>

---

## 👤 Author &amp; Credits

**Rathod Ved Manishkumar**
Independent technology enthusiast exploring AI, software development, automation, and open-source innovation.

- **GitHub:** [https://github.com/Vedrathod21](https://github.com/Vedrathod21)
- **LinkedIn:** [https://www.linkedin.com/in/ved-rathod-583b6b37a/](https://www.linkedin.com/in/ved-rathod-583b6b37a/)
- **Email:** vedrathod2003@gmail.com
- **Blog:** [https://vedrathod2003.blogspot.com](https://vedrathod2003.blogspot.com)
- **Instagram:** [https://www.instagram.com/vx_dyncarch_21/](https://www.instagram.com/vx_dyncarch_21/)

### Acknowledgements

Built using open-source packages including React, Vite, Express, TypeScript, Tailwind CSS, Recharts, Lucide React, Zod, `@google/genai`, `exceljs`, `docx`, `pdfkit`, and `cookie-parser`.

<!-- ========================= SEO & PUBLISHING CHECKLIST ========================= -->
<!--
Primary keyword: construction daily log platform
Secondary keywords: construction OCR timesheet, payroll job-cost export, site operations management
Technology keywords: TypeScript, React, Vite, Express, Node.js, Tailwind CSS, Gemini API
Use-case keywords: field-to-office reporting, offline construction logs, ADP Paychex QuickBooks Sage Procore integration
SEO note: GitHub repository descriptions, topics, README content, and social preview can improve clarity and discoverability. They do not guarantee search ranking. Do not add hidden keyword stuffing or misleading metadata.
-->
<!-- End of README -->
