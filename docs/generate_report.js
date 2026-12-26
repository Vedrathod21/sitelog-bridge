const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
        Header, Footer, AlignmentType, HeadingLevel, BorderStyle, WidthType,
        ShadingType, PageNumber, LevelFormat } = require('docx');
const fs = require('fs');

const CD = {
  black: "030509",
  midnight: "080F1D",
  ivory: "F4F3EF",
  silver: "D9E0E8",
  platinum: "AAB7C8",
  gold: "C8A96B",
  blue: "315D91",
  violet: "6550A0",
  muted: "929CAB",
  border: "252F3D",
};

const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: CD.border };
const borders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

function cell(text, opts = {}) {
  const { bold = false, fill = null, width = 2340, color = CD.ivory, align = AlignmentType.LEFT, fontSize = 18 } = opts;
  return new TableCell({
    borders: borders,
    width: { size: width, type: WidthType.DXA },
    shading: fill ? { type: ShadingType.CLEAR, fill } : undefined,
    children: [new Paragraph({
      alignment: align,
      children: [new TextRun({ text, bold, color, size: fontSize, font: "Calibri" })],
    })],
  });
}

function headerCell(text, width = 2340) {
  return cell(text, { bold: true, fill: CD.midnight, width, color: CD.gold, align: AlignmentType.CENTER, fontSize: 16 });
}

