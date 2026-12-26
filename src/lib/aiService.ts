import { GoogleGenAI } from '@google/genai';
import type { CostCode, Worker } from './models.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Attach an API key in Settings > Secrets to enable AI OCR and the Site Assistant.',
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface GeminiOcrResponse {
  project_id: string | null;
  project_name: string | null;
  log_date: string | null;
  weather: string | null;
  temperature: string | null;
  superintendent: string | null;
  work_performed: string;
  delays: string;
  safety_notes: string;
  equipment: string;
  materials_received: string;
  raw_text: string;
  overall_confidence: number;
  flagged_fields: string[];
  entries: Array<{
    name: string;
    employee_id: string | null;
    cost_code: string;
    hours_regular: number;
    hours_ot: number;
    hours_dt: number;
    confidence: number;
    review_note: string | null;
  }>;
}

export async function extractDocumentWithGemini(params: {
  base64Data: string;
  mimeType: string;
  filename: string;
  workers: Worker[];
  costCodes: CostCode[];
}): Promise<GeminiOcrResponse> {
  const ai = getClient();

  const workerList = params.workers
    .map((w) => `${w.employee_id}: ${w.name} (${w.classification || 'Unspecified'})`)
    .join('\n');
  const codeList = params.costCodes
    .map((c) => `${c.code}: ${c.description}`)
    .join('\n');

  const isPdf = params.mimeType === 'application/pdf';
  const contentBlock = isPdf
    ? {
        type: 'document' as const,
        mime_type: 'application/pdf',
        data: params.base64Data,
      }
    : {
        type: 'image' as const,
        mime_type: params.mimeType,
        data: params.base64Data,
      };

  const prompt = `Analyze this construction daily site log / timesheet document (${params.filename}).
Extract ONLY information that is genuinely visible in the document.
CRITICAL INTEGRITY RULES:
- NEVER invent, guess, or fabricate missing workers, hours, dates, cost codes, or notes.
- If a field is unreadable, ambiguous, or missing, leave it empty/null and list it in "flagged_fields".
- Match workers against the known roster ONLY when the name clearly matches:
${workerList}
- Match cost codes against the known list ONLY when clearly written:
${codeList}
- Return numeric confidence scores from 0.0 to 1.0 for overall_confidence and each entry.
- Set log_date in YYYY-MM-DD format if clearly readable, otherwise null.
- Preserve a faithful transcription in raw_text.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      contentBlock,
      { type: 'text', text: prompt },
    ],
    system_instruction:
      'You are a precision construction document OCR extraction engine. Accuracy and honesty outweigh completeness. Never fabricate values.',
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          project_id: { type: ['string', 'null'] },
          project_name: { type: ['string', 'null'] },
          log_date: { type: ['string', 'null'] },
          weather: { type: ['string', 'null'] },
          temperature: { type: ['string', 'null'] },
          superintendent: { type: ['string', 'null'] },
          work_performed: { type: 'string' },
          delays: { type: 'string' },
          safety_notes: { type: 'string' },
          equipment: { type: 'string' },
          materials_received: { type: 'string' },
          raw_text: { type: 'string' },
          overall_confidence: { type: 'number' },
          flagged_fields: { type: 'array', items: { type: 'string' } },
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                employee_id: { type: ['string', 'null'] },
                cost_code: { type: 'string' },
                hours_regular: { type: 'number' },
                hours_ot: { type: 'number' },
                hours_dt: { type: 'number' },
                confidence: { type: 'number' },
                review_note: { type: ['string', 'null'] },
              },
              required: ['name', 'cost_code', 'hours_regular', 'hours_ot', 'hours_dt', 'confidence'],
            },
          },
        },
        required: ['raw_text', 'overall_confidence', 'flagged_fields', 'entries', 'work_performed', 'delays', 'safety_notes'],
      },
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini OCR returned an empty response for this document.');
  }
  const parsed = JSON.parse(text) as GeminiOcrResponse;
  return parsed;
}

export async function runSiteAssistant(params: {
  question: string;
  mode: 'qa' | 'daily_summary' | 'weekly_report' | 'anomaly_review';
  contextJson: string;
}): Promise<{ answer: string; model: string }> {
  const ai = getClient();

  const modeDirectives: Record<typeof params.mode, string> = {
    qa: 'Answer the user question concisely using only the provided live project records.',
    daily_summary:
      'Generate a structured daily site operations summary covering workforce hours, work performed, delays, safety records, and missing information.',
    weekly_report:
      'Generate an executive progress and labour summary across the available dates, highlighting trends, cost-code concentration, delays, and pending approvals.',
    anomaly_review:
      'Audit the records for unusual hours, missing cost codes, duplicate entries, low-confidence OCR fields, delays, and open safety items, with concrete human-review recommendations.',
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: `You are the SITELOG BRIDGE Construction Site Assistant (powered by Cloud Dynasty).
STRICT GROUNDING RULES:
- Base EVERY claim, metric, date, worker name, cost code, and financial value strictly on the JSON records provided below.
- Cite specific project IDs, log IDs, dates, or cost codes whenever referencing records.
- If a metric or answer is NOT present in the records (for example, unconfigured hourly pay rates or empty expenses), explicitly say "Not recorded in current workspace data."
- Never fabricate activity, never invent rates, and never claim to approve payroll or alter records.
- Keep output crisp, well-structured in clean Markdown headings/bullets, and directly actionable for site managers.`,
    input: `${modeDirectives[params.mode]}\n\nUser request: ${params.question}\n\nActual workspace database records (JSON):\n${params.contextJson}`,
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('AI Site Assistant returned an empty response.');
  }
  return { answer, model: 'gemini-helium' };
}
