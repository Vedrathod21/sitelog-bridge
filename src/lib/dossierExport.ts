import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import PDFDocument from 'pdfkit';
import type {
  CostCodeBudget,
  DailyLog,
  PayrollPolicy,
  ProjectExpense,
  SafetyRecord,
  Worker,
} from './models.ts';
import {
  computeEntryLaborCostCents,
  computeTotalHours,
  formatCurrency,
} from './models.ts';

export interface DossierParams {
  log: DailyLog;
  workers: Worker[];
  policy: PayrollPolicy;
  budgets: CostCodeBudget[];
  expenses: ProjectExpense[];
  safetyRecords?: SafetyRecord[];
  issues: string[];
}

const NAVY_HEX = '080F1D';
const GOLD_HEX = 'C8A96B';
const SLATE_HEX = '475569';
const BORDER_HEX = 'CBD5E1';
const LIGHT_BG_HEX = 'F8FAFC';

function computeCostSummary(params: DossierParams) {
  const { log, workers, policy, budgets, expenses } = params;
  const workerMap = new Map(workers.map((w) => [w.employee_id, w]));
  const hoursByCode = new Map<string, number>();
  const laborByCode = new Map<string, number>();
  let totalLaborCents = 0;
  let hasConfiguredRate = false;

  for (const e of log.entries) {
    const code = e.cost_code || '(unassigned)';
    hoursByCode.set(code, (hoursByCode.get(code) ?? 0) + computeTotalHours(e));
    const lc = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), policy);
    if (lc !== null) {
      hasConfiguredRate = true;
      totalLaborCents += lc;
      laborByCode.set(code, (laborByCode.get(code) ?? 0) + lc);
    }
  }

  const budgetByCode = new Map(
    budgets.filter((b) => b.project_id === log.project_id).map((b) => [b.cost_code, b.budget_cents]),
  );
  const expenseByCode = new Map<string, number>();
  let totalExpenseCents = 0;
  for (const exp of expenses.filter((x) => x.project_id === log.project_id)) {
    totalExpenseCents += exp.amount_cents;
    expenseByCode.set(exp.cost_code, (expenseByCode.get(exp.cost_code) ?? 0) + exp.amount_cents);
  }

  const allCodes = Array.from(
    new Set([...hoursByCode.keys(), ...budgetByCode.keys(), ...expenseByCode.keys()]),
  ).sort();

  const rows = allCodes.map((code) => ({
    code,
    hours: Math.round((hoursByCode.get(code) ?? 0) * 100) / 100,
    budget_cents: budgetByCode.has(code) ? budgetByCode.get(code)! : null,
    labor_cents: laborByCode.has(code) ? laborByCode.get(code)! : null,
    expense_cents: expenseByCode.get(code) ?? 0,
  }));

  const regTotal = Math.round(log.entries.reduce((s, e) => s + e.hours_regular, 0) * 100) / 100;
  const otTotal = Math.round(log.entries.reduce((s, e) => s + e.hours_ot, 0) * 100) / 100;
  const dtTotal = Math.round(log.entries.reduce((s, e) => s + e.hours_dt, 0) * 100) / 100;

  return {
    workerMap,
    rows,
    totalLaborCents: hasConfiguredRate ? totalLaborCents : null,
    totalExpenseCents,
    regTotal,
    otTotal,
    dtTotal,
  };
}

