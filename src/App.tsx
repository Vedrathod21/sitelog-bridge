import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Download,
  FilePlus2,
  HardHat,
  Layers,
  Menu,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScanText,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { api, getRememberedLog, setClientActor } from './lib/api.ts';
import { CloudDynastyEmblem } from './components/CloudDynastyEmblem.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import type { DailyLogWithIssues, RoleMeta } from './lib/api.ts';
import type { SiteIntelligenceReport } from './lib/intelligenceEngine.ts';
import { DEFAULT_PAYROLL_POLICY, ROLE_LABELS } from './lib/models.ts';
import type {
  AuditEvent,
  CostCode,
  CostCodeBudget,
  DailyLog,
  EquipmentItem,
  ExportHistoryRecord,
  ExportTemplateId,
  ExportTemplateSpec,
  MaterialRecord,
  PayType,
  PayrollPolicy,
  Project,
  ProjectExpense,
  ProjectMilestone,
  SafetyRecord,
  UserRole,
  Worker,
} from './lib/models.ts';
import type { DashboardMetrics } from './lib/service.ts';
import type { ExportBundle } from './lib/exportEngine.ts';
import { DashboardView } from './components/DashboardView.tsx';
import { ExportPanel } from './components/ExportPanel.tsx';

const OcrIntakeView = lazy(() =>
  import('./components/OcrIntakeView.tsx').then((m) => ({ default: m.OcrIntakeView })),
);
const AssistantView = lazy(() =>
  import('./components/AssistantView.tsx').then((m) => ({ default: m.AssistantView })),
);
const IntelligenceView = lazy(() =>
  import('./components/IntelligenceView.tsx').then((m) => ({ default: m.IntelligenceView })),
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsCostsView.tsx').then((m) => ({ default: m.ProjectsView })),
);
const CostsView = lazy(() =>
  import('./components/ProjectsCostsView.tsx').then((m) => ({ default: m.CostsView })),
);
const OperationsView = lazy(() =>
  import('./components/OperationsView.tsx').then((m) => ({ default: m.OperationsView })),
);
const GovernanceView = lazy(() =>
  import('./components/GovernanceView.tsx').then((m) => ({ default: m.GovernanceView })),
);
const BrandArchitectureView = lazy(() =>
  import('./components/BrandArchitectureView.tsx').then((m) => ({ default: m.BrandArchitectureView })),
);
import { VoiceInputButton } from './components/VoiceInputButton.tsx';
import { OfflineSyncBar } from './components/OfflineSyncBar.tsx';
import { suggestCostCodes } from './lib/costCodeSuggest.ts';
import {
  enqueueOfflineLog,
  loadOfflineQueue,
  removeOfflineDraft,
  updateOfflineDraftError,
} from './lib/offlineQueue.ts';
import type { OfflineLogDraft } from './lib/offlineQueue.ts';

type NavView =
  | 'dashboard'
  | 'intelligence'
  | 'logs'
  | 'ingest'
  | 'assistant'
  | 'projects'
  | 'costs'
  | 'workforce'
  | 'operations'
  | 'codes'
  | 'governance'
  | 'brand';

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof BarChart3 }> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'intelligence', label: 'Intelligence', icon: Activity },
  { id: 'logs', label: 'Daily Logs', icon: ClipboardList },
  { id: 'ingest', label: 'OCR Intake', icon: ScanText },
  { id: 'assistant', label: 'Site Assistant', icon: MessageSquareText },
  { id: 'projects', label: 'Projects', icon: Briefcase },
  { id: 'costs', label: 'Costs & Policy', icon: DollarSign },
  { id: 'workforce', label: 'Workforce', icon: HardHat },
  { id: 'operations', label: 'Operations', icon: Wrench },
  { id: 'codes', label: 'Cost Codes', icon: Layers },
  { id: 'governance', label: 'Governance', icon: Shield },
  { id: 'brand', label: 'Cloud Dynasty', icon: ShieldCheck },
];

const VIEW_LABELS: Record<NavView, string> = {
  dashboard: 'Executive Dashboard',
  intelligence: 'Site Intelligence',
  logs: 'Daily Site Logs',
  ingest: 'OCR & Paper Intake',
  assistant: 'Construction Site Assistant',
  projects: 'Projects & Schedule',
  costs: 'Cost Management & Policy',
  workforce: 'Workforce Roster',
  operations: 'Safety, Equipment & Materials',
  codes: 'Cost Codes',
  governance: 'Audit, Roles & Exports',
  brand: 'Brand Architecture',
};

