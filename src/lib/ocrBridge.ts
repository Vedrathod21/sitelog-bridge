import {
  DEFAULT_COST_CODES,
  DEFAULT_WORKERS,
  createDailyLog,
  createTimeEntry,
  todayIso,
} from './models.ts';
import type {
  CostCode,
  DailyLog,
  OcrExtractionResult,
  Worker,
} from './models.ts';

const WEATHER_KEYWORDS = [
  'sunny',
  'clear',
  'cloudy',
  'rain',
  'rainy',
  'overcast',
  'windy',
  'hot',
  'cold',
];

const LINE_PATTERN =
  /([A-Za-z]+\s+[A-Za-z]+)\s+(\d+(?:\.\d+)?)\s*(?:h|hrs|hours)?\s*(?:(\d+(?:\.\d+)?)\s*ot)?\s*([0-9]{2}-[0-9]{3})?/i;

export function simulateOcrFromPaperText(
  rawText: string,
  workers: Worker[] = DEFAULT_WORKERS,
): OcrExtractionResult {
  const result: OcrExtractionResult = {
    project: null,
    date: null,
    weather: null,
    temperature: null,
    superintendent: null,
    work_performed: '',
    delays: '',
    safety_notes: '',
    entries: [],
    raw: rawText,
  };

  const lines = rawText
    .split(/\r?\n/)
    .map((ln) => ln.trim())
    .filter(Boolean);
  const textLower = rawText.toLowerCase();

  // Date pattern
  const dateMatch = rawText.match(/(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/);
  if (dateMatch) {
    result.date = dateMatch[1];
  }

  // Weather
  for (const w of WEATHER_KEYWORDS) {
    if (textLower.includes(w)) {
      result.weather = w.charAt(0).toUpperCase() + w.slice(1);
      break;
    }
  }

  // Temperature (e.g. 62F / 18C)
  const tempMatch = rawText.match(/\b(-?\d{1,3}\s*°?\s*[FC])\b/);
  if (tempMatch) {
    result.temperature = tempMatch[1].replace(/\s+/g, '');
  }

  // Superintendent / Foreman
  const superMatch = rawText.match(
    /(?:superintendent|foreman|super)[:\s]+([A-Za-z ]+)/i,
  );
  if (superMatch) {
    result.superintendent = superMatch[1].trim().split('\n')[0].slice(0, 40);
  }

  // Project
  const projectMatch = rawText.match(
    /(?:project|job|site)[:\s#]+([A-Za-z0-9\- ]+)/i,
  );
  if (projectMatch) {
    result.project = projectMatch[1].trim().split('\n')[0].slice(0, 50);
  }

  // Known worker lookup
  const knownNames = new Map<string, Worker>();
  for (const w of workers) {
    knownNames.set(w.name.toLowerCase(), w);
  }

  const matchedCrewLines = new Set<string>();

  for (const ln of lines) {
    const m = ln.match(LINE_PATTERN);
    if (!m) continue;
    let name = m[1].trim();
    let matchedWorker = knownNames.get(name.toLowerCase());
    if (!matchedWorker) {
      const firstWord = name.split(/\s+/)[0]?.toLowerCase();
      if (firstWord) {
        for (const [kn, worker] of knownNames.entries()) {
          if (kn.split(/\s+/)[0] === firstWord) {
            name = worker.name;
            matchedWorker = worker;
            break;
          }
        }
      }
    }
    if (!matchedWorker) continue;

    const reg = parseFloat(m[2] || '0');
    const ot = parseFloat(m[3] || '0');
    const code = (m[4] || '').trim();
    if (reg > 24 || ot > 16) continue;

    matchedCrewLines.add(ln);
    result.entries.push({
      name: matchedWorker.name,
      hours_regular: reg,
      hours_ot: ot,
      cost_code: code,
    });
  }

  // Fallback: search whole text for known worker names
  if (result.entries.length === 0) {
    for (const w of workers) {
      if (textLower.includes(w.name.toLowerCase())) {
        result.entries.push({
          name: w.name,
          hours_regular: 8.0,
          hours_ot: 0.0,
          cost_code: '',
        });
      }
    }
  }

  // Delays & Safety
  for (const ln of lines) {
    const low = ln.toLowerCase();
    if (!result.delays && low.includes('delay')) {
      result.delays = ln;
    }
    if (!result.safety_notes && low.includes('safety')) {
      result.safety_notes = ln;
    }
  }

  // Work performed — descriptive lines excluding headers, crew rows, delays & safety
  const skipKeywords = [
    'project',
    'date',
    'weather',
    'super',
    'foreman',
    'crew hours',
    'daily site',
    'work performed',
    'delay',
    'safety',
  ];
  const descriptive: string[] = [];
  for (const ln of lines) {
    const low = ln.toLowerCase();
    if (skipKeywords.some((k) => low.includes(k))) continue;
    if (matchedCrewLines.has(ln)) continue;
    if (ln.length > 15) {
      descriptive.push(ln);
    }
  }
  result.work_performed = descriptive.slice(0, 4).join(' ');

  return result;
}

function parseUsDate(raw: string | null): string | null {
  if (!raw) return null;
  const parts = raw.split(/[/-]/);
  if (parts.length !== 3) return null;
  const month = Number(parts[0]);
  const day = Number(parts[1]);
  let year = parts[2];
  if (year.length === 2) year = `20${year}`;
  const yr = Number(year);
  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(yr) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return `${String(yr).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function mapOcrToDailyLog(
  ocrData: OcrExtractionResult,
  projectId = 'PRJ-001',
  projectName = 'Demo Commercial Tower',
  logDate?: string | null,
  workers: Worker[] = DEFAULT_WORKERS,
  costCodes: CostCode[] = DEFAULT_COST_CODES,
): DailyLog {
  const resolvedDate = parseUsDate(ocrData.date) || logDate || todayIso();

  const codeLookup = new Map(costCodes.map((c) => [c.code, c]));
  const workerLookup = new Map(workers.map((w) => [w.name.toLowerCase(), w]));

  const entries = (ocrData.entries || []).map((ent) => {
    const name = ent.name || 'Unknown';
    const worker = workerLookup.get(name.toLowerCase());
    const empId = worker ? worker.employee_id : 'UNK';
    const classification = worker?.classification || '';
    const code = ent.cost_code || '';
    const desc = code && codeLookup.has(code) ? codeLookup.get(code)!.description : '';

    return createTimeEntry({
      employee_id: empId,
      employee_name: name,
      project_id: projectId,
      project_name: projectName,
      cost_code: code,
      cost_code_desc: desc,
      work_date: resolvedDate,
      hours_regular: Number(ent.hours_regular || 0),
      hours_ot: Number(ent.hours_ot || 0),
      classification,
      source: 'paper_photo',
      status: 'submitted',
    });
  });

  return createDailyLog({
    project_id: projectId,
    project_name: projectName,
    log_date: resolvedDate,
    weather: ocrData.weather || '',
    temperature: ocrData.temperature || null,
    superintendent: ocrData.superintendent || '',
    work_performed: ocrData.work_performed || '',
    delays: ocrData.delays || '',
    safety_notes: ocrData.safety_notes || '',
    source: 'paper_photo',
    ocr_raw_text: ocrData.raw,
    entries,
    status: 'submitted',
  });
}