const doc = new Document({
  styles: {
    default: { document: { styles: [{ id: "Normal", run: { font: "Calibri", size: 20, color: CD.ivory } }] } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickStyle: true,
        paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0 },
        run: { font: "Georgia", size: 32, bold: true, color: CD.gold } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickStyle: true,
        paragraph: { spacing: { before: 280, after: 140 }, outlineLevel: 1 },
        run: { font: "Georgia", size: 26, bold: true, color: CD.silver } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickStyle: true,
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2 },
        run: { font: "Calibri", size: 22, bold: true, color: CD.platinum } },
    ],
  },
  sections: [{
    properties: {
      page: {
        margin: { top: 720, bottom: 720, left: 720, right: 720 },
      },
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          children: [
            new TextRun({ text: "CLOUD DYNASTY  ·  SITELOG BRIDGE", color: CD.gold, size: 16, font: "Calibri", bold: true }),
            new TextRun({ text: "    |    Beyond Boundaries. Beyond Time.", color: CD.muted, size: 14, font: "Calibri" }),
          ],
        })],
      }),
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: "SITELOG BRIDGE v1.0.0  ·  Cloud Dynasty  ·  Page ", color: CD.muted, size: 14 }),
            new TextRun({ children: [PageNumber.CURRENT], color: CD.muted, size: 14 }),
          ],
        })],
      }),
    },
    children: [
      // COVER
      new Paragraph({ spacing: { before: 600 }, children: [] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "CLOUD DYNASTY", bold: true, size: 28, color: CD.gold, font: "Georgia", allCaps: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 100 },
        children: [new TextRun({ text: "Beyond Boundaries. Beyond Time.", italics: true, size: 20, color: CD.silver, font: "Georgia" })],
      }),
      new Paragraph({ spacing: { before: 400 }, children: [] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "SITELOG BRIDGE", bold: true, size: 48, color: CD.ivory, font: "Georgia" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120 },
        children: [new TextRun({ text: "Paper-to-Digital Same-Day Field Reporting", size: 24, color: CD.platinum, font: "Calibri" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60 },
        children: [new TextRun({ text: "Payroll & Cost-Code Ready Outputs", size: 22, color: CD.muted, font: "Calibri" })],
      }),
      new Paragraph({ spacing: { before: 400 }, children: [] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "Technical Product Dossier & Delivery Report", size: 20, color: CD.silver, font: "Calibri" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80 },
        children: [new TextRun({ text: "Version 1.0.0  ·  26 December 2026", size: 18, color: CD.muted, font: "Calibri" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 200 },
        children: [new TextRun({ text: "Built on Vision. United by Purpose. Defined by Infinity.", italics: true, size: 16, color: CD.gold, font: "Georgia" })],
      }),

      // 1. OBJECTIVE
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("1. Objective")] }),
      new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({
          text: "Construction daily logs and timesheets still begin on paper or informal notes. Office teams re-enter data into payroll, job-costing and compliance systems, creating transcription errors, missing cost codes, and multi-day delays. Evidence from industry sources (ADP Construction Payroll Benchmark, contractor discovery calls) shows paper timesheet accuracy often near 58–62%, with high correction rates and “Frankenstack” re-entry friction.",
          size: 20, color: CD.ivory,
        })],
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({
          text: "SITELOG BRIDGE delivers a field-first bridge that turns paper or informal notes into structured, same-day, payroll- and cost-code-ready data without forcing a heavy new app culture onto every crew member.",
          size: 20, color: CD.ivory,
        })],
      }),

      // 2. PRODUCT VISION
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("2. Product Vision & Positioning")] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("2.1 Brand Alignment — Cloud Dynasty")] }),
      new Paragraph({
        children: [new TextRun({
          text: "SITELOG BRIDGE is branded under Cloud Dynasty architecture: Eternal Luxury × Celestial Futurism × Architectural Minimalism × Digital Sovereignty. Signature palette (Infinite Black, Midnight Navy, Cloud Silver, Dynasty Gold, Cosmic Blue, Nebula Violet) and typography principles govern all UI and documentation surfaces. Tagline: Beyond Boundaries. Beyond Time.",
          size: 20, color: CD.ivory,
        })],
      }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("2.2 Differentiation")] }),
      new Paragraph({
        children: [new TextRun({
          text: "Existing tools (Raken, Procore Timecard, ClockShark, Workyard, etc.) solve digital capture well for adopters, yet paper and hybrid workflows persist. SITELOG BRIDGE focuses on the bridge layer: accept paper (photo/OCR text) or lightweight structured entry, enforce cost-code completeness, approve in the field, and export clean packages the same day for ADP, Paychex, QuickBooks, Sage and similar systems.",
          size: 20, color: CD.ivory,
        })],
      }),

      // 3. REQUIREMENTS
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("3. Requirements Summary")] }),
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Functional")] }),
      new Paragraph({ children: [new TextRun({ text: "• Ingest paper log text (OCR simulation) or manual structured entry", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Map workers and CSI-style cost codes", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Validate missing cost codes, zero/negative hours, >24h anomalies", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Approve and export same-day payroll CSV, job-cost CSV, JSON, human summary", size: 20, color: CD.ivory })] }),
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun("Non-functional")] }),
      new Paragraph({ children: [new TextRun({ text: "• Offline-friendly core (CLI / local service)", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Transparent validation before export", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Deterministic, testable export schemas", size: 20, color: CD.ivory })] }),

      // 4. ARCHITECTURE
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("4. System Architecture")] }),
      new Paragraph({
        children: [new TextRun({
          text: "Modular Python package (sitelog_bridge) with clear separation of concerns:",
          size: 20, color: CD.ivory,
        })],
      }),
      new Paragraph({ spacing: { before: 120 }, children: [] }),
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        columnWidths: [2400, 6960],
        rows: [
          new TableRow({ children: [headerCell("Module", 2400), headerCell("Responsibility", 6960)] }),
          new TableRow({ children: [cell("models.py", { width: 2400, bold: true, color: CD.gold }), cell("TimeEntry, DailyLog, CostCode, Worker, statuses, pay types", { width: 6960 })] }),
          new TableRow({ children: [cell("ocr_bridge.py", { width: 2400, bold: true, color: CD.gold }), cell("Paper text / OCR → structured fields (heuristic + known-worker guardrails)", { width: 6960 })] }),
          new TableRow({ children: [cell("export.py", { width: 2400, bold: true, color: CD.gold }), cell("Payroll CSV, job-cost CSV, JSON, summary; validation rules", { width: 6960 })] }),
          new TableRow({ children: [cell("service.py", { width: 2400, bold: true, color: CD.gold }), cell("Orchestration: create / ingest / validate / approve / export", { width: 6960 })] }),
          new TableRow({ children: [cell("cli.py", { width: 2400, bold: true, color: CD.gold }), cell("Demo & field CLI (sitelog demo | codes | workers)", { width: 6960 })] }),
        ],
      }),

      // 5. LIBRARY UTILIZATION (Infinity Dynasty)
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("5. Library Utilization Register (Aero Nexus / Infinity Dynasty)")] }),
      new Paragraph({
        children: [new TextRun({
          text: "Relevant Master Library operations and processes applied:",
          size: 20, color: CD.ivory,
        })],
      }),
      new Paragraph({ children: [new TextRun({ text: "• O01 Discover / O02 Research / O03 Analyze — problem & market evidence", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• O04 Architect / O05 Design / O08 Build — system & product construction", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• O09 Evaluate / O10 Document — tests, validation, handoff documentation", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• P09 Prototyping / P16 Product Validation — concept → functional → verified", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• C34 Intelligent Product Prototyping / C36 Integrated AI SaaS Architecture (foundation)", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Advanced: Intent Engineering patterns for field-to-office data contracts", size: 20, color: CD.ivory })] }),

      // 6. IMPLEMENTATION
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("6. Implementation Status")] }),
      new Paragraph({
        children: [new TextRun({
          text: "A complete, tested prototype has been produced and verified in the execution environment.",
          size: 20, color: CD.ivory,
        })],
      }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("6.1 Deliverables Produced")] }),
      new Paragraph({ children: [new TextRun({ text: "• Source package: sitelog_bridge (models, ocr_bridge, export, service, cli)", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Automated tests: 13/13 passed (models, export, service integration)", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Demo run: paper sample → 5 validated crew entries → payroll/jobcost/JSON/summary", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Distribution: sitelog_bridge_demo.zip (source + tests + demo outputs)", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• This dossier (DOCX)", size: 20, color: CD.ivory })] }),

      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("6.2 Sample Payroll Export Schema")] }),
      new Paragraph({
        children: [new TextRun({
          text: "EmployeeID, EmployeeName, WorkDate, ProjectID, ProjectName, CostCode, CostCodeDescription, HoursRegular, HoursOT, HoursDT, TotalHours, PayType, Classification, Notes, Status, Source, EntryID, ApprovedBy",
          size: 16, color: CD.platinum, font: "Consolas",
        })],
      }),

      // 7. VERIFICATION
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("7. Testing & Verification")] }),
      new Paragraph({
        children: [new TextRun({
          text: "All unit and integration tests executed successfully (13 passed). Demo pipeline executed end-to-end: OCR text ingestion → structured DailyLog → validation (clean) → approval → multi-format export. Validation correctly flags missing cost codes and anomalous hours. Export files inspected and confirmed to contain correct employee, cost-code and hour values.",
          size: 20, color: CD.ivory,
        })],
      }),

      // 8. LIMITATIONS & ROADMAP
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("8. Limitations & Next Steps")] }),
      new Paragraph({ children: [new TextRun({ text: "• OCR is heuristic (known-worker + pattern based). Production should layer LLM extraction + confidence scores.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• No live payroll API connectors yet (CSV/JSON contracts are the stable interface).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Web/PWA UI and offline sync are natural Phase-2 extensions under Cloud Dynasty design system.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "• Image OCR path exists (tesseract) but requires clean paper photos; demo uses text simulation for determinism.", size: 20, color: CD.ivory })] }),

      // 9. COMPLETION SUMMARY
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("9. Execution Summary (Infinity Dynasty Protocol)")] }),
      new Paragraph({ children: [new TextRun({ text: "A. OBJECTIVE — COMPLETED: Paper-to-digital same-day field reporting with payroll/cost-code ready outputs.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "B. PROFESSIONAL ORGANIZATION — Construction operations, software engineering, product design, QA.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "C. LIBRARY UTILIZATION — Master Ops (Discover→Build→Evaluate→Document), Processes (Prototyping, Validation), Combinations (Product Prototyping).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "D. RESEARCH — Industry evidence on paper accuracy, cost-code failures, existing digital tools (cited).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "E. DESIGN & ARCHITECTURE — Modular field bridge with Cloud Dynasty brand identity.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "F. IMPLEMENTATION — Working Python package + CLI + exports (COMPLETED).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "G. INNOVATION — Bridge-first positioning that respects hybrid paper reality while producing office-ready structure.", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "H. TESTING — 13/13 tests passed; demo verified (COMPLETED).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "I. RISKS & LIMITATIONS — OCR robustness, integration connectors (documented).", size: 20, color: CD.ivory })] }),
      new Paragraph({ children: [new TextRun({ text: "J. DELIVERABLES — Source code, tests, demo ZIP, this DOCX report (COMPLETED).", size: 20, color: CD.ivory })] }),

      new Paragraph({ spacing: { before: 400 }, children: [] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "— END OF DOSSIER —", bold: true, size: 18, color: CD.gold })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80 },
        children: [new TextRun({ text: "CLOUD DYNASTY  ·  SITELOG BRIDGE", size: 16, color: CD.silver })],
      }),
    ],
  }],
});

Packer.toBuffer(doc).then(buffer => {
  fs.writeFileSync("/home/workdir/artifacts/SITELOG_BRIDGE_Cloud_Dynasty_Dossier.docx", buffer);
  console.log("DOCX written successfully");
});