export default function App() {
  const [view, setView] = useState<NavView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [activeRole, setActiveRole] = useState<UserRole>('super_admin');
  const [projectFilter, setProjectFilter] = useState<string>('');
  const [dashDateFrom, setDashDateFrom] = useState<string>('');
  const [dashDateTo, setDashDateTo] = useState<string>('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineLogDraft[]>(() => loadOfflineQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setScrollPct(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [roles, setRoles] = useState<RoleMeta[]>([]);
  const [templates, setTemplates] = useState<ExportTemplateSpec[]>([]);
  const [policy, setPolicy] = useState<PayrollPolicy>(DEFAULT_PAYROLL_POLICY);

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [intelligence, setIntelligence] = useState<SiteIntelligenceReport | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [logs, setLogs] = useState<DailyLogWithIssues[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<DailyLog | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [costCodes, setCostCodes] = useState<CostCode[]>([]);
  const [budgets, setBudgets] = useState<CostCodeBudget[]>([]);
  const [expenses, setExpenses] = useState<ProjectExpense[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [safetyRecords, setSafetyRecords] = useState<SafetyRecord[]>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [exportHistory, setExportHistory] = useState<ExportHistoryRecord[]>([]);

  // Log Entry form
  const [newEmpId, setNewEmpId] = useState('E001');
  const [newCostCode, setNewCostCode] = useState('03-100');
  const [newReg, setNewReg] = useState('8');
  const [newOt, setNewOt] = useState('0');
  const [newDt, setNewDt] = useState('0');
  const [newPayType, setNewPayType] = useState<PayType>('regular');
  const [newNotes, setNewNotes] = useState('');
  const [approverName, setApproverName] = useState('James Rivera');
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);

  // New log modal
  const [showNewLogModal, setShowNewLogModal] = useState(false);
  const [blankProjectId, setBlankProjectId] = useState('PRJ-2026-014');
  const [blankProjectName, setBlankProjectName] = useState('Downtown Commercial Tower');
  const [blankDate, setBlankDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [blankSuper, setBlankSuper] = useState('James Rivera');
  const [blankWeather, setBlankWeather] = useState('Clear');

  // Export panel
  const [exportBundle, setExportBundle] = useState<ExportBundle | null>(null);
  const [exportIssues, setExportIssues] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  // Cost codes form
  const [ccCode, setCcCode] = useState('');
  const [ccDesc, setCcDesc] = useState('');
  const [ccPhase, setCcPhase] = useState('');

  // Workforce form
  const [wkId, setWkId] = useState('');
  const [wkName, setWkName] = useState('');
  const [wkClass, setWkClass] = useState('');
  const [wkUnion, setWkUnion] = useState('');
  const [wkRate, setWkRate] = useState('');
  const [wkShift, setWkShift] = useState('Day');

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setBanner({ kind, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshWorkspace = useCallback(
    async (
      preferredLogId?: string,
      filterProj?: string,
      dateRange?: { from?: string; to?: string },
    ) => {
      const pf = filterProj !== undefined ? filterProj : projectFilter;
      const df = dateRange?.from !== undefined ? dateRange.from : dashDateFrom;
      const dt = dateRange?.to !== undefined ? dateRange.to : dashDateTo;
      try {
        const [
          metaRes,
          dashRes,
          intelRes,
          projRes,
          logsRes,
          ccRes,
          costsRes,
          wkRes,
          safetyRes,
          opsRes,
          auditRes,
          expRes,
        ] = await Promise.all([
          api.getMeta(),
          api.getDashboard({
            project_id: pf || undefined,
            date_from: df || undefined,
            date_to: dt || undefined,
          }),
          api.getIntelligence(pf || undefined),
          api.listProjects(),
          api.listLogs(pf || undefined),
          api.listCostCodes(),
          api.getCosts(pf || undefined),
          api.listWorkers(),
          api.listSafety(pf || undefined),
          api.getOperations(pf || undefined),
          api.getAudit(),
          api.listExportHistory(),
        ]);

        const safeRoles = Array.isArray(metaRes?.roles) ? metaRes.roles : [];
        const safeTemplates = Array.isArray(metaRes?.export_templates) ? metaRes.export_templates : [];
        const safeProjects = Array.isArray(projRes?.projects) ? projRes.projects : [];
        const safeMilestones = Array.isArray(projRes?.milestones) ? projRes.milestones : [];
        const safeLogs = Array.isArray(logsRes?.logs) ? logsRes.logs : [];
        const safeCostCodes = Array.isArray(ccRes?.cost_codes) ? ccRes.cost_codes : [];
        const safeBudgets = Array.isArray(costsRes?.budgets) ? costsRes.budgets : [];
        const safeExpenses = Array.isArray(costsRes?.expenses) ? costsRes.expenses : [];
        const safeWorkers = Array.isArray(wkRes?.workers) ? wkRes.workers : [];
        const safeSafety = Array.isArray(safetyRes?.records) ? safetyRes.records : [];
        const safeEquipment = Array.isArray(opsRes?.equipment) ? opsRes.equipment : [];
        const safeMaterials = Array.isArray(opsRes?.materials) ? opsRes.materials : [];
        const safeAudit = Array.isArray(auditRes?.events) ? auditRes.events : [];
        const safeHistory = Array.isArray(expRes?.history) ? expRes.history : [];

        setAiConfigured(Boolean(metaRes?.ai_configured));
        setRoles(safeRoles);
        setTemplates(safeTemplates);
        if (metaRes?.payroll_policy) setPolicy(metaRes.payroll_policy);
        setMetrics(dashRes?.metrics ?? null);
        setIntelligence(intelRes?.intelligence ?? null);
        setProjects(safeProjects);
        setMilestones(safeMilestones);
        setLogs(safeLogs);
        setCostCodes(safeCostCodes);
        setBudgets(safeBudgets);
        setExpenses(safeExpenses);
        setWorkers(safeWorkers);
        setSafetyRecords(safeSafety);
        setEquipment(safeEquipment);
        setMaterials(safeMaterials);
        setAuditEvents(safeAudit);
        setExportHistory(safeHistory);

        let mergedLogs = safeLogs;
        if (preferredLogId && !mergedLogs.some((l) => l.log_id === preferredLogId)) {
          const cached = getRememberedLog(preferredLogId);
          if (cached) {
            try {
              const hydrated = await api.hydrateLog(cached);
              mergedLogs = [
                { ...hydrated.log, validation_issues: hydrated.issues },
                ...mergedLogs,
              ];
              setLogs(mergedLogs);
              try {
                const freshDash = await api.getDashboard({
                  project_id: pf || undefined,
                  date_from: df || undefined,
                  date_to: dt || undefined,
                });
                if (freshDash?.metrics) setMetrics(freshDash.metrics);
              } catch {
                // non-fatal dashboard refresh
              }
            } catch {
              // ignore hydration fallback error
            }
          }
        }

        const targetId =
          preferredLogId && mergedLogs.some((l) => l.log_id === preferredLogId)
            ? preferredLogId
            : mergedLogs[0]?.log_id ?? null;

        setSelectedLogId(targetId);
        const matched = targetId ? mergedLogs.find((l) => l.log_id === targetId) ?? null : null;
        if (matched) {
          setSelectedLog(matched);
          setIssues(Array.isArray(matched.validation_issues) ? matched.validation_issues : []);
          if (matched.superintendent) setApproverName(matched.superintendent);
        } else if (targetId) {
          const detail = await api.getLog(targetId);
          setSelectedLog(detail?.log ?? null);
          setIssues(Array.isArray(detail?.issues) ? detail.issues : []);
          if (detail?.log?.superintendent) setApproverName(detail.log.superintendent);
        } else {
          setSelectedLog(null);
          setIssues([]);
        }
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to load workspace data.');
      } finally {
        setLoading(false);
      }
    },
    [notify, projectFilter, dashDateFrom, dashDateTo],
  );

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  const handleSyncOfflineQueue = useCallback(async () => {
    const items = loadOfflineQueue();
    if (items.length === 0 || syncingQueue) return;
    setSyncingQueue(true);
    let syncedCount = 0;
    for (const draft of items) {
      try {
        await api.createLog({
          ...draft.payload,
          client_request_id: draft.client_request_id,
        });
        setOfflineQueue(removeOfflineDraft(draft.client_request_id));
        syncedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        setOfflineQueue(updateOfflineDraftError(draft.client_request_id, msg));
      }
    }
    setSyncingQueue(false);
    if (syncedCount > 0) {
      await refreshWorkspace();
      notify('success', `Synced ${syncedCount} offline draft(s) without duplicates.`);
    }
  }, [notify, refreshWorkspace, syncingQueue]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleSyncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncOfflineQueue]);

  const handleRoleChange = (role: UserRole) => {
    setActiveRole(role);
    setClientActor(role, ROLE_LABELS[role]);
    notify('success', `Switched active workspace role to ${ROLE_LABELS[role]}.`);
  };

  const handleSelectLog = async (logId: string) => {
    setSelectedLogId(logId);
    const localMatch =
      logs.find((l) => l.log_id === logId) ?? getRememberedLog(logId) ?? undefined;
    if (localMatch) {
      setSelectedLog(localMatch);
      const cachedIssues =
        'validation_issues' in localMatch && Array.isArray(localMatch.validation_issues)
          ? localMatch.validation_issues
          : [];
      setIssues(cachedIssues);
      if (localMatch.superintendent) setApproverName(localMatch.superintendent);
    }
    try {
      const detail = await api.getLog(logId);
      setSelectedLog(detail.log);
      setIssues(Array.isArray(detail.issues) ? detail.issues : []);
      if (detail.log.superintendent) setApproverName(detail.log.superintendent);
    } catch (err) {
      if (!localMatch) {
        notify('error', err instanceof Error ? err.message : 'Failed to load log.');
      }
    }
  };

  const syncLogState = async (log: DailyLog, nextIssues: string[]) => {
    setSelectedLog(log);
    setIssues(nextIssues);
    setLogs((prev) =>
      prev.map((l) => (l.log_id === log.log_id ? { ...log, validation_issues: nextIssues } : l)),
    );
    try {
      const [dash, intel] = await Promise.all([
        api.getDashboard({
          project_id: projectFilter || undefined,
          date_from: dashDateFrom || undefined,
          date_to: dashDateTo || undefined,
        }),
        api.getIntelligence(projectFilter || undefined),
      ]);
      setMetrics(dash.metrics);
      setIntelligence(intel.intelligence);
    } catch {
      // non-fatal
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLog) return;
    try {
      const res = await api.addEntry(selectedLog.log_id, {
        employee_id: newEmpId,
        cost_code: newCostCode,
        hours_regular: Number(newReg || 0),
        hours_ot: Number(newOt || 0),
        hours_dt: Number(newDt || 0),
        pay_type: newPayType,
        notes: newNotes.trim(),
      });
      await syncLogState(res.log, res.issues);
      setNewNotes('');
      notify('success', `Added entry for ${res.entry.employee_name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add entry.');
    }
  };

  const handleUpdateEntry = async (
    entryId: string,
    patch: Parameters<typeof api.updateEntry>[2],
  ) => {
    if (!selectedLog) return;
    try {
      const res = await api.updateEntry(selectedLog.log_id, entryId, patch);
      await syncLogState(res.log, res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update entry.');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!selectedLog) return;
    try {
      const res = await api.deleteEntry(selectedLog.log_id, entryId);
      await syncLogState(res.log, res.issues);
      notify('success', 'Entry removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not remove entry.');
    }
  };

  const handleMetaBlur = async (
    field:
      | 'work_performed'
      | 'delays'
      | 'safety_notes'
      | 'weather'
      | 'temperature'
      | 'superintendent'
      | 'equipment'
      | 'materials_received'
      | 'visitors',
    value: string,
  ) => {
    if (!selectedLog) return;
    try {
      const res = await api.updateLog(selectedLog.log_id, { [field]: value });
      await syncLogState(res.log, res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update log.');
    }
  };

  const handleValidate = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.validateLog(selectedLog.log_id);
      setIssues(res.issues);
      if (res.valid) notify('success', 'All entries pass payroll & cost-code validation.');
      else notify('error', `Found ${res.issues.length} validation warning(s).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Validation failed.');
    }
  };

  const handleApprove = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.approveLog(
        selectedLog.log_id,
        approverName.trim() || 'Superintendent',
      );
      await syncLogState(res.log, res.issues);
      notify('success', `Approved as ${approverName.trim() || 'Superintendent'}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Approval denied or failed.');
    }
  };

  const handleOpenExport = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.previewExport(selectedLog.log_id);
      setExportBundle(res.bundle);
      setExportIssues(res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not prepare export.');
    }
  };

  const handleMarkExported = async (
    templateId: ExportTemplateId,
    overrideUnapproved = false,
  ) => {
    if (!selectedLog) return;
    setExporting(true);
    try {
      const res = await api.exportLog(selectedLog.log_id, templateId, overrideUnapproved);
      await syncLogState(res.log, res.issues);
      setExportBundle(res.bundle);
      setExportIssues(res.issues);
      const expRes = await api.listExportHistory();
      setExportHistory(expRes.history);
      notify(
        'success',
        overrideUnapproved
          ? 'Export finalized with explicit override (recorded in audit log).'
          : 'Export bundle finalized and recorded in history.',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleCreateBlankLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blankProjectId.trim() || !blankProjectName.trim()) return;
    const payload = {
      project_id: blankProjectId.trim(),
      project_name: blankProjectName.trim(),
      log_date: blankDate,
      superintendent: blankSuper.trim(),
      weather: blankWeather.trim(),
    };
    if (!navigator.onLine) {
      setOfflineQueue(enqueueOfflineLog(payload, 'Queued while offline'));
      setShowNewLogModal(false);
      notify('success', 'Saved draft offline — will sync safely when back online.');
      return;
    }
    try {
      const res = await api.createLog(payload);
      setShowNewLogModal(false);
      setView('logs');
      await refreshWorkspace(res.log.log_id);
      notify('success', `Created daily log #${res.log.log_id}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create log.';
      if (err instanceof TypeError) {
        setOfflineQueue(enqueueOfflineLog(payload, msg));
        setShowNewLogModal(false);
        notify('error', 'Network unavailable — draft saved locally for retry sync.');
      } else {
        notify('error', msg);
      }
    }
  };

  const handleSaveCostCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ccCode.trim() || !ccDesc.trim()) return;
    try {
      const res = await api.addCostCode({
        code: ccCode.trim(),
        description: ccDesc.trim(),
        phase: ccPhase.trim() || undefined,
      });
      setCostCodes(res.cost_codes);
      setCcCode('');
      setCcDesc('');
      setCcPhase('');
      notify('success', `Saved cost code ${res.cost_code.code}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save cost code.');
    }
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wkId.trim() || !wkName.trim()) return;
    try {
      const res = await api.addWorker({
        employee_id: wkId.trim(),
        name: wkName.trim(),
        classification: wkClass.trim() || null,
        union: wkUnion.trim() || null,
        default_rate: wkRate.trim() !== '' ? Number(wkRate) : null,
        shift: wkShift,
        availability: 'assigned',
      });
      setWorkers(res.workers);
      setWkId('');
      setWkName('');
      setWkClass('');
      setWkUnion('');
      setWkRate('');
      const [dash, intel] = await Promise.all([
        api.getDashboard({
          project_id: projectFilter || undefined,
          date_from: dashDateFrom || undefined,
          date_to: dashDateTo || undefined,
        }),
        api.getIntelligence(projectFilter || undefined),
      ]);
      setMetrics(dash.metrics);
      setIntelligence(intel.intelligence);
      notify('success', `Saved worker ${res.worker.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save worker.');
    }
  };

  const navigate = (next: string) => {
    setView(next as NavView);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = (collapsed = false) => (
    <div className="flex h-full flex-col justify-between p-3">
      <div>
        <div className={`mb-5 flex items-center ${collapsed ? 'justify-center' : 'justify-between gap-2 px-2'} pt-1`}>
          <button
            type="button"
            onClick={() => navigate('brand')}
            className="flex min-w-0 items-center gap-3 text-left transition hover:opacity-90"
            title="SITELOG BRIDGE — Cloud Dynasty"
          >
            <CloudDynastyEmblem size={collapsed ? 32 : 36} className="shrink-0" />
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate font-heading text-base font-semibold tracking-[0.12em] text-[var(--cd-text)]">
                  SITELOG BRIDGE
                </div>
                <p className="font-label text-[9px] tracking-[0.18em] text-[var(--cd-accent)]">
                  CLOUD DYNASTY
                </p>
              </div>
            )}
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden rounded-lg p-1 text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-subtle)] hover:text-[var(--cd-text)] lg:block"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="mb-3 hidden justify-center lg:flex">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-1.5 text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-subtle)] hover:text-[var(--cd-text)]"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                onClick={() => navigate(item.id)}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                className={`cd-nav-link flex w-full items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} rounded-lg py-2 text-xs font-medium whitespace-nowrap ${
                  active
                    ? 'bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                    : 'text-[var(--cd-text-secondary)] hover:bg-[var(--cd-surface-subtle)] hover:text-[var(--cd-text)]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--cd-accent)]' : 'text-[var(--cd-text-muted)]'}`} />
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      {!collapsed && (
        <div className="border-t border-[var(--cd-border)] px-2 pt-4">
          <p className="font-display text-sm italic text-[var(--cd-text-secondary)]">
            Beyond Boundaries. Beyond Time.
          </p>
          <p className="mt-1 font-label text-[9px] tracking-[0.14em] text-[var(--cd-text-muted)]">
            ONE ETERNAL DYNASTY
          </p>
        </div>
      )}
    </div>
  );

  const totalReg = selectedLog
    ? selectedLog.entries.reduce((s, e) => s + e.hours_regular, 0)
    : 0;
  const totalOt = selectedLog
    ? selectedLog.entries.reduce((s, e) => s + e.hours_ot, 0)
    : 0;
  const totalDt = selectedLog
    ? selectedLog.entries.reduce((s, e) => s + e.hours_dt, 0)
    : 0;

  return (
    <div className="flex min-h-screen bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop Sidebar */}
      <aside className={`hidden shrink-0 border-r border-[var(--cd-border)] bg-[var(--cd-sidebar)] transition-all duration-200 lg:block ${sidebarCollapsed ? 'w-[68px]' : 'w-60'}`}>
        <div className="sticky top-0 h-screen overflow-y-auto">
          {renderSidebarContent(sidebarCollapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-[var(--cd-border)] bg-[var(--cd-sidebar)] shadow-2xl">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-[var(--cd-text-muted)]"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            className="flex-1 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation backdrop"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar — Transparent Midnight Glass with Celestial Scroll Progress */}
        <header className="cd-glass sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--cd-border)] px-5 py-3">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] transition-all duration-150"
            style={{
              width: `${scrollPct}%`,
              background: 'linear-gradient(90deg, #315D91, #C8A96B, #6550A0)',
            }}
          />
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[var(--cd-border)] p-1.5 text-[var(--cd-text-secondary)] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-sm">
              <span className="font-label text-[11px] tracking-[0.12em] text-[var(--cd-accent)]">
                CLOUD DYNASTY
              </span>
              <span className="mx-2 text-[var(--cd-border)]">/</span>
              <span className="font-heading text-lg font-semibold tracking-[0.02em] text-[var(--cd-text)]">
                {VIEW_LABELS[view]}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <select
              value={projectFilter}
              onChange={(e) => {
                const next = e.target.value;
                setProjectFilter(next);
                refreshWorkspace(undefined, next);
              }}
              className="hidden rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 font-label text-xs text-[var(--cd-text)] sm:block"
              aria-label="Filter by project"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.project_id} value={p.project_id}>
                  {p.project_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 font-label text-xs text-[var(--cd-text-muted)] transition hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)] md:inline-flex"
              aria-label="Open command palette"
              title="Quick jump (Ctrl+K / Cmd+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
              <span className="text-[10px] opacity-70">⌘K</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="rounded-lg border border-[var(--cd-border)] p-2 text-[var(--cd-text-secondary)] transition hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)]"
              aria-label="Toggle color theme"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowNewLogModal(true)}
              className="cd-btn-sovereign inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-nav text-xs font-semibold tracking-[0.03em] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New Log
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {banner && (
          <div className="px-5 pt-4">
            <div
              className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-medium ${
                banner.kind === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {banner.kind === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                )}
                {banner.text}
              </span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-xs underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-5">
          <OfflineSyncBar
            isOnline={isOnline}
            queue={offlineQueue}
            syncing={syncingQueue}
            onSyncNow={handleSyncOfflineQueue}
            onDiscard={(id) => setOfflineQueue(removeOfflineDraft(id))}
          />
          {loading ? (
            <div className="flex h-64 items-center justify-center rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] text-sm text-[var(--cd-text-muted)]">
              Loading SITELOG BRIDGE workspace...
            </div>
          ) : view === 'dashboard' ? (
            <DashboardView
              metrics={metrics}
              policy={policy}
              isDark={isDark}
              dateFrom={dashDateFrom}
              dateTo={dashDateTo}
              onDateRangeChange={(from, to) => {
                setDashDateFrom(from);
                setDashDateTo(to);
                refreshWorkspace(undefined, undefined, { from, to });
              }}
              onOpenLog={(id) => {
                setView('logs');
                handleSelectLog(id);
              }}
              onNavigate={navigate}
            />
          ) : view === 'intelligence' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Site Intelligence...</div>}>
              <IntelligenceView
                report={intelligence}
                currency={policy.currency}
                onRefresh={() => refreshWorkspace(selectedLogId || undefined)}
                onNavigate={navigate}
              />
            </Suspense>
          ) : view === 'ingest' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading OCR Intake...</div>}>
              <OcrIntakeView
                projects={projects}
                workers={workers}
                aiConfigured={aiConfigured}
                onLogCreated={(logId, msg) => {
                  refreshWorkspace(logId).then(() => {
                    setView('logs');
                    notify('success', msg);
                  });
                }}
                onNotify={notify}
              />
            </Suspense>
          ) : view === 'assistant' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Site Assistant...</div>}>
              <AssistantView projects={projects} aiConfigured={aiConfigured} />
            </Suspense>
          ) : view === 'projects' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Projects &amp; Schedule...</div>}>
              <ProjectsView
                projects={projects}
                milestones={milestones}
                currency={policy.currency}
                onRefresh={() => refreshWorkspace(selectedLogId || undefined)}
                onNotify={notify}
              />
            </Suspense>
          ) : view === 'costs' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Costs &amp; Policy...</div>}>
              <CostsView
                projects={projects}
                costCodes={costCodes}
                budgets={budgets}
                expenses={expenses}
                varianceRows={intelligence?.cost_code_variance}
                policy={policy}
                onRefresh={() => refreshWorkspace(selectedLogId || undefined)}
                onNotify={notify}
              />
            </Suspense>
          ) : view === 'operations' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Operations...</div>}>
              <OperationsView
                projects={projects}
                safetyRecords={safetyRecords}
                equipment={equipment}
                materials={materials}
                onRefresh={() => refreshWorkspace(selectedLogId || undefined)}
                onNotify={notify}
              />
            </Suspense>
          ) : view === 'brand' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Brand Architecture...</div>}>
              <BrandArchitectureView onNavigate={navigate} />
            </Suspense>
          ) : view === 'governance' ? (
            <Suspense fallback={<div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-xs text-[var(--cd-text-muted)]">Loading Governance...</div>}>
              <GovernanceView
                events={auditEvents}
                exportHistory={exportHistory}
                templates={templates}
                roles={roles}
                activeRole={activeRole}
                onChangeRole={handleRoleChange}
              />
            </Suspense>
          ) : view === 'codes' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveCostCode}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Code</label>
                  <input value={ccCode} onChange={(e) => setCcCode(e.target.value)} placeholder="09-600" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Description</label>
                  <input value={ccDesc} onChange={(e) => setCcDesc(e.target.value)} placeholder="Flooring" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Phase</label>
                  <input value={ccPhase} onChange={(e) => setCcPhase(e.target.value)} placeholder="Finishes" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]">
                    <Plus className="h-3.5 w-3.5" /> Add Code
                  </button>
                </div>
              </form>
              <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
                    <tr>
                      <th className="px-5 py-3">Cost Code</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">Phase</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cd-border)]">
                    {costCodes.map((cc) => (
                      <tr key={cc.code} className="hover:bg-[var(--cd-surface-subtle)]">
                        <td className="px-5 py-2.5 font-mono font-semibold text-[var(--cd-accent)]">{cc.code}</td>
                        <td className="px-4 py-2.5 text-[var(--cd-text)]">{cc.description}</td>
                        <td className="px-4 py-2.5 text-[var(--cd-text-secondary)]">{cc.phase || '—'}</td>
                        <td className="px-5 py-2.5 text-emerald-600 dark:text-emerald-400">
                          {cc.active ? 'Active' : 'Inactive'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : view === 'workforce' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveWorker}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-12">
                  <p className="text-xs text-[var(--cd-text-muted)]">
                    Hourly pay rates are intentionally blank by default. Enter verified company rates only if you want labour cost calculations enabled.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Employee ID</label>
                  <input value={wkId} onChange={(e) => setWkId(e.target.value)} placeholder="E006" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Full Name</label>
                  <input value={wkName} onChange={(e) => setWkName(e.target.value)} placeholder="Worker name" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Classification</label>
                  <input value={wkClass} onChange={(e) => setWkClass(e.target.value)} placeholder="Ironworker" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-1">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Shift</label>
                  <select value={wkShift} onChange={(e) => setWkShift(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
                    <option value="Day">Day</option>
                    <option value="Swing">Swing</option>
                    <option value="Night">Night</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Rate ({policy.currency}/h)</label>
                  <input type="number" step="0.5" min="0" value={wkRate} onChange={(e) => setWkRate(e.target.value)} placeholder="Optional" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]">
                    <Plus className="h-3.5 w-3.5" /> Save Worker
                  </button>
                </div>
              </form>
              <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
                      <tr>
                        <th className="px-5 py-3">ID</th>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Classification</th>
                        <th className="px-4 py-3">Shift</th>
                        <th className="px-4 py-3">Availability</th>
                        <th className="px-5 py-3 text-right">Hourly Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cd-border)]">
                      {workers.map((w) => (
                        <tr key={w.employee_id} className="hover:bg-[var(--cd-surface-subtle)]">
                          <td className="px-5 py-2.5 font-mono font-semibold text-[var(--cd-accent)]">{w.employee_id}</td>
                          <td className="px-4 py-2.5 font-medium text-[var(--cd-text)]">{w.name}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-text-secondary)]">{w.classification || '—'}</td>
                          <td className="px-4 py-2.5 text-[var(--cd-text-secondary)]">{w.shift || 'Day'}</td>
                          <td className="px-4 py-2.5 capitalize text-[var(--cd-text-secondary)]">{(w.availability || 'assigned').replace('_', ' ')}</td>
                          <td className="px-5 py-2.5 text-right font-mono tabular-nums text-[var(--cd-text-secondary)]">
                            {w.default_rate !== null && w.default_rate !== undefined
                              ? `${w.default_rate.toFixed(2)}`
                              : 'Not set'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Daily Logs Workspace */
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <aside className="space-y-2.5 lg:col-span-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[var(--cd-text-muted)]">
                    Site Logs ({logs.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setView('ingest')}
                    className="text-xs font-medium text-[var(--cd-accent)] hover:underline"
                  >
                    Upload OCR
                  </button>
                </div>
                {logs.map((log) => {
                  const active = log.log_id === selectedLogId;
                  const issueCount = log.validation_issues?.length ?? 0;
                  return (
                    <button
                      key={log.log_id}
                      type="button"
                      onClick={() => handleSelectLog(log.log_id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-bg)]'
                          : 'border-[var(--cd-border)] bg-[var(--cd-surface)] hover:border-[var(--cd-text-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-medium text-[var(--cd-accent)]">{log.project_id}</span>
                        <span className="capitalize text-[var(--cd-text-muted)]">{log.status}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[var(--cd-text)]">
                        {log.project_name}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--cd-text-muted)]">
                        <span>{log.log_date}</span>
                        <span>{log.total_crew_hours.toFixed(1)}h · {log.entries.length} crew</span>
                      </div>
                      {issueCount > 0 && (
                        <p className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                          {issueCount} validation warning(s)
                        </p>
                      )}
                    </button>
                  );
                })}
              </aside>

              <section className="space-y-5 lg:col-span-9">
                {!selectedLog ? (
                  <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-sm text-[var(--cd-text-muted)]">
                    Select or create a daily log to begin.
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--cd-border)] pb-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cd-text-muted)]">
                            <span className="font-mono text-[var(--cd-accent)]">{selectedLog.project_id}</span>
                            <span>·</span>
                            <span className="font-mono">Log #{selectedLog.log_id}</span>
                            <span>·</span>
                            <span className="capitalize text-[var(--cd-text)]">{selectedLog.status}</span>
                            <span>·</span>
                            <span>Source: {selectedLog.source}</span>
                          </div>
                          <h2 className="mt-1 text-xl font-semibold text-[var(--cd-text)]">
                            {selectedLog.project_name}
                          </h2>
                        </div>

                        <div className="flex gap-5 text-right font-mono tabular-nums">
                          <div>
                            <p className="text-[10px] text-[var(--cd-text-muted)]">Regular</p>
                            <p className="text-base font-semibold text-[var(--cd-text)]">{totalReg.toFixed(1)}h</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--cd-text-muted)]">OT</p>
                            <p className="text-base font-semibold text-[var(--cd-accent)]">{totalOt.toFixed(1)}h</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--cd-text-muted)]">DT</p>
                            <p className="text-base font-semibold text-[var(--cd-text)]">{totalDt.toFixed(1)}h</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--cd-text-muted)]">Total</p>
                            <p className="text-base font-semibold text-[var(--cd-text)]">{selectedLog.total_crew_hours.toFixed(1)}h</p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Date</label>
                          <input
                            type="date"
                            value={selectedLog.log_date}
                            onChange={(e) => setSelectedLog({ ...selectedLog, log_date: e.target.value })}
                            onBlur={(e) => api.updateLog(selectedLog.log_id, { log_date: e.target.value }).then((r) => syncLogState(r.log, r.issues))}
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Superintendent</label>
                          <input
                            value={selectedLog.superintendent}
                            onChange={(e) => setSelectedLog({ ...selectedLog, superintendent: e.target.value })}
                            onBlur={(e) => handleMetaBlur('superintendent', e.target.value)}
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Weather</label>
                          <input
                            value={selectedLog.weather}
                            onChange={(e) => setSelectedLog({ ...selectedLog, weather: e.target.value })}
                            onBlur={(e) => handleMetaBlur('weather', e.target.value)}
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Temperature</label>
                          <input
                            value={selectedLog.temperature ?? ''}
                            placeholder="62F"
                            onChange={(e) => setSelectedLog({ ...selectedLog, temperature: e.target.value })}
                            onBlur={(e) => handleMetaBlur('temperature', e.target.value)}
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-[11px] text-[var(--cd-text-muted)]">Work Performed</label>
                            <VoiceInputButton
                              label="Dictate"
                              onTranscript={(text) => {
                                const next = selectedLog.work_performed
                                  ? `${selectedLog.work_performed.trim()} ${text}`
                                  : text;
                                setSelectedLog({ ...selectedLog, work_performed: next });
                                handleMetaBlur('work_performed', next);
                              }}
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={selectedLog.work_performed}
                            onChange={(e) => setSelectedLog({ ...selectedLog, work_performed: e.target.value })}
                            onBlur={(e) => handleMetaBlur('work_performed', e.target.value)}
                            className="w-full resize-none rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Delays / Issues</label>
                          <textarea
                            rows={2}
                            value={selectedLog.delays}
                            onChange={(e) => setSelectedLog({ ...selectedLog, delays: e.target.value })}
                            onBlur={(e) => handleMetaBlur('delays', e.target.value)}
                            className="w-full resize-none rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Safety Notes</label>
                          <textarea
                            rows={2}
                            value={selectedLog.safety_notes}
                            onChange={(e) => setSelectedLog({ ...selectedLog, safety_notes: e.target.value })}
                            onBlur={(e) => handleMetaBlur('safety_notes', e.target.value)}
                            className="w-full resize-none rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Equipment Used</label>
                          <input
                            value={selectedLog.equipment}
                            onChange={(e) => setSelectedLog({ ...selectedLog, equipment: e.target.value })}
                            onBlur={(e) => handleMetaBlur('equipment', e.target.value)}
                            placeholder="Crane, lift, pump..."
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Materials Received</label>
                          <input
                            value={selectedLog.materials_received}
                            onChange={(e) => setSelectedLog({ ...selectedLog, materials_received: e.target.value })}
                            onBlur={(e) => handleMetaBlur('materials_received', e.target.value)}
                            placeholder="Deliveries..."
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Site Visitors</label>
                          <input
                            value={selectedLog.visitors}
                            onChange={(e) => setSelectedLog({ ...selectedLog, visitors: e.target.value })}
                            onBlur={(e) => handleMetaBlur('visitors', e.target.value)}
                            placeholder="Inspectors, architect..."
                            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]"
                          />
                        </div>
                      </div>
                    </div>

                    {issues.length > 0 ? (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-100">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertTriangle className="h-4 w-4 text-amber-500" />
                          {issues.length} validation warning(s)
                        </div>
                        <ul className="mt-1 list-inside list-disc space-y-0.5">
                          {issues.map((issue, idx) => <li key={idx}>{issue}</li>)}
                        </ul>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        All {selectedLog.entries.length} entries pass payroll and cost-code validation.
                      </div>
                    )}

                    {/* Time Entries Table */}
                    <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
                            <tr>
                              <th className="px-4 py-2.5">Worker</th>
                              <th className="px-3 py-2.5">Cost Code</th>
                              <th className="px-2 py-2.5 text-right">Reg</th>
                              <th className="px-2 py-2.5 text-right">OT</th>
                              <th className="px-2 py-2.5 text-right">DT</th>
                              <th className="px-3 py-2.5 text-right">Total</th>
                              <th className="px-3 py-2.5">Review</th>
                              <th className="px-3 py-2.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--cd-border)]">
                            {selectedLog.entries.length === 0 ? (
                              <tr>
                                <td colSpan={8} className="px-4 py-8 text-center text-[var(--cd-text-muted)]">
                                  No time entries recorded yet. Add a crew member below.
                                </td>
                              </tr>
                            ) : (
                              selectedLog.entries.map((entry) => (
                                <tr key={entry.entry_id} className="hover:bg-[var(--cd-surface-subtle)]">
                                  <td className="px-4 py-2.5">
                                    <div className="font-medium text-[var(--cd-text)]">{entry.employee_name}</div>
                                    <div className="font-mono text-[10px] text-[var(--cd-text-muted)]">
                                      {entry.employee_id} · {entry.classification || 'Unassigned'}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <select
                                      value={entry.cost_code}
                                      onChange={(e) => handleUpdateEntry(entry.entry_id, { cost_code: e.target.value })}
                                      className={`rounded border bg-[var(--cd-bg)] px-2 py-1 font-mono text-[11px] ${
                                        entry.cost_code ? 'border-[var(--cd-border)] text-[var(--cd-text)]' : 'border-amber-500 text-amber-500'
                                      }`}
                                    >
                                      <option value="">Select code</option>
                                      {costCodes.map((cc) => (
                                        <option key={cc.code} value={cc.code}>
                                          {cc.code} — {cc.description}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="px-2 py-2.5 text-right">
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="24"
                                      value={entry.hours_regular}
                                      onChange={(e) => handleUpdateEntry(entry.entry_id, { hours_regular: Number(e.target.value) })}
                                      className="w-16 rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-[var(--cd-text)]"
                                    />
                                  </td>
                                  <td className="px-2 py-2.5 text-right">
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="16"
                                      value={entry.hours_ot}
                                      onChange={(e) => handleUpdateEntry(entry.entry_id, { hours_ot: Number(e.target.value) })}
                                      className="w-16 rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-[var(--cd-accent)]"
                                    />
                                  </td>
                                  <td className="px-2 py-2.5 text-right">
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="16"
                                      value={entry.hours_dt}
                                      onChange={(e) => handleUpdateEntry(entry.entry_id, { hours_dt: Number(e.target.value) })}
                                      className="w-16 rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-[var(--cd-text)]"
                                    />
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--cd-text)]">
                                    {entry.total_hours.toFixed(1)}h
                                  </td>
                                  <td className="px-3 py-2.5 text-[11px] text-[var(--cd-text-muted)]">
                                    {entry.review_flagged
                                      ? 'Flagged'
                                      : entry.confidence !== null && entry.confidence !== undefined
                                        ? `${Math.round(entry.confidence * 100)}% conf`
                                        : entry.approved_by || 'Pending'}
                                  </td>
                                  <td className="px-3 py-2.5 text-right">
                                    {confirmDeleteEntryId === entry.entry_id ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await handleDeleteEntry(entry.entry_id);
                                            setConfirmDeleteEntryId(null);
                                          }}
                                          className="rounded border border-red-500/60 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-400"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteEntryId(null)}
                                          className="rounded border border-[var(--cd-border)] px-1.5 py-0.5 text-[10px] text-[var(--cd-text-muted)]"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteEntryId(entry.entry_id)}
                                        className="p-1 text-[var(--cd-text-muted)] hover:text-red-500"
                                        aria-label={`Remove ${entry.employee_name}`}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <form
                        onSubmit={handleAddEntry}
                        className="grid grid-cols-2 gap-2.5 border-t border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end"
                      >
                        <div className="col-span-2 sm:col-span-3">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Worker</label>
                          <select value={newEmpId} onChange={(e) => setNewEmpId(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
                            {workers.map((w) => <option key={w.employee_id} value={w.employee_id}>{w.employee_id} · {w.name}</option>)}
                          </select>
                        </div>
                        <div className="col-span-2 sm:col-span-3">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Cost Code</label>
                          <select value={newCostCode} onChange={(e) => setNewCostCode(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
                            {costCodes.map((cc) => <option key={cc.code} value={cc.code}>{cc.code} — {cc.description}</option>)}
                          </select>
                          {(() => {
                            const suggested = suggestCostCodes(
                              `${newNotes} ${selectedLog?.work_performed || ''}`,
                              costCodes,
                              2,
                            ).filter((s) => s.code !== newCostCode);
                            if (suggested.length === 0) return null;
                            return (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <span className="text-[10px] text-[var(--cd-text-muted)]">Suggested:</span>
                                {suggested.map((s) => (
                                  <button
                                    key={s.code}
                                    type="button"
                                    onClick={() => setNewCostCode(s.code)}
                                    title={`Matched: ${s.matched_keywords.join(', ')}`}
                                    className="rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cd-accent)] hover:border-[var(--cd-accent)]"
                                  >
                                    {s.code}
                                  </button>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                        <div className="sm:col-span-1">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Reg</label>
                          <input type="number" step="0.5" min="0" value={newReg} onChange={(e) => setNewReg(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">OT</label>
                          <input type="number" step="0.5" min="0" value={newOt} onChange={(e) => setNewOt(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">DT</label>
                          <input type="number" step="0.5" min="0" value={newDt} onChange={(e) => setNewDt(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Type</label>
                          <select value={newPayType} onChange={(e) => setNewPayType(e.target.value as PayType)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-1.5 py-1.5 text-xs text-[var(--cd-text)]">
                            <option value="regular">reg</option>
                            <option value="overtime">ot</option>
                            <option value="doubletime">dt</option>
                            <option value="prevailing">prev</option>
                            <option value="travel">trv</option>
                          </select>
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <button type="submit" className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--cd-text)]">
                            <Plus className="h-3.5 w-3.5" /> Add Entry
                          </button>
                        </div>
                        <div className="col-span-2 sm:col-span-12">
                          <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder="Optional task or area note" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
                        </div>
                      </form>
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
                      <div className="flex items-center gap-2 text-xs">
                        <label className="text-[var(--cd-text-muted)]">Approve as:</label>
                        <input
                          value={approverName}
                          onChange={(e) => setApproverName(e.target.value)}
                          className="w-44 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleValidate}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] px-3.5 py-2 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Validate
                        </button>
                        <button
                          type="button"
                          onClick={handleApprove}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-200"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Approve Log
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenExport}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]"
                        >
                          <Download className="h-3.5 w-3.5" /> Export Bundle
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* New Blank Log Modal */}
      {showNewLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateBlankLog}
            className="w-full max-w-md space-y-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-[var(--cd-accent)]" />
              <h2 className="text-base font-semibold text-[var(--cd-text)]">Create Daily Site Log</h2>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Project ID</label>
                <input required value={blankProjectId} onChange={(e) => setBlankProjectId(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 font-mono text-[var(--cd-text)]" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Project Name</label>
                <input required value={blankProjectName} onChange={(e) => setBlankProjectName(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-[var(--cd-text)]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Date</label>
                  <input type="date" value={blankDate} onChange={(e) => setBlankDate(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-[var(--cd-text)]" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Weather</label>
                  <input value={blankWeather} onChange={(e) => setBlankWeather(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-[var(--cd-text)]" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Superintendent</label>
                <input value={blankSuper} onChange={(e) => setBlankSuper(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-2 text-[var(--cd-text)]" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewLogModal(false)} className="rounded-lg border border-[var(--cd-border)] px-4 py-2 text-xs text-[var(--cd-text-secondary)]">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]">
                Create Log
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Modal */}
      {exportBundle && selectedLog && (
        <ExportPanel
          logId={selectedLog.log_id}
          logStatus={selectedLog.status}
          bundle={exportBundle}
          issues={exportIssues}
          templates={templates}
          onClose={() => setExportBundle(null)}
          onMarkExported={handleMarkExported}
          exporting={exporting}
          exported={selectedLog.status === 'exported'}
        />
      )}

      {/* Command Palette (Ctrl/Cmd+K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navItems={NAV_ITEMS}
        projects={projects}
        logs={logs}
        workers={workers}
        costCodes={costCodes}
        isDark={isDark}
        onNavigate={navigate}
        onOpenLog={(id) => {
          setView('logs');
          handleSelectLog(id);
        }}
        onNewLog={() => setShowNewLogModal(true)}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    </div>
  );
}
