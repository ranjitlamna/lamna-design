import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowPathIcon, ChevronLeftIcon, ChevronRightIcon, FolderOpenIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useLamnaProject, useLamnaProjects } from '../hooks/useLamnaProjects';
import { useCreateDesign, useDeleteDesign, useProjectDesignPages } from '../hooks/useDesigns';
import { useAuthStore } from '../stores/auth.store';
import { useLogout } from '../hooks/useAuth';
import { getDefaultDesign } from '../services/mock-data';
import { NewDesignDialog } from '../components/projects/NewDesignDialog';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useCloneDesignTemplate } from '../hooks/useDesignTemplates';
import { PortalSwitcher } from '../components/layout/PortalSwitcher';
import { useProjectSettings } from '../hooks/useProjectSettings';
import { OrganizationSettingsDialog, ProjectSettingsDialog } from '../components/projects/ProjectSettingsPage';
import { isPlusTestProject } from '../lib/plusTestProject';

export default function ProjectsRoute() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const projectParam = params.get('project');
  const selectedProjectId = projectParam && /^[1-9]\d*$/.test(projectParam) ? projectParam : null;
  const [search, setSearch] = useState('');
  const [projectPage, setProjectPage] = useState(1);
  const [projectPageSize, setProjectPageSize] = useState(20);
  const projectsQ = useLamnaProjects({ search: search.trim() || undefined, limit: projectPageSize, page: projectPage });
  const projectPages = Math.max(1, projectsQ.data?.pagination?.pages ?? 1);
  const firstPageShown = Math.max(1, Math.min(projectPage - 1, projectPages - 2));
  const pageNumbers = Array.from({ length: Math.min(3, projectPages) }, (_, i) => firstPageShown + i);
  const createDesign = useCreateDesign();
  const cloneTemplate = useCloneDesignTemplate();
  const deleteDesign = useDeleteDesign();
  const logout = useLogout();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [orgSettingsOpen, setOrgSettingsOpen] = useState(false);
  const canManageOrg = useAuthStore(s => s.hasRole('admin'));
  const [showTestJobs, setShowTestJobs] = useState(false);
  const [newDesignOpen, setNewDesignOpen] = useState(false);
  const [designToDelete, setDesignToDelete] = useState<{ id: string; name: string } | null>(null);
  const userName = useAuthStore((s) => s.getUserFullName());
  const initials = (userName.match(/[\p{L}\p{N}]+/gu) ?? [])
    .slice(0, 2)
    .map(word => Array.from(word)[0])
    .join('')
    .toUpperCase() || 'U';

  const pageProjects = useMemo(() => {
    const all = projectsQ.data?.projects ?? [];
    return showTestJobs ? all : all.filter((p) => !isPlusTestProject(p.name));
  }, [projectsQ.data?.projects, showTestJobs]);
  const selectedOnPage = pageProjects.find(project => String(project.id) === selectedProjectId);
  const selectedProjectQ = useLamnaProject(selectedProjectId, !selectedOnPage);
  const selectedProject = selectedOnPage ?? selectedProjectQ.data;
  const selectedRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedProject?.id]);
  const projects = selectedProject && !selectedOnPage ? [selectedProject, ...pageProjects] : pageProjects;
  const defaults = useProjectSettings(selectedProject ? String(selectedProject.id) : undefined);
  const designsQ = useProjectDesignPages(selectedProject ? String(selectedProject.id) : undefined);
  const hiddenTestCount = useMemo(() => {
    const all = projectsQ.data?.projects ?? [];
    return all.filter((p) => isPlusTestProject(p.name)).length;
  }, [projectsQ.data?.projects]);
  const designs = [...new Map(designsQ.data?.pages.flatMap(page => page.items.map(d => [d.id, d] as const))).values()];

  const projectStatusBadge = useMemo(() => {
    return (status?: string | null) => {
      if (!status) return null;
      const tone =
        status === 'active' || status === 'in_progress'
          ? 'bg-emerald-50 text-emerald-700'
          : status === 'on_hold'
            ? 'bg-amber-50 text-amber-700'
            : status === 'completed'
              ? 'bg-[#dce8df] text-blue-700'
              : 'bg-slate-100 text-slate-600';
      return (
        <span className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded ${tone}`}>
          {status.replace(/_/g, ' ')}
        </span>
      );
    };
  }, []);

  const onOpenNewDesign = () => {
    if (!selectedProject) return toast.error('Pick a project first');
    setNewDesignOpen(true);
  };

  const onSubmitNewDesign = async ({ name, templateId }: { name: string; templateId?: string }) => {
    if (!selectedProject) return;
    try {
      let designId: string;
      if (templateId) {
        const cloned = await cloneTemplate.mutateAsync({
          id: templateId,
          name,
          projectId: String(selectedProject.id),
        });
        designId = cloned.id;
      } else {
        const initial = getDefaultDesign();
        const design = await createDesign.mutateAsync({
          name,
          projectId: String(selectedProject.id),
          projectName: selectedProject.name,
          state: {
            ...initial, designName: name,
            rooms: initial.rooms.map(room => ({ ...room, projectMaterialRules: defaults.data?.rules })),
          },
        });
        designId = design.id;
      }
      setNewDesignOpen(false);
      navigate(`/design/${designId}?lp=${encodeURIComponent(String(selectedProject.id))}`);
    } catch {
      toast.error('Failed to create design');
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-[#f7f4ee] text-[#182e2a]">
      <header className="shrink-0 border-b border-[#deddd2] bg-[#fdfbf6]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <span className="font-serif text-xl tracking-tight sm:text-2xl">Lamna Design</span>
          <div className="flex items-center gap-3">
            <PortalSwitcher tone="slate" />
            <details className="relative z-20"
              onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }}
              onKeyDown={event => {
                if (event.key === 'Escape' && event.currentTarget.open) {
                  event.stopPropagation();
                  event.currentTarget.querySelector('summary')?.focus();
                  event.currentTarget.open = false;
                }
              }}>
              <summary aria-label={userName ? 'Profile for ' + userName : 'Profile'}
                title={userName || 'Profile'}
                className="grid size-9 cursor-pointer list-none place-items-center rounded-full bg-[#dce8df] text-xs font-semibold text-[#28534d] hover:bg-[#ccdcd1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#32635b] [&::-webkit-details-marker]:hidden">
                <span aria-hidden>{initials}</span>
              </summary>
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[#deddd2] bg-[#fdfbf6] p-1.5 shadow-lg">
                {canManageOrg && <button type="button" className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[#e8eee7]" aria-haspopup="dialog"
                  onClick={event => {
                    const profile = event.currentTarget.closest('details');
                    profile?.querySelector('summary')?.focus();
                    if (profile) profile.open = false;
                    setOrgSettingsOpen(true);
                  }}>Organization Design Defaults</button>}
                <button type="button" disabled={logout.isPending}
                  onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[#e8eee7]">
                  Logout
                </button>
              </div>
            </details>
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col px-4 py-3 sm:px-6 sm:py-5">
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] overflow-hidden rounded-xl border border-[#deddd2] bg-white lg:grid-cols-[minmax(20rem,32%)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <section className="flex min-h-0 min-w-0 flex-col border-b border-[#deddd2] bg-[#fdfbf6] lg:border-b-0 lg:border-r">
          <div className="shrink-0 space-y-2 border-b border-[#deddd2] px-4 py-3">
            <div>
              <h1 className="font-serif text-2xl tracking-tight">Projects</h1>
              <p className="mt-0.5 text-xs text-slate-600">Synced from LamnaPlus</p>
            </div>
            <div className="relative">
            <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500" />
            <input
              aria-label="Search projects"
              type="search"
              value={search}
              onChange={e => { setSearch(e.target.value); setProjectPage(1); }}
              placeholder="Search projects..."
              className="w-full rounded-lg border border-[#deddd2] bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#32635b]"
            />
            </div>
            {hiddenTestCount > 0 || showTestJobs ? (
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={showTestJobs}
                  onChange={(e) => setShowTestJobs(e.target.checked)}
                />
                Show test projects
                {!showTestJobs && hiddenTestCount > 0 ? ` (${hiddenTestCount} hidden)` : ''}
              </label>
            ) : null}
          </div>

          {projectsQ.isLoading ? (
            <p className="p-4 text-sm text-slate-500">Loading...</p>
          ) : projectsQ.isError ? (
            <p className="p-4 text-sm text-red-600">
              Couldn't load projects from LamnaPlus. <button className="underline" onClick={() => projectsQ.refetch()}>Retry projects</button>
            </p>
          ) : projects.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">
              {hiddenTestCount ? 'Only hidden test projects on this page.' : search ? 'No matches.' : 'No projects on this page.'}
            </p>
          ) : (
            <ul key={JSON.stringify([search.trim(), projectPageSize, projectPage])}
              className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-2">
              {projects.map((p) => {
                const isSelected = selectedProject?.id === p.id;
                return (
                  <li key={p.id}>
                    <button type="button" ref={isSelected ? selectedRow : undefined} aria-pressed={isSelected} className={`block w-full rounded-lg px-3 py-2.5 text-left ${
                      isSelected ? 'bg-[#dce8df]' : 'hover:bg-[#f0efe7]'
                    }`}
                      onClick={() => setParams(current => {
                        const next = new URLSearchParams(current);
                        next.set('project', String(p.id));
                        return next;
                      }, { replace: true })}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-medium">{p.name}</span>
                        {projectStatusBadge(p.status)}
                      </span>
                      {(p.code || p.client?.name) && <span className="mt-0.5 flex justify-between gap-2 text-xs text-slate-600">
                        <span>{p.code}</span>
                        <span className="truncate">{p.client?.name}</span>
                      </span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#deddd2] px-3 py-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600">
              Per page
              <select className="rounded-md border border-[#deddd2] bg-white px-1.5 py-1 text-[#182e2a]"
                aria-label="Projects per page" value={projectPageSize} onChange={event => {
                  setProjectPageSize(Number(event.target.value));
                  setProjectPage(1);
                }}>
                {[10, 20, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <nav aria-label="Project pages" className="flex items-center gap-0.5">
              <button type="button" aria-label="Previous page" disabled={projectPage <= 1 || projectsQ.isPlaceholderData}
                className="grid size-7 place-items-center rounded-md enabled:hover:bg-[#eeeee5] disabled:opacity-35"
                onClick={() => setProjectPage(projectPage - 1)}>
                <ChevronLeftIcon aria-hidden className="size-4" />
              </button>
              {pageNumbers.map(page => <button type="button" key={page} aria-label={`Page ${page} of ${projectPages}`}
                aria-current={page === projectPage ? 'page' : undefined}
                disabled={projectsQ.isPlaceholderData}
                className="min-h-7 min-w-7 rounded-md px-1 hover:bg-[#eeeee5] aria-[current=page]:bg-[#dce8df] aria-[current=page]:font-semibold"
                onClick={() => setProjectPage(page)}>{page}</button>)}
              <button type="button" aria-label="Next page" disabled={projectPage >= projectPages || projectsQ.isPlaceholderData}
                className="grid size-7 place-items-center rounded-md enabled:hover:bg-[#eeeee5] disabled:opacity-35"
                onClick={() => setProjectPage(projectPage + 1)}>
                <ChevronRightIcon aria-hidden className="size-4" />
              </button>
            </nav>
          </div>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col">
          {selectedProject && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#deddd2] px-4 py-2.5 sm:px-5">
            <div>
              <h2 className="break-words font-serif text-2xl">{selectedProject?.name ?? 'Designs'}</h2>
              {selectedProject && (
                <p className="text-xs text-slate-500">
                  Designs
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedProject && designsQ.isFetching && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Refreshing">
                  <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden />
                  Syncing
                </span>
              )}
              <button className="whitespace-nowrap rounded-lg border border-[#deddd2] px-3 py-2 text-sm font-medium hover:bg-[#f7f4ee]" onClick={() => setSettingsOpen(true)}>Project Settings</button>
              <button
                onClick={onOpenNewDesign}
                disabled={!selectedProject || createDesign.isPending}
                className="whitespace-nowrap rounded-lg border border-transparent bg-[#28534d] px-3 py-2 text-sm font-medium text-white hover:bg-[#1e403b] disabled:opacity-50"
              >
                + New design
              </button>
            </div>
          </div>}

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!selectedProject ? (
            <div className="flex min-h-full flex-col items-center justify-center gap-2 px-4 py-4 text-center">
              <FolderOpenIcon aria-hidden className="mb-1 size-8 text-[#55766d]" />
              <h2 className="text-base font-semibold">{selectedProjectId && selectedProjectQ.isFetching
                ? 'Opening project…' : 'Select a project'}</h2>
              {!(selectedProjectId && selectedProjectQ.isFetching) && <p className="text-sm text-slate-600">
                {selectedProjectId && selectedProjectQ.isError
                  ? 'The previous project is unavailable. Choose another project from the list.'
                  : 'Choose a project to open its designs or start a new one.'}
              </p>}
            </div>
          ) : designsQ.isLoading ? (
            <p className="p-4 text-sm text-slate-500">Loading...</p>
          ) : designsQ.isError && !designs.length ? (
            <p className="p-4 text-red-700">Could not load this project's designs. <button className="underline" onClick={() => designsQ.refetch()}>Retry designs</button></p>
          ) : designs.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">
              No designs yet. Click "New design" to start one for this project.
            </p>
          ) : (
            <div className="grid gap-2 p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-3">
              {designs.map((d) => (
                <article
                  key={d.id}
                  className="flex min-w-0 flex-col gap-1 rounded-lg border border-[#deddd2] px-2.5 py-2 transition-colors hover:border-[#91a99a]"
                >
                  <button
                    type="button"
                    className="line-clamp-2 break-words text-left text-sm font-semibold text-slate-900 hover:text-[#28534d]"
                    onClick={() =>
                      navigate(`/design/${d.id}?lp=${encodeURIComponent(String(selectedProject.id))}`)
                    }
                  >
                    {d.name}
                  </button>
                  <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
                    <span>
                      rev {d.currentRevision}
                    </span>
                    <time dateTime={d.updatedAt} className="text-[11px]">
                      {new Date(d.updatedAt).toLocaleDateString()}
                    </time>
                    <button
                      type="button"
                      onClick={() => setDesignToDelete({ id: d.id, name: d.name })}
                      className="ml-auto text-[11px] text-slate-600 hover:text-red-800"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          </div>
          {designsQ.hasNextPage && <button className="shrink-0 border-t p-2 text-sm" disabled={designsQ.isFetchingNextPage}
            onClick={() => designsQ.fetchNextPage()}>{designsQ.isFetchNextPageError ? 'Retry more designs' : 'Load more designs'}</button>}
        </section>
        </div>
      </main>

      {canManageOrg && <OrganizationSettingsDialog open={orgSettingsOpen} onClose={() => setOrgSettingsOpen(false)} />}
      {settingsOpen && selectedProject && <ProjectSettingsDialog projectId={String(selectedProject.id)}
        projectName={selectedProject.name} onClose={() => setSettingsOpen(false)} />}

      <NewDesignDialog
        open={newDesignOpen && !!selectedProject}
        onClose={() => setNewDesignOpen(false)}
        projectName={selectedProject?.name ?? ''}
        onSubmit={onSubmitNewDesign}
        submitting={createDesign.isPending || cloneTemplate.isPending}
      />

      <ConfirmDialog
        open={!!designToDelete}
        onClose={() => setDesignToDelete(null)}
        onConfirm={() => {
          if (!designToDelete) return;
          deleteDesign.mutate(designToDelete.id, {
            onSuccess: () => setDesignToDelete(null),
            onError: () => toast.error('Failed to delete design'),
          });
        }}
        title="Delete design?"
        description={
          designToDelete
            ? `"${designToDelete.name}" and its full version history will be permanently removed.`
            : ''
        }
        destructive
        confirmLabel="Delete design"
        loading={deleteDesign.isPending}
      />
    </div>
  );
}
