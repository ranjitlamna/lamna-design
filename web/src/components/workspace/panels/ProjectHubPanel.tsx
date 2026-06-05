import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useLamnaProjects, type LamnaProject } from '../../../hooks/useLamnaProjects';
import {
  useDesignsList,
  useDesignWipTimeline,
  usePatchDesignPipelineStage,
} from '../../../hooks/useDesigns';
import type { DesignSummary, DesignWipItem, PipelineStage } from '@lamna/types';

const LIVE_REFETCH_MS = 8_000;
const PROJECT_LIST_LIMIT = 200;

const PIPELINE_STAGES: PipelineStage[] = [
  'concept',
  'design',
  'review',
  'production',
  'completed',
];

function stageOf(d: DesignSummary): PipelineStage {
  return d.pipelineStage ?? 'concept';
}

function heatTone(count: number, max: number): string {
  if (max <= 0 || count <= 0) return 'bg-slate-200';
  const t = Math.min(1, count / max);
  if (t > 0.66) return 'bg-emerald-600';
  if (t > 0.33) return 'bg-emerald-400';
  return 'bg-emerald-200';
}

/**
 * In-workspace **Project Hub**: pick a LamnaPlus project, manage design
 * pipeline stages (T-W10a), and browse personal WIP from audit activity (T-W10b).
 */
