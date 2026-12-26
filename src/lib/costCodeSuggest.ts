import type { CostCode } from './models.ts';

export interface CostCodeSuggestion {
  code: string;
  description: string;
  matched_keywords: string[];
  score: number;
  basis: 'keyword_match';
}

const KEYWORD_MAP: Record<string, string[]> = {
  '01-100': ['supervision', 'superintendent', 'general conditions', 'site management', 'coordination', 'safety meeting', 'toolbox', 'inspection', 'layout'],
  '03-100': ['formwork', 'forms', 'shoring', 'deck form', 'column form', 'strip forms', 'falsework'],
  '03-200': ['rebar', 'reinforcing', 'steel bar', 'mesh', 'tie wire', 'dowels', 'reinforcement'],
  '03-300': ['concrete', 'pour', 'slab', 'placement', 'finish concrete', 'ready-mix', 'ready mix', 'footing', 'grout', 'cure'],
  '04-200': ['masonry', 'cmu', 'block', 'brick', 'mortar', 'grouting wall'],
  '05-100': ['structural steel', 'beam', 'column steel', 'welding', 'bolt', 'decking', 'ironwork', 'erection'],
  '06-100': ['carpentry', 'framing', 'wood', 'plywood', 'stud', 'blocking', 'sheathing', 'lumber'],
  '07-200': ['insulation', 'batt', 'foam', 'thermal', 'vapor barrier', 'soundproofing'],
  '08-100': ['door', 'frame', 'hardware', 'hollow metal', 'glazing', 'threshold'],
  '09-200': ['drywall', 'gypsum', 'sheetrock', 'taping', 'mudding', 'ceiling grid', 'soffit'],
  '09-900': ['paint', 'primer', 'coating', 'finish coat', 'stain', 'caulk'],
  '22-000': ['plumbing', 'pipe', 'drain', 'sanitary', 'water line', 'fixture', 'copper', 'pvc'],
  '23-000': ['hvac', 'duct', 'ductwork', 'mechanical', 'ahu', 'diffuser', 'chiller', 'boiler', 'refrigerant'],
  '26-000': ['electrical', 'conduit', 'wire', 'wiring', 'panel', 'rough-in', 'lighting', 'switch', 'receptacle', 'circuit'],
  '31-000': ['earthwork', 'excavation', 'trench', 'grading', 'backfill', 'compaction', 'soil', 'haul'],
  '32-000': ['exterior', 'paving', 'asphalt', 'curb', 'sidewalk', 'landscaping', 'fence', 'striping'],
};

/**
 * Deterministic keyword-to-CSI matcher. Works offline with zero API calls.
 * Always presented as a human-review suggestion — never auto-applied.
 */
export function suggestCostCodes(
  text: string,
  costCodes: CostCode[],
  limit = 3,
): CostCodeSuggestion[] {
  const normalized = String(text || '').toLowerCase().trim();
  if (!normalized) return [];

  const codeMap = new Map(costCodes.map((c) => [c.code, c]));
  const suggestions: CostCodeSuggestion[] = [];

  for (const [code, keywords] of Object.entries(KEYWORD_MAP)) {
    const cc = codeMap.get(code);
    if (!cc || !cc.active) continue;
    const matched = keywords.filter((kw) => normalized.includes(kw));
    if (matched.length > 0) {
      suggestions.push({
        code: cc.code,
        description: cc.description,
        matched_keywords: matched,
        score: matched.length,
        basis: 'keyword_match',
      });
    }
  }

  return suggestions
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code))
    .slice(0, limit);
}