function docxCell(
  text: string,
  options: {
    bold?: boolean;
    color?: string;
    fill?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    widthPct?: number;
    size?: number;
  } = {},
): TableCell {
  return new TableCell({
    width: options.widthPct ? { size: options.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: options.fill ? { type: ShadingType.CLEAR, fill: options.fill } : undefined,
    margins: { top: 80, bottom: 80, left: 110, right: 110 },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    },
    children: [
      new Paragraph({
        alignment: options.align || AlignmentType.LEFT,
        children: [
          new TextRun({
            text: text || '—',
            bold: options.bold,
            color: options.color || '0F172A',
            size: options.size || 18,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function docxSectionHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: GOLD_HEX, space: 4 },
    },
    children: [
      new TextRun({
        text: title,
        bold: true,
        color: NAVY_HEX,
        size: 24,
        font: 'Calibri',
      }),
    ],
  });
}

export async function buildDailyLogDocxBuffer(params: DossierParams): Promise<Buffer> {
  const { log, policy, issues, safetyRecords = [] } = params;
  const { workerMap, rows, totalLaborCents, totalExpenseCents, regTotal, otTotal, dtTotal } =
    computeCostSummary(params);
  const projectSafety = safetyRecords.filter(
    (s) => s.project_id === log.project_id,
  );
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  const headerBand = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: NAVY_HEX },
            margins: { top: 200, bottom: 200, left: 260, right: 260 },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
              left: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
              right: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
              bottom: { style: BorderStyle.SINGLE, size: 24, color: GOLD_HEX },
            },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'CLOUD DYNASTY  ·  SITELOG BRIDGE',
                    bold: true,
                    color: GOLD_HEX,
                    size: 18,
                    characterSpacing: 60,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 80, after: 40 },
                children: [
                  new TextRun({
                    text: `Daily Construction Operations Dossier — ${log.project_name}`,
                    bold: true,
                    color: 'FFFFFF',
                    size: 32,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Project ${log.project_id}  |  Log #${log.log_id}  |  Date ${log.log_date}  |  Status: ${log.status.toUpperCase()}`,
                    color: 'CBD5E1',
                    size: 18,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const metaRows: Array<[string, string, string, string]> = [
    ['Project ID', log.project_id, 'Log Date', log.log_date],
    ['Superintendent', log.superintendent || 'Not recorded', 'Weather', `${log.weather || 'Not recorded'} ${log.temperature || ''}`.trim()],
    ['Source Channel', log.source, 'Record Status', log.status.toUpperCase()],
    ['Regular / OT / DT', `${regTotal.toFixed(2)}h / ${otTotal.toFixed(2)}h / ${dtTotal.toFixed(2)}h`, 'Total Crew Hours', `${log.total_crew_hours.toFixed(2)} h`],
    [
      'Labor Cost (Configured)',
      totalLaborCents !== null ? formatCurrency(totalLaborCents, policy.currency) : 'Rates not configured',
      'Project Expenses',
      formatCurrency(totalExpenseCents, policy.currency),
    ],
    [
      'Payroll Policy',
      `${policy.policy_name} (OT ${policy.ot_multiplier}x / DT ${policy.dt_multiplier}x)`,
      'Generated',
      generatedAt,
    ],
  ];

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: metaRows.map(
      ([k1, v1, k2, v2]) =>
        new TableRow({
          children: [
            docxCell(k1, { bold: true, fill: LIGHT_BG_HEX, color: NAVY_HEX, widthPct: 20, size: 17 }),
            docxCell(v1, { widthPct: 30, size: 17 }),
            docxCell(k2, { bold: true, fill: LIGHT_BG_HEX, color: NAVY_HEX, widthPct: 20, size: 17 }),
            docxCell(v2, { widthPct: 30, size: 17 }),
          ],
        }),
    ),
  });

  const crewHeader = new TableRow({
    tableHeader: true,
    children: [
      docxCell('Emp ID', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, widthPct: 10 }),
      docxCell('Worker Name', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, widthPct: 22 }),
      docxCell('Cost Code', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, widthPct: 12 }),
      docxCell('Reg (h)', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 9 }),
      docxCell('OT (h)', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 9 }),
      docxCell('DT (h)', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 9 }),
      docxCell('Total (h)', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 10 }),
      docxCell('Labor Cost', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 19 }),
    ],
  });

  const crewBody = log.entries.map((e, idx) => {
    const fill = idx % 2 === 1 ? LIGHT_BG_HEX : undefined;
    const lc = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), policy);
    return new TableRow({
      children: [
        docxCell(e.employee_id, { fill, size: 17 }),
        docxCell(`${e.employee_name}${e.review_flagged ? ' [REVIEW]' : ''}`, { fill, size: 17 }),
        docxCell(e.cost_code || 'MISSING', { fill, size: 17 }),
        docxCell(e.hours_regular.toFixed(2), { fill, align: AlignmentType.RIGHT, size: 17 }),
        docxCell(e.hours_ot.toFixed(2), { fill, align: AlignmentType.RIGHT, size: 17 }),
        docxCell(e.hours_dt.toFixed(2), { fill, align: AlignmentType.RIGHT, size: 17 }),
        docxCell(computeTotalHours(e).toFixed(2), { fill, bold: true, align: AlignmentType.RIGHT, size: 17 }),
        docxCell(
          lc !== null ? formatCurrency(lc, policy.currency) : 'Rate unset',
          { fill, align: AlignmentType.RIGHT, size: 17, color: lc !== null ? '0F172A' : SLATE_HEX },
        ),
      ],
    });
  });

  const crewTotalRow = new TableRow({
    children: [
      docxCell('', { fill: LIGHT_BG_HEX, bold: true }),
      docxCell(`Crew Total (${log.entries.length} entries)`, { fill: LIGHT_BG_HEX, bold: true }),
      docxCell('', { fill: LIGHT_BG_HEX }),
      docxCell(regTotal.toFixed(2), { fill: LIGHT_BG_HEX, bold: true, align: AlignmentType.RIGHT }),
      docxCell(otTotal.toFixed(2), { fill: LIGHT_BG_HEX, bold: true, align: AlignmentType.RIGHT }),
      docxCell(dtTotal.toFixed(2), { fill: LIGHT_BG_HEX, bold: true, align: AlignmentType.RIGHT }),
      docxCell(log.total_crew_hours.toFixed(2), { fill: LIGHT_BG_HEX, bold: true, align: AlignmentType.RIGHT }),
      docxCell(
        totalLaborCents !== null ? formatCurrency(totalLaborCents, policy.currency) : 'Rate unset',
        { fill: LIGHT_BG_HEX, bold: true, align: AlignmentType.RIGHT },
      ),
    ],
  });

  const crewTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [crewHeader, ...crewBody, crewTotalRow],
  });

  const costTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          docxCell('Cost Code', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, widthPct: 20 }),
          docxCell('Hours', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 16 }),
          docxCell('Budget', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 22 }),
          docxCell('Labor Cost', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 21 }),
          docxCell('Expenses', { bold: true, color: GOLD_HEX, fill: NAVY_HEX, align: AlignmentType.RIGHT, widthPct: 21 }),
        ],
      }),
      ...(rows.length > 0
        ? rows.map(
            (r, idx) =>
              new TableRow({
                children: [
                  docxCell(r.code, { fill: idx % 2 === 1 ? LIGHT_BG_HEX : undefined }),
                  docxCell(r.hours.toFixed(2), { fill: idx % 2 === 1 ? LIGHT_BG_HEX : undefined, align: AlignmentType.RIGHT }),
                  docxCell(
                    r.budget_cents !== null ? formatCurrency(r.budget_cents, policy.currency) : 'Not set',
                    { fill: idx % 2 === 1 ? LIGHT_BG_HEX : undefined, align: AlignmentType.RIGHT },
                  ),
                  docxCell(
                    r.labor_cents !== null ? formatCurrency(r.labor_cents, policy.currency) : 'Rate unset',
                    { fill: idx % 2 === 1 ? LIGHT_BG_HEX : undefined, align: AlignmentType.RIGHT },
                  ),
                  docxCell(formatCurrency(r.expense_cents, policy.currency), {
                    fill: idx % 2 === 1 ? LIGHT_BG_HEX : undefined,
                    align: AlignmentType.RIGHT,
                  }),
                ],
              }),
          )
        : [
            new TableRow({
              children: [
                docxCell('No cost code entries recorded.', { widthPct: 100 }),
                docxCell(''),
                docxCell(''),
                docxCell(''),
                docxCell(''),
              ],
            }),
          ]),
    ],
  });

  const fieldNoteParagraph = (label: string, value: string) =>
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({ text: `${label}: `, bold: true, color: NAVY_HEX, size: 19, font: 'Calibri' }),
        new TextRun({ text: value || 'None recorded', color: '1E293B', size: 19, font: 'Calibri' }),
      ],
    });

  const validationParagraphs =
    issues.length === 0
      ? [
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: 'Clean — zero payroll or cost-code validation warnings detected.',
                color: '047857',
                bold: true,
                size: 19,
                font: 'Calibri',
              }),
            ],
          }),
        ]
      : issues.map(
          (iss) =>
            new Paragraph({
              spacing: { after: 60 },
              bullet: { level: 0 },
              children: [
                new TextRun({ text: iss, color: 'B45309', size: 18, font: 'Calibri' }),
              ],
            }),
        );

  const safetyParagraphs =
    projectSafety.length === 0
      ? [
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: 'No formal safety incidents or inspections recorded for this project.',
                color: SLATE_HEX,
                size: 18,
                font: 'Calibri',
              }),
            ],
          }),
        ]
      : projectSafety.slice(0, 10).map(
          (s) =>
            new Paragraph({
              spacing: { after: 60 },
              bullet: { level: 0 },
              children: [
                new TextRun({
                  text: `[${s.record_date} · ${s.type} · ${s.severity} · ${s.status}] ${s.title}`,
                  bold: true,
                  size: 18,
                  color: NAVY_HEX,
                  font: 'Calibri',
                }),
                new TextRun({
                  text: s.corrective_action ? ` — Corrective action: ${s.corrective_action}` : '',
                  size: 18,
                  color: SLATE_HEX,
                  font: 'Calibri',
                }),
              ],
            }),
        );

  const approver = log.entries.find((e) => e.approved_by)?.approved_by || null;
  const approvedAt = log.entries.find((e) => e.approved_at)?.approved_at || null;

  const doc = new Document({
    creator: 'SITELOG BRIDGE — Cloud Dynasty',
    title: `SITELOG BRIDGE Dossier ${log.project_id} ${log.log_date}`,
    description: 'Standalone Word executive site log & payroll dossier',
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `SITELOG BRIDGE  ·  ${log.project_id}  ·  ${log.log_date}`,
                    size: 15,
                    color: SLATE_HEX,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Cloud Dynasty — Beyond Boundaries. Beyond Time.  |  Page ',
                    size: 15,
                    color: SLATE_HEX,
                    font: 'Calibri',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 15, color: SLATE_HEX }),
                  new TextRun({ text: ' of ', size: 15, color: SLATE_HEX }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: SLATE_HEX }),
                ],
              }),
            ],
          }),
        },
        children: [
          headerBand,
          new Paragraph({ spacing: { after: 140 } }),
          docxSectionHeading('1. Executive Summary & Metadata'),
          metaTable,
          docxSectionHeading('2. Field Narrative & Operations'),
          fieldNoteParagraph('Work Performed', log.work_performed),
          fieldNoteParagraph('Delays & Impacts', log.delays),
          fieldNoteParagraph('Safety Notes', log.safety_notes),
          fieldNoteParagraph('Equipment on Site', log.equipment),
          fieldNoteParagraph('Materials Received', log.materials_received),
          fieldNoteParagraph('Visitors / Inspections', log.visitors),
          docxSectionHeading(`3. Crew Timesheet Breakdown (${log.entries.length} Entries)`),
          crewTable,
          docxSectionHeading('4. Cost-Code Allocation & Variance'),
          costTable,
          docxSectionHeading('5. Validation Audit & Safety Log'),
          ...validationParagraphs,
          new Paragraph({ spacing: { before: 100 } }),
          ...safetyParagraphs,
          docxSectionHeading('6. Approval & Governance Sign-Off'),
          fieldNoteParagraph(
            'Approval Status',
            approver
              ? `Approved by ${approver}${approvedAt ? ` at ${approvedAt.replace('T', ' ').slice(0, 19)} UTC` : ''}`
              : 'Pending superintendent approval',
          ),
          fieldNoteParagraph('Data Integrity Statement', 'All values originate directly from workspace records. Missing pay rates, budgets, or incident entries are left blank rather than estimated.'),
          new Paragraph({
            spacing: { before: 360 },
            children: [
              new TextRun({
                text: 'Superintendent Signature: _______________________________     Date: _______________',
                color: NAVY_HEX,
                size: 18,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

export async function buildDailyLogPdfBuffer(params: DossierParams): Promise<Buffer> {
  const { log, policy, issues, safetyRecords = [] } = params;
  const { workerMap, rows, totalLaborCents, totalExpenseCents, regTotal, otTotal, dtTotal } =
    computeCostSummary(params);
  const projectSafety = safetyRecords.filter((s) => s.project_id === log.project_id);
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'LETTER',
      margin: 44,
      bufferPages: true,
      info: {
        Title: `SITELOG BRIDGE Dossier ${log.project_id} ${log.log_date}`,
        Author: 'SITELOG BRIDGE — Cloud Dynasty',
        Subject: `Daily Site Log & Payroll Dossier (${log.project_name})`,
      },
    });

    const chunks: Buffer[] = [];
    pdf.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const pageWidth = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
    const leftX = pdf.page.margins.left;

    // Header Banner
    pdf.rect(leftX, 36, pageWidth, 82).fill(`#${NAVY_HEX}`);
    pdf.rect(leftX, 114, pageWidth, 4).fill(`#${GOLD_HEX}`);
    pdf
      .fillColor(`#${GOLD_HEX}`)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('CLOUD DYNASTY  ·  SITELOG BRIDGE  ·  EXECUTIVE SITE DOSSIER', leftX + 16, 48, {
        characterSpacing: 1.2,
      });
    pdf
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(log.project_name || log.project_id, leftX + 16, 64, { width: pageWidth - 32 });
    pdf
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Project ${log.project_id}  |  Log #${log.log_id}  |  Date ${log.log_date}  |  Status: ${log.status.toUpperCase()}  |  Source: ${log.source}`,
        leftX + 16,
        92,
      );

    pdf.y = 136;

    const sectionTitle = (title: string) => {
      if (pdf.y > 675) pdf.addPage();
      pdf
        .fillColor(`#${NAVY_HEX}`)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(title, leftX, pdf.y);
      pdf.moveTo(leftX, pdf.y + 3).lineTo(leftX + pageWidth, pdf.y + 3).lineWidth(1.2).stroke(`#${GOLD_HEX}`);
      pdf.y += 10;
    };

    const drawKvRow = (k1: string, v1: string, k2: string, v2: string) => {
      const y = pdf.y;
      const half = pageWidth / 2;
      pdf.rect(leftX, y, pageWidth, 20).fill('#F8FAFC').stroke(`#${BORDER_HEX}`);
      pdf.fillColor(`#${NAVY_HEX}`).font('Helvetica-Bold').fontSize(8).text(k1, leftX + 6, y + 6, { width: 88 });
      pdf.fillColor('#0F172A').font('Helvetica').fontSize(8).text(v1 || '—', leftX + 94, y + 6, { width: half - 100 });
      pdf.fillColor(`#${NAVY_HEX}`).font('Helvetica-Bold').fontSize(8).text(k2, leftX + half + 6, y + 6, { width: 88 });
      pdf.fillColor('#0F172A').font('Helvetica').fontSize(8).text(v2 || '—', leftX + half + 94, y + 6, { width: half - 100 });
      pdf.y = y + 20;
    };

    sectionTitle('1. Executive Metadata');
    drawKvRow('Superintendent', log.superintendent || 'Not recorded', 'Weather', `${log.weather || '—'} ${log.temperature || ''}`.trim());
    drawKvRow('Total Crew Hours', `${log.total_crew_hours.toFixed(2)} h`, 'Reg / OT / DT', `${regTotal.toFixed(2)} / ${otTotal.toFixed(2)} / ${dtTotal.toFixed(2)} h`);
    drawKvRow(
      'Labor Cost',
      totalLaborCents !== null ? formatCurrency(totalLaborCents, policy.currency) : 'Rates unset',
      'Project Expenses',
      formatCurrency(totalExpenseCents, policy.currency),
    );
    drawKvRow('Payroll Policy', `OT ${policy.ot_multiplier}x / DT ${policy.dt_multiplier}x`, 'Generated', generatedAt);
    pdf.y += 12;

    sectionTitle('2. Field Narrative & Site Operations');
    const writeField = (label: string, val: string) => {
      if (pdf.y > 700) pdf.addPage();
      pdf.fillColor(`#${NAVY_HEX}`).font('Helvetica-Bold').fontSize(8.5).text(`${label}:`, leftX, pdf.y, { continued: true });
      pdf.fillColor('#1E293B').font('Helvetica').fontSize(8.5).text(` ${val || 'None recorded'}`, { width: pageWidth });
      pdf.y += 4;
    };
    writeField('Work Performed', log.work_performed);
    writeField('Delays', log.delays);
    writeField('Safety Notes', log.safety_notes);
    writeField('Equipment', log.equipment);
    writeField('Materials Received', log.materials_received);
    writeField('Visitors', log.visitors);
    pdf.y += 10;

    sectionTitle(`3. Crew Timesheet Breakdown (${log.entries.length} Entries)`);
    const colX = [leftX, leftX + 46, leftX + 168, leftX + 234, leftX + 278, leftX + 322, leftX + 366, leftX + 422];
    const colW = [44, 120, 62, 40, 40, 40, 52, pageWidth - 422 - 4];
    const headerY = pdf.y;
    pdf.rect(leftX, headerY, pageWidth, 18).fill(`#${NAVY_HEX}`);
    const headers = ['ID', 'Worker', 'Cost Code', 'Reg', 'OT', 'DT', 'Total', 'Labor Cost'];
    headers.forEach((h, i) => {
      pdf
        .fillColor(`#${GOLD_HEX}`)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(h, colX[i] + 4, headerY + 5, { width: colW[i] - 4, align: i >= 3 ? 'right' : 'left' });
    });
    pdf.y = headerY + 18;

    log.entries.forEach((e, idx) => {
      if (pdf.y > 700) pdf.addPage();
      const ry = pdf.y;
      if (idx % 2 === 1) pdf.rect(leftX, ry, pageWidth, 16).fill('#F8FAFC');
      const lc = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), policy);
      const vals = [
        e.employee_id,
        `${e.employee_name}${e.review_flagged ? ' *' : ''}`,
        e.cost_code || 'MISSING',
        e.hours_regular.toFixed(2),
        e.hours_ot.toFixed(2),
        e.hours_dt.toFixed(2),
        computeTotalHours(e).toFixed(2),
        lc !== null ? formatCurrency(lc, policy.currency) : 'Rate unset',
      ];
      vals.forEach((v, i) => {
        pdf
          .fillColor('#0F172A')
          .font('Helvetica')
          .fontSize(7.5)
          .text(v, colX[i] + 4, ry + 4, { width: colW[i] - 4, align: i >= 3 ? 'right' : 'left', ellipsis: true, lineBreak: false });
      });
      pdf.moveTo(leftX, ry + 16).lineTo(leftX + pageWidth, ry + 16).lineWidth(0.4).stroke(`#${BORDER_HEX}`);
      pdf.y = ry + 16;
    });

    const totY = pdf.y;
    pdf.rect(leftX, totY, pageWidth, 18).fill('#EFF6FF').stroke(`#${BORDER_HEX}`);
    const totVals = [
      '',
      `Total (${log.entries.length} entries)`,
      '',
      regTotal.toFixed(2),
      otTotal.toFixed(2),
      dtTotal.toFixed(2),
      log.total_crew_hours.toFixed(2),
      totalLaborCents !== null ? formatCurrency(totalLaborCents, policy.currency) : 'Rate unset',
    ];
    totVals.forEach((v, i) => {
      pdf
        .fillColor(`#${NAVY_HEX}`)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(v, colX[i] + 4, totY + 5, { width: colW[i] - 4, align: i >= 3 ? 'right' : 'left', lineBreak: false });
    });
    pdf.y = totY + 28;

    sectionTitle('4. Cost-Code Allocation & Variance');
    const cX = [leftX, leftX + 110, leftX + 190, leftX + 305, leftX + 415];
    const cW = [105, 76, 110, 105, pageWidth - 415 - 4];
    const cy = pdf.y;
    pdf.rect(leftX, cy, pageWidth, 18).fill(`#${NAVY_HEX}`);
    ['Cost Code', 'Hours', 'Budget', 'Labor Cost', 'Expenses'].forEach((h, i) => {
      pdf.fillColor(`#${GOLD_HEX}`).font('Helvetica-Bold').fontSize(7.5).text(h, cX[i] + 4, cy + 5, { width: cW[i] - 4, align: i >= 1 ? 'right' : 'left' });
    });
    pdf.y = cy + 18;
    rows.forEach((r, idx) => {
      if (pdf.y > 700) pdf.addPage();
      const ry = pdf.y;
      if (idx % 2 === 1) pdf.rect(leftX, ry, pageWidth, 16).fill('#F8FAFC');
      const vals = [
        r.code,
        r.hours.toFixed(2),
        r.budget_cents !== null ? formatCurrency(r.budget_cents, policy.currency) : 'Not set',
        r.labor_cents !== null ? formatCurrency(r.labor_cents, policy.currency) : 'Rate unset',
        formatCurrency(r.expense_cents, policy.currency),
      ];
      vals.forEach((v, i) => {
        pdf.fillColor('#0F172A').font('Helvetica').fontSize(7.5).text(v, cX[i] + 4, ry + 4, { width: cW[i] - 4, align: i >= 1 ? 'right' : 'left', lineBreak: false });
      });
      pdf.moveTo(leftX, ry + 16).lineTo(leftX + pageWidth, ry + 16).lineWidth(0.4).stroke(`#${BORDER_HEX}`);
      pdf.y = ry + 16;
    });
    pdf.y += 12;

    sectionTitle('5. Validation, Safety & Sign-Off');
    if (issues.length === 0) {
      pdf.fillColor('#047857').font('Helvetica-Bold').fontSize(8.5).text('Clean — zero payroll or cost-code validation warnings detected.', leftX, pdf.y);
      pdf.y += 14;
    } else {
      issues.forEach((iss) => {
        if (pdf.y > 710) pdf.addPage();
        pdf.fillColor('#B45309').font('Helvetica').fontSize(8).text(`• ${iss}`, leftX, pdf.y, { width: pageWidth });
        pdf.y += 4;
      });
    }
    if (projectSafety.length > 0) {
      pdf.y += 4;
      projectSafety.slice(0, 8).forEach((s) => {
        if (pdf.y > 710) pdf.addPage();
        pdf.fillColor('#1E293B').font('Helvetica').fontSize(8).text(
          `• [${s.record_date} · ${s.severity}] ${s.title}${s.corrective_action ? ` — ${s.corrective_action}` : ''}`,
          leftX,
          pdf.y,
          { width: pageWidth },
        );
        pdf.y += 4;
      });
    }
    const approver = log.entries.find((e) => e.approved_by)?.approved_by || null;
    pdf.y += 12;
    pdf
      .fillColor(`#${NAVY_HEX}`)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(
        approver
          ? `Approved by: ${approver}`
          : 'Approval Status: Pending superintendent sign-off',
        leftX,
        pdf.y,
      );
    pdf.y += 18;
    pdf
      .fillColor(`#${SLATE_HEX}`)
      .font('Helvetica')
      .fontSize(8)
      .text('Signature: ________________________________________     Date: ______________________', leftX, pdf.y);
    pdf.y += 14;
    pdf
      .fontSize(7.5)
      .text(
        'Integrity note: Generated strictly from live SITELOG BRIDGE workspace records. Unconfigured pay rates and budgets are omitted rather than estimated.',
        leftX,
        pdf.y,
        { width: pageWidth },
      );

    // Page numbers footer
    const range = pdf.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      pdf.switchToPage(i);
      pdf
        .fillColor(`#${SLATE_HEX}`)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `Cloud Dynasty — Beyond Boundaries. Beyond Time.  |  SITELOG BRIDGE  |  Page ${i + 1} of ${range.count}`,
          leftX,
          pdf.page.height - 30,
          { align: 'center', width: pageWidth, lineBreak: false },
        );
    }

    pdf.end();
  });
}