export function ProjectHubPanel() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'board' | 'wip'>('board');
  const projectsQ = useLamnaProjects({
    search: search.trim() || undefined,
    limit: PROJECT_LIST_LIMIT,
  });
  const [projectId, setProjectId] = useState<string>('');
  const [stickyProject, setStickyProject] = useState<LamnaProject | null>(null);

  const designsQ = useDesignsList(projectId || undefined, { refetchInterval: LIVE_REFETCH_MS });
  const designs = designsQ.data?.items ?? [];
  const projects = projectsQ.data?.projects ?? [];
  const totalProjects = projectsQ.data?.pagination?.total ?? projects.length;
  const truncated = totalProjects > projects.length;

  const wipQ = useDesignWipTimeline(14);
  const wipRows = wipQ.data ?? [];
  const patchStage = usePatchDesignPipelineStage();

  const selectedProject = useMemo(() => {
    const list = projectsQ.data?.projects ?? [];
    const fromList = list.find((p) => String(p.id) === projectId);
    if (fromList) return fromList;
    if (stickyProject && String(stickyProject.id) === projectId) return stickyProject;
    return null;
  }, [projectsQ.data?.projects, projectId, stickyProject]);

  useEffect(() => {
    if (selectedProject && selectedProject !== stickyProject) {
      setStickyProject(selectedProject);
    }
  }, [selectedProject, stickyProject]);

  const statusTone = (status?: string | null) => {
    if (!status) return 'bg-slate-100 text-slate-600';
    if (status === 'active' || status === 'in_progress') return 'bg-emerald-500/15 text-emerald-700';
    if (status === 'on_hold') return 'bg-amber-500/15 text-amber-800';
    if (status === 'completed') return 'bg-sky-500/15 text-sky-800';
    return 'bg-[color:var(--muted)] text-[color:var(--muted-foreground)]';
  };

  const onDropCard = (stage: PipelineStage, designId: string) => {
    const d = designs.find((x) => x.id === designId);
    if (!d || stageOf(d) === stage) return;
    patchStage.mutate({ designId, pipelineStage: stage });
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-sm">Project hub</h3>
        {designsQ.isFetching && projectId && (
          <span className="inline-flex items-center gap-1 text-[10px] text-[color:var(--muted-foreground)]">
            <ArrowPathIcon className="size-3 animate-spin" aria-hidden />
            Syncing
          </span>
        )}
      </div>

      <div className="flex rounded-md border border-[color:var(--border)] p-0.5 w-fit">
        <button
          type="button"
          onClick={() => setTab('board')}
          className={`px-2 py-1 rounded text-[10px] ${tab === 'board' ? 'bg-[color:var(--muted)] font-medium' : ''}`}
        >
          Pipeline
        </button>
        <button
          type="button"
          onClick={() => setTab('wip')}
          className={`px-2 py-1 rounded text-[10px] ${tab === 'wip' ? 'bg-[color:var(--muted)] font-medium' : ''}`}
        >
          My WIP
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search projects…"
        className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5 text-[11px]"
      />

      <label className="block space-y-1">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Project
        </span>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5 text-[11px]"
        >
          <option value="">— Select —</option>
          {stickyProject && !projects.some((p) => String(p.id) === String(stickyProject.id)) && (
            <option value={String(stickyProject.id)}>
              {stickyProject.name}
              {stickyProject.code ? ` (${stickyProject.code})` : ''} — selected
            </option>
          )}
          {projects.map((p: LamnaProject) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
              {p.code ? ` (${p.code})` : ''}
            </option>
          ))}
        </select>
        {truncated && (
          <span className="block text-[10px] text-[color:var(--muted-foreground)]">
            Showing {projects.length} of {totalProjects}. Refine the search to narrow the list.
          </span>
        )}
      </label>

      {projectsQ.isError && (
        <p className="text-[11px] text-red-600">Could not load projects from LamnaPlus.</p>
      )}

      {tab === 'wip' ? (
        <WipTab rows={wipRows} loading={wipQ.isLoading} onOpen={(id) => navigate(`/design/${id}`)} />
      ) : !projectId ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">
          Choose a project to load its design pipeline (auto-refresh every {LIVE_REFETCH_MS / 1000}s).
        </p>
      ) : designsQ.isLoading ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">Loading designs…</p>
      ) : designs.length === 0 ? (
        <p className="text-[11px] text-[color:var(--muted-foreground)]">No designs in this project yet.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 max-h-[min(480px,55vh)] overflow-y-auto pr-0.5">
          {PIPELINE_STAGES.map((stage) => (
            <div
              key={stage}
              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-1.5 flex flex-col gap-1 min-h-[120px]"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain');
                if (id) onDropCard(stage, id);
              }}
            >
              <div className="text-[9px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
                {stage.replace(/_/g, ' ')}
              </div>
              {designs
                .filter((d) => stageOf(d) === stage)
                .map((d) => (
                  <DesignCard
                    key={d.id}
                    design={d}
                    selectedProject={selectedProject}
                    statusTone={statusTone}
                    onNavigate={() => navigate(`/design/${d.id}`)}
                  />
                ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DesignCard({
  design,
  selectedProject,
  statusTone,
  onNavigate,
}: {
  design: DesignSummary;
  selectedProject: LamnaProject | null;
  statusTone: (s?: string | null) => string;
  onNavigate: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', design.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNavigate();
        }
      }}
      onClick={onNavigate}
      className="text-left rounded border border-[color:var(--border)] bg-[color:var(--background)] p-1.5 hover:bg-[color:var(--muted)] cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-1">
        <span className="font-medium text-[11px] line-clamp-3">{design.name}</span>
        <span className="shrink-0 rounded bg-[color:var(--muted)] px-1 py-0.5 text-[9px] font-mono">
          r{design.currentRevision}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[9px] text-[color:var(--muted-foreground)]">
        {selectedProject?.status && (
          <span className={`rounded px-1 py-0.5 ${statusTone(selectedProject.status)}`}>
            {selectedProject.status.replace(/_/g, ' ')}
          </span>
        )}
        <time dateTime={design.updatedAt}>
          {new Date(design.updatedAt).toLocaleString(undefined, {
            dateStyle: 'short',
            timeStyle: 'short',
          })}
        </time>
      </div>
    </div>
  );
}

function WipTab({
  rows,
  loading,
  onOpen,
}: {
  rows: DesignWipItem[];
  loading: boolean;
  onOpen: (id: string) => void;
}) {
  if (loading) {
    return <p className="text-[11px] text-[color:var(--muted-foreground)]">Loading your WIP…</p>;
  }
  if (rows.length === 0) {
    return (
      <p className="text-[11px] text-[color:var(--muted-foreground)]">
        No edit activity in the last 14 days. Save a design to see it here.
      </p>
    );
  }
  return (
    <div className="space-y-2 max-h-[min(420px,50vh)] overflow-y-auto">
      {rows.map((row) => {
        const maxH = Math.max(1, ...row.activityHeatmap);
        return (
          <button
            key={row.designId}
            type="button"
            onClick={() => onOpen(row.designId)}
            className="w-full text-left rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-2 hover:bg-[color:var(--muted)]"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium text-[12px] line-clamp-2">{row.name}</span>
              <span className="shrink-0 text-[9px] uppercase text-[color:var(--muted-foreground)]">
                {row.pipelineStage}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-[10px] text-[color:var(--muted-foreground)]">
                {row.editCount} edits ·{' '}
                {new Date(row.lastEditedAt).toLocaleString(undefined, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
              <div className="flex gap-0.5 items-end" title="Edit activity by day (oldest → newest)">
                {row.activityHeatmap.map((c, i) => (
                  <div
                    key={i}
                    className={`w-1.5 rounded-sm ${heatTone(c, maxH)}`}
                    style={{ height: `${8 + Math.min(16, (c / maxH) * 16)}px` }}
                  />
                ))}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
