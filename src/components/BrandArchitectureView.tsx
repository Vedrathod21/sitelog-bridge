import { useState } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { CloudDynastyEmblem } from './CloudDynastyEmblem.tsx';

interface BrandArchitectureViewProps {
  onNavigate: (view: string) => void;
}

const PALETTE = [
  { name: 'Infinite Black', hex: '#030509', role: 'Primary Canvas', lightText: true },
  { name: 'Midnight Navy', hex: '#080F1D', role: 'Structural Surface', lightText: true },
  { name: 'Cloud Silver', hex: '#D9E0E8', role: 'Intelligence & Secondary', lightText: false },
  { name: 'Eternal Ivory', hex: '#F4F3EF', role: 'Editorial Light & Ink', lightText: false },
  { name: 'Royal Platinum', hex: '#AAB7C8', role: 'Borders & Hairlines', lightText: false },
  { name: 'Dynasty Gold', hex: '#C8A96B', role: 'Prestige & Focus', lightText: false },
  { name: 'Cosmic Blue', hex: '#315D91', role: 'Infinity & Data', lightText: true },
  { name: 'Nebula Violet', hex: '#6550A0', role: 'Depth & Accents', lightText: true },
];

const PRINCIPLES = [
  {
    num: '01',
    title: 'Eternal',
    body: 'Timeless architectural restraint built to outlast temporary visual trends.',
  },
  {
    num: '02',
    title: 'Celestial',
    body: 'Atmosphere, orbital geometry, and spatial depth balanced with calm clarity.',
  },
  {
    num: '03',
    title: 'Sovereign',
    body: 'Commanding authority, digital independence, and unmistakable brand identity.',
  },
  {
    num: '04',
    title: 'Intelligent',
    body: 'Precision typography, tabular data discipline, and effortless field clarity.',
  },
];

const ECOSYSTEM_MODULES = [
  {
    view: 'dashboard',
    label: 'Executive Dashboard',
    meta: 'Analytics · Date Filtering · Anomalies',
    desc: 'Live project totals, cost-code hours, daily trends, and deterministic anomaly checks.',
  },
  {
    view: 'ingest',
    label: 'AI OCR & Offline Intake',
    meta: 'Gemini Multimodal · IndexedDB Queue',
    desc: 'Photo and PDF timesheet extraction with immutable SHA-256 evidence and binary offline queueing.',
  },
  {
    view: 'logs',
    label: 'Daily Site Logs & Dossiers',
    meta: 'DOCX · PDF · XLSX · CSV',
    desc: 'Same-day field reporting, voice dictation, cost-code suggestions, and standalone dossiers.',
  },
  {
    view: 'governance',
    label: 'Governance & Live APIs',
    meta: 'ADP · Paychex · QuickBooks · Sage · Procore',
    desc: '9-role RBAC permission matrix, immutable audit trail, backups, and OAuth 2.0 ERP connectors.',
  },
];

const MILESTONES = [
  {
    chapter: '01',
    title: 'SITELOG BRIDGE Foundation',
    detail: 'Migrated Vedrathod21/sitelog-bridge Python core to full-stack TypeScript preserving 18-col Payroll & 10-col Job-Cost CSV contracts.',
  },
  {
    chapter: '02',
    title: 'Enterprise Operations & Governance',
    detail: 'Delivered multi-project budgets, safety corrective actions, equipment/materials tracking, RBAC matrix, and deterministic anomaly auditing.',
  },
  {
    chapter: '03',
    title: 'Offline Field Resilience',
    detail: 'Added localStorage draft sync with idempotency keys plus IndexedDB binary photo/PDF queueing with auto-flush on reconnect.',
  },
  {
    chapter: '04',
    title: 'Standalone Dossiers & ERP Connectors',
    detail: 'Engineered binary Word (.docx) & PDF (.pdf) executive dossiers alongside OAuth 2.0 / REST connectors for ADP, Paychex, QuickBooks, Sage, and Procore.',
  },
];

