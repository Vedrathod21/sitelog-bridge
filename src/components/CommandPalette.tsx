import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  ClipboardList,
  HardHat,
  Layers,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { CostCode, Project, Worker } from '../lib/models.ts';
import type { DailyLogWithIssues } from '../lib/api.ts';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  meta?: string;
  action: () => void;
  icon: typeof Search;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: Array<{ id: string; label: string; icon: typeof Search }>;
  projects: Project[];
  logs: DailyLogWithIssues[];
  workers: Worker[];
  costCodes: CostCode[];
  isDark: boolean;
  onNavigate: (view: string) => void;
  onOpenLog: (logId: string) => void;
  onNewLog: () => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  open,
  onClose,
  navItems,
  projects,
  logs,
  workers,
  costCodes,
  isDark,
  onNavigate,
  onOpenLog,
  onNewLog,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const all: CommandItem[] = [
      {
        id: 'act-new-log',
        group: 'Quick Actions',
        label: 'Create New Daily Log',
        meta: 'Open modal',
        icon: Plus,
        action: () => {
          onClose();
          onNewLog();
        },
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        label: isDark ? 'Switch to Eternal Ivory Light Theme' : 'Switch to Celestial Sovereignty Dark Theme',
        meta: 'Appearance',
        icon: isDark ? Sun : Moon,
        action: () => {
          onToggleTheme();
          onClose();
        },
      },
      ...navItems.map((n) => ({
        id: `nav-${n.id}`,
        group: 'Navigation',
        label: n.label,
        meta: 'Open view',
        icon: n.icon,
        action: () => {
          onNavigate(n.id);
          onClose();
        },
      })),
      ...projects.map((p) => ({
        id: `prj-${p.project_id}`,
        group: 'Projects',
        label: `${p.project_id} — ${p.project_name}`,
        meta: p.status.replace('_', ' '),
        icon: Briefcase,
        action: () => {
          onNavigate('projects');
          onClose();
        },
      })),
      ...logs.slice(0, 15).map((l) => ({
        id: `log-${l.log_id}`,
        group: 'Daily Logs',
        label: `${l.log_date} · ${l.project_id} (${l.total_crew_hours.toFixed(1)}h)`,
        meta: `${l.status} · #${l.log_id}`,
        icon: ClipboardList,
        action: () => {
          onOpenLog(l.log_id);
          onClose();
        },
      })),
      ...workers.slice(0, 15).map((w) => ({
        id: `wk-${w.employee_id}`,
        group: 'Workforce',
        label: `${w.name} (${w.employee_id})`,
        meta: w.classification || 'Worker',
        icon: HardHat,
        action: () => {
          onNavigate('workforce');
          onClose();
        },
      })),
      ...costCodes.slice(0, 16).map((c) => ({
        id: `cc-${c.code}`,
        group: 'Cost Codes',
        label: `${c.code} — ${c.description}`,
        meta: c.phase || 'CSI',
        icon: Layers,
        action: () => {
          onNavigate('codes');
          onClose();
        },
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 18);
    return all
      .filter((it) => `${it.group} ${it.label} ${it.meta || ''}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [query, navItems, projects, logs, workers, costCodes, isDark, onClose, onNavigate, onOpenLog, onNewLog, onToggleTheme]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (items.length ? (idx + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => (items.length ? (idx - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-20 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-[var(--cd-border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--cd-accent)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a view, project, daily log, worker, or cost code..."
            className="w-full bg-transparent text-sm text-[var(--cd-text)] placeholder:text-[var(--cd-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--cd-text-muted)]">
              No matching views, records, or actions.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.action}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs transition ${
                    selected
                      ? 'bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                      : 'text-[var(--cd-text-secondary)] hover:bg-[var(--cd-surface-subtle)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-[var(--cd-accent)]' : 'text-[var(--cd-text-muted)]'}`} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.label}</div>
                      <div className="text-[10px] text-[var(--cd-text-muted)]">
                        {item.group}
                        {item.meta ? ` · ${item.meta}` : ''}
                      </div>
                    </div>
                  </div>
                  {selected && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--cd-accent)]" />}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-4 py-2 font-label text-[10px] text-[var(--cd-text-muted)]">
          <span>Use ↑↓ to navigate · Enter to open · Esc to close</span>
          <span>Ctrl / Cmd + K</span>
        </div>
      </div>
    </div>
  );
}
