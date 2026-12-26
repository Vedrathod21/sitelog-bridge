import { useState } from 'react';
import { AlertTriangle, FileText, Send, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { Project } from '../lib/models.ts';

interface AssistantViewProps {
  projects: Project[];
  aiConfigured: boolean;
}

type AssistantMode = 'qa' | 'daily_summary' | 'weekly_report' | 'anomaly_review';

interface Message {
  role: 'user' | 'assistant';
  mode?: AssistantMode;
  text: string;
  timestamp: string;
}

const PRESETS: Array<{ mode: AssistantMode; label: string; prompt: string }> = [
  {
    mode: 'daily_summary',
    label: 'Daily Site Summary',
    prompt: 'Generate an executive daily site summary citing exact logs, crew hours, delays, and safety observations.',
  },
  {
    mode: 'weekly_report',
    label: 'Management Report',
    prompt: 'Summarize total workforce hours, cost-code concentration, pending approvals, and project health.',
  },
  {
    mode: 'anomaly_review',
    label: 'Audit & Anomaly Check',
    prompt: 'Identify unusual working hours, missing cost codes, duplicate entries, delays, or missing site metadata.',
  },
];

export function AssistantView({ projects, aiConfigured }: AssistantViewProps) {
  const [projectId, setProjectId] = useState<string>('');
  const [mode, setMode] = useState<AssistantMode>('qa');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  const submitQuery = async (q: string, nextMode: AssistantMode) => {
    if (!q.trim()) return;
    setError(null);
    setLoading(true);
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { role: 'user', mode: nextMode, text: q.trim(), timestamp: now }]);
    setQuestion('');

    try {
      const res = await api.askAssistant({
        question: q.trim(),
        mode: nextMode,
        project_id: projectId || undefined,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          mode: nextMode,
          text: res.answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--cd-text)]">
            Construction Site Assistant
          </h2>
          <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
            Every answer is strictly grounded in live workspace records. Cannot approve payroll or alter financial records.
          </p>
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]"
          aria-label="Filter assistant context by project"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.project_id} value={p.project_id}>
              {p.project_id} — {p.project_name}
            </option>
          ))}
        </select>
      </div>

      {!aiConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>
            Attach a Gemini API key in Settings &gt; Secrets to query the Site Assistant against your live project data.
          </span>
        </div>
      )}

      {/* Quick Report Triggers */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {PRESETS.map((p) => (
          <button
            key={p.mode}
            type="button"
            disabled={loading}
            onClick={() => {
              setMode(p.mode);
              submitQuery(p.prompt, p.mode);
            }}
            className="flex flex-col items-start gap-1 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-left transition hover:border-[var(--cd-accent)] disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--cd-text)]">
              <FileText className="h-3.5 w-3.5 text-[var(--cd-accent)]" />
              {p.label}
            </span>
            <span className="text-[11px] text-[var(--cd-text-muted)]">{p.prompt}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          {error}
        </div>
      )}

      {/* Transcript */}
      <div className="min-h-[260px] space-y-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
        {messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--cd-text-muted)]">
            Run a report above or ask a specific question about workers, hours, cost codes, delays, or safety logs.
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-lg border p-4 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'border-[var(--cd-accent)]/40 bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                  : 'border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[var(--cd-text-secondary)]'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-[var(--cd-text-muted)]">
                <span>{m.role === 'user' ? 'Manager Prompt' : 'SITELOG Assistant (Grounded)'}</span>
                <span>{m.timestamp}</span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{m.text}</pre>
            </div>
          ))
        )}
        {loading && (
          <div className="text-xs text-[var(--cd-text-muted)]">
            Analyzing live project records...
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuery(question, mode);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about crew hours, overtime, delays, cost codes, or open safety records..."
          className="min-w-[240px] flex-1 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-2.5 text-xs text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-5 py-2.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Ask Assistant
        </button>
      </form>
    </div>
  );
}