const TOKEN_SNIPPET = `:root {
  --cd-black: #030509;
  --cd-midnight: #080F1D;
  --cd-surface: #101827;
  --cd-ivory: #F4F3EF;
  --cd-muted: #929CAB;
  --cd-silver: #D9E0E8;
  --cd-platinum: #AAB7C8;
  --cd-gold: #C8A96B;
  --cd-blue: #315D91;
  --cd-violet: #6550A0;
  --cd-border: #252F3D;
  --cd-heading: "Cormorant Garamond", serif;
  --cd-display: "Instrument Serif", serif;
  --cd-body: "Manrope", sans-serif;
  --cd-nav: "Space Grotesk", sans-serif;
  --cd-label: "IBM Plex Mono", monospace;
  --cd-radius: 14px;
}`;

export function BrandArchitectureView({ onNavigate }: BrandArchitectureViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // Clipboard may be blocked in sandboxed iframe
    }
  };

  return (
    <div className="cd-reveal space-y-12 pb-6">
      {/* 01 · THE ENTRANCE */}
      <section className="relative overflow-hidden rounded-[14px] border border-[var(--cd-border)] bg-[#030509] px-7 py-14 text-[#F4F3EF] sm:px-12 sm:py-20">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 60% at 80% 15%, rgba(49,93,145,0.28), transparent 65%), radial-gradient(ellipse 50% 45% at 18% 95%, rgba(101,80,160,0.22), transparent 60%), linear-gradient(180deg, #030509 0%, #080F1D 100%)',
          }}
        />
        <div className="relative z-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <p className="font-label text-[11px] tracking-[0.22em] text-[#C8A96B]">
              01 · THE ENTRANCE · CLOUD DYNASTY FOUNDING PHILOSOPHY
            </p>
            <h1 className="font-heading text-4xl font-semibold leading-[1.06] tracking-[0.02em] text-[#F4F3EF] sm:text-5xl lg:text-6xl">
              We were never made to fit the sky.
            </h1>
            <p className="font-display text-2xl italic leading-snug text-[#D9E0E8] sm:text-3xl">
              We were made to redefine infinity.
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-[#AAB7C8]">
              Built on Vision, United by Purpose, Defined by Infinity. Infinite Possibilities, One
              Eternal Dynasty — governing every screen, dossier, and field experience inside SITELOG BRIDGE.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="cd-btn-sovereign inline-flex items-center gap-2 rounded-[10px] px-5 py-2.5 text-xs font-semibold tracking-[0.04em] whitespace-nowrap"
              >
                Open Executive Dashboard
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('logs')}
                className="inline-flex items-center gap-2 rounded-[10px] border border-[#AAB7C8]/35 px-5 py-2.5 font-nav text-xs font-medium text-[#D9E0E8] whitespace-nowrap transition hover:border-[#C8A96B] hover:text-[#F4F3EF]"
              >
                Explore Daily Logs
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center lg:col-span-4">
            <CloudDynastyEmblem size={172} />
            <p className="mt-5 font-label text-[10px] tracking-[0.22em] text-[#929CAB]">
              ROYAL IN PRESENCE · FUTURISTIC IN EXECUTION
            </p>
          </div>
        </div>
      </section>

      {/* 02 · THE IDENTITY */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--cd-border)] pb-4">
          <div>
            <p className="font-label text-[11px] tracking-[0.18em] text-[var(--cd-accent)]">
              02 · THE IDENTITY
            </p>
            <h2 className="mt-1 font-heading text-3xl font-semibold text-[var(--cd-text)]">
              The DNA of a Dynasty
            </h2>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-[var(--cd-text-muted)]">
            Hybrid Eternal — balancing Celestial Sovereignty, Royal Imperial poise, and Infinite Future clarity.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map((p) => (
            <div
              key={p.num}
              className="rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 transition hover:border-[var(--cd-accent)]"
            >
              <span className="font-label text-xs text-[var(--cd-accent)]">{p.num}</span>
              <h3 className="mt-3 font-heading text-2xl font-semibold text-[var(--cd-text)]">
                {p.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--cd-text-secondary)]">
                {p.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 03 · THE EMPIRE */}
      <section className="space-y-6">
        <div className="border-b border-[var(--cd-border)] pb-4">
          <p className="font-label text-[11px] tracking-[0.18em] text-[var(--cd-accent)]">
            03 · THE EMPIRE
          </p>
          <h2 className="mt-1 font-heading text-3xl font-semibold text-[var(--cd-text)]">
            The SITELOG BRIDGE Ecosystem
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ECOSYSTEM_MODULES.map((m) => (
            <button
              key={m.view}
              type="button"
              onClick={() => onNavigate(m.view)}
              className="group flex flex-col justify-between rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 text-left transition hover:border-[var(--cd-accent)]"
            >
              <div>
                <p className="font-label text-[11px] text-[var(--cd-text-muted)]">{m.meta}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <h3 className="font-heading text-2xl font-semibold text-[var(--cd-text)]">
                    {m.label}
                  </h3>
                  <ArrowUpRight className="h-4 w-4 text-[var(--cd-accent)] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--cd-text-secondary)]">
                  {m.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 04 · THE CREATION — Palette & Typography */}
      <section className="space-y-6">
        <div className="border-b border-[var(--cd-border)] pb-4">
          <p className="font-label text-[11px] tracking-[0.18em] text-[var(--cd-accent)]">
            04 · THE CREATION
          </p>
          <h2 className="mt-1 font-heading text-3xl font-semibold text-[var(--cd-text)]">
            Celestial Sovereignty Palette &amp; Voice
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PALETTE.map((swatch) => {
            const isCopied = copiedKey === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => handleCopy(swatch.hex, swatch.hex)}
                className="overflow-hidden rounded-[12px] border border-[var(--cd-border)] bg-[var(--cd-surface)] text-left transition hover:border-[var(--cd-accent)]"
              >
                <div
                  className="flex h-20 items-end justify-between p-3"
                  style={{ backgroundColor: swatch.hex }}
                >
                  <span
                    className={`font-label text-[11px] ${
                      swatch.lightText ? 'text-[#F4F3EF]' : 'text-[#080F1D]'
                    }`}
                  >
                    {swatch.hex}
                  </span>
                  {isCopied ? (
                    <Check className={`h-3.5 w-3.5 ${swatch.lightText ? 'text-[#F4F3EF]' : 'text-[#080F1D]'}`} />
                  ) : (
                    <Copy className={`h-3 w-3 opacity-60 ${swatch.lightText ? 'text-[#F4F3EF]' : 'text-[#080F1D]'}`} />
                  )}
                </div>
                <div className="px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-[var(--cd-text)]">{swatch.name}</p>
                  <p className="text-[11px] text-[var(--cd-text-muted)]">{swatch.role}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 md:grid-cols-5">
          <div>
            <p className="font-label text-[10px] text-[var(--cd-text-muted)]">PRIMARY HEADINGS</p>
            <p className="mt-2 font-heading text-2xl font-semibold text-[var(--cd-text)]">
              Cormorant Garamond
            </p>
          </div>
          <div>
            <p className="font-label text-[10px] text-[var(--cd-text-muted)]">SECONDARY DISPLAY</p>
            <p className="mt-2 font-display text-2xl italic text-[var(--cd-text)]">
              Instrument Serif
            </p>
          </div>
          <div>
            <p className="font-label text-[10px] text-[var(--cd-text-muted)]">BODY PROSE</p>
            <p className="mt-2 text-lg font-medium text-[var(--cd-text)]">Manrope</p>
          </div>
          <div>
            <p className="font-label text-[10px] text-[var(--cd-text-muted)]">NAVIGATION</p>
            <p className="mt-2 font-nav text-lg font-medium text-[var(--cd-text)]">
              Space Grotesk
            </p>
          </div>
          <div>
            <p className="font-label text-[10px] text-[var(--cd-text-muted)]">TECHNICAL LABELS</p>
            <p className="mt-2 font-label text-base text-[var(--cd-accent)]">IBM Plex Mono</p>
          </div>
        </div>
      </section>

      {/* 05 · THE VISION — THE LIGHT REALM */}
      <section className="rounded-[14px] border border-[#D8D4CA] bg-[#F4F3EF] px-7 py-14 text-[#080F1D] sm:px-12 sm:py-20">
        <div className="mx-auto max-w-3xl space-y-5 text-center">
          <p className="font-label text-[11px] tracking-[0.2em] text-[#8F6B29]">
            A DIFFERENT DIMENSION · 05
          </p>
          <h2 className="font-heading text-3xl font-semibold leading-tight text-[#080F1D] sm:text-5xl">
            Not everything extraordinary lives in darkness.
          </h2>
          <p className="font-display text-2xl italic text-[#315D91] sm:text-3xl">
            Some things are born in light.
          </p>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#475569]">
            A space dedicated to clarity, imagination, and the limitless possibilities of creation.
            Toggle the workspace theme at any time to move seamlessly between Celestial Dark and Eternal Ivory.
          </p>
          <div className="pt-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#080F1D] bg-[#080F1D] px-6 py-2.5 font-nav text-xs font-medium tracking-[0.06em] text-[#F4F3EF] transition hover:bg-[#1E293B]"
            >
              Discover the Vision
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 06 · THE LEGACY */}
      <section className="space-y-6">
        <div className="border-b border-[var(--cd-border)] pb-4">
          <p className="font-label text-[11px] tracking-[0.18em] text-[var(--cd-accent)]">
            06 · THE LEGACY
          </p>
          <h2 className="mt-1 font-heading text-3xl font-semibold text-[var(--cd-text)]">
            Verified Engineering Milestones
          </h2>
        </div>

        <div className="divide-y divide-[var(--cd-border)] rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          {MILESTONES.map((ms) => (
            <div key={ms.chapter} className="grid grid-cols-1 gap-3 px-6 py-5 sm:grid-cols-12 sm:items-baseline">
              <span className="font-label text-xs text-[var(--cd-accent)] sm:col-span-1">
                {ms.chapter}
              </span>
              <h3 className="font-heading text-xl font-semibold text-[var(--cd-text)] sm:col-span-4">
                {ms.title}
              </h3>
              <p className="text-xs leading-relaxed text-[var(--cd-text-secondary)] sm:col-span-7">
                {ms.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 07 · THE CONNECTION — Manifesto, Tokens & Monumental Wordmark */}
      <section className="space-y-6 rounded-[14px] border border-[var(--cd-border)] bg-[#030509] px-7 py-12 text-[#F4F3EF] sm:px-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className="font-label text-[11px] tracking-[0.2em] text-[#C8A96B]">
              07 · THE CONNECTION · THE DYNASTY MANIFESTO
            </p>
            <h2 className="font-heading text-3xl font-semibold tracking-[0.06em] text-[#F4F3EF] sm:text-4xl">
              CLOUD DYNASTY
            </h2>
            <p className="font-display text-2xl italic text-[#D9E0E8]">
              Beyond Boundaries. Beyond Time.
            </p>
            <p className="font-label text-[11px] leading-relaxed tracking-[0.14em] text-[#AAB7C8]">
              BUILT ON VISION. UNITED BY PURPOSE. DEFINED BY INFINITY.
            </p>
            <ul className="space-y-1.5 pt-2 text-xs text-[#929CAB]">
              <li>The Future Has No Ceiling.</li>
              <li>An Empire of Infinite Possibilities.</li>
              <li>Where Vision Becomes Legacy.</li>
              <li>Born Beyond the Ordinary.</li>
            </ul>
          </div>

          <div className="lg:col-span-6">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-label text-[11px] text-[#AAB7C8]">
                Permanent Design Tokens (:root)
              </span>
              <button
                type="button"
                onClick={() => handleCopy('tokens', TOKEN_SNIPPET)}
                className="inline-flex items-center gap-1 rounded-md border border-[#252F3D] px-2.5 py-1 font-label text-[10px] text-[#D9E0E8] hover:border-[#C8A96B]"
              >
                {copiedKey === 'tokens' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'tokens' ? 'Copied' : 'Copy CSS'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-[10px] border border-[#252F3D] bg-[#080F1D] p-4 font-label text-[11px] leading-relaxed text-[#D9E0E8]">
              {TOKEN_SNIPPET}
            </pre>
          </div>
        </div>

        <div className="border-t border-[#252F3D] pt-8 text-center">
          <p className="font-heading text-3xl font-semibold tracking-[0.22em] text-[#F4F3EF]/90 sm:text-5xl">
            CLOUD DYNASTY
          </p>
          <p className="mt-2 font-label text-[10px] tracking-[0.2em] text-[#929CAB]">
            ETERNAL LUXURY · CELESTIAL FUTURISM · DIGITAL SOVEREIGNTY
          </p>
        </div>
      </section>
    </div>
  );
}
