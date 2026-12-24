import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Github,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  MessagesSquare,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  Sparkles,
  StickyNote,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import type {
  GitHubRepoSummary,
  ImprovementComment,
  Project,
  ProjectNote,
  RepoReadResult,
  Task,
  TaskPriority,
} from '../types';

const REPO_READS_STORAGE_KEY = 'operion-repo-reads-v1';
const ANTIGRAVITY_BASE_URL = 'https://antigravity.google/';

interface ProjectsControlViewProps {
  projects: Project[];
  githubRepos: GitHubRepoSummary[];
  selectedProjectId: string;
  learnedRules: string[];
  onSelectProject: (id: string) => void;
  onCreateProject: (payload: { name: string; purpose: string; repo_ref?: string }) => Promise<void>;
  onUpdateProjectContext: (projectId: string, result: RepoReadResult) => void;
  onNoteRecorded: () => void;
  onNotify: (msg: string) => void;
}

export const ProjectsControlView: React.FC<ProjectsControlViewProps> = ({
  projects,
  githubRepos,
  selectedProjectId,
  learnedRules,
  onSelectProject,
  onCreateProject,
  onUpdateProjectContext,
  onNoteRecorded,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'improvements' | 'dialog' | 'context' | 'tasks'>('improvements');
  const [noteType, setNoteType] = useState<'idea' | 'fix' | 'note'>('idea');
  const [noteContent, setNoteContent] = useState('');
  const [readRepoOnNote, setReadRepoOnNote] = useState(false);

  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);

  // Persistencia por proyecto para que ningún proyecto pierda sus comentarios de mejora
  const [repoReadByProject, setRepoReadByProject] = useState<Record<string, RepoReadResult>>(() => {
    try {
      const saved = localStorage.getItem(REPO_READS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [loadingNotes, setLoadingNotes] = useState(false);
  const [sendingNote, setSendingNote] = useState(false);
  const [readingRepo, setReadingRepo] = useState(false);
  const [scanningAll, setScanningAll] = useState(false);
  const [scanAllProgress, setScanAllProgress] = useState({ current: 0, total: 0 });
  const autoFetchedRef = useRef<Set<string>>(new Set());

  // Nuevo proyecto modal inline
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjPurpose, setNewProjPurpose] = useState('');
  const [newProjRepo, setNewProjRepo] = useState('');

  // Nueva tarea
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');

  // Modal para implementar mejora en Antigravity (conversación existente o nueva con link del repo)
  const [antigravityTarget, setAntigravityTarget] = useState<ImprovementComment | null>(null);

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeRepoRef = activeProject
    ? activeProject.repo_ref || `sony0908/${activeProject.slug}`
    : '';
  const activeRepoUrl = activeRepoRef ? `https://github.com/${activeRepoRef}` : '';
  const repoReadResult = activeProject ? repoReadByProject[activeProject.id] || null : null;
  const improvements: ImprovementComment[] = repoReadResult?.improvements || [];

  const buildAntigravityPrompt = (imp: ImprovementComment, mode: 'existing' | 'new') => {
    const projectName = activeProject?.name || 'este proyecto';
    if (mode === 'new') {
      return `Trabajemos en este repositorio: ${activeRepoUrl}

Quiero implementar la siguiente mejora en ${projectName}:
- Categoría: ${imp.category}
- Mejora: ${imp.title}
- Detalle: ${imp.comment}

Por favor revisa el repositorio y aplica esta mejora.`;
    }

    return `Implementa la siguiente mejora en ${projectName}:
- Categoría: ${imp.category}
- Mejora: ${imp.title}
- Detalle: ${imp.comment}`;
  };

  const handleLaunchAntigravity = async (mode: 'existing' | 'new') => {
    if (!antigravityTarget) return;
    const promptText = buildAntigravityPrompt(antigravityTarget, mode);
    try {
      await navigator.clipboard.writeText(promptText);
      onNotify(
        mode === 'new'
          ? 'Mejora + link del repositorio copiados. Crea una conversación nueva en Antigravity y pega.'
          : 'Mejora copiada. Elige tu conversación en Antigravity y pega.'
      );
    } catch {
      onNotify('Abriendo Antigravity... (copia manualmente el texto si el navegador bloqueó el portapapeles).');
    }
    window.open(ANTIGRAVITY_BASE_URL, '_blank', 'noopener,noreferrer');
    setAntigravityTarget(null);
  };

  useEffect(() => {
    try {
      localStorage.setItem(REPO_READS_STORAGE_KEY, JSON.stringify(repoReadByProject));
    } catch {
      // ignore storage errors
    }
  }, [repoReadByProject]);

  const fetchRepoDiagnosis = async (project: Project, silent = false): Promise<RepoReadResult | null> => {
    const repoRef = project.repo_ref || `sony0908/${project.slug}`;
    try {
      const res = await fetch(`/api/v1/projects/${project.id}/read-repo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_ref: repoRef,
          project_name: project.name,
          project_purpose: project.purpose,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const result: RepoReadResult = data.data;
        setRepoReadByProject((prev) => ({ ...prev, [project.id]: result }));
        onUpdateProjectContext(project.id, result);
        if (!silent) {
          onNotify(`Repositorio ${result.repoRef} analizado con ${result.improvements?.length || 0} comentarios de mejora.`);
        }
        return result;
      }
      if (!silent) onNotify(data.error || 'No se pudo leer el repositorio.');
    } catch {
      if (!silent) onNotify('Error de red al leer el repositorio.');
    }
    return null;
  };

  // Cargar notas, tareas y generar comentarios de mejora automáticamente si este proyecto aún no tiene
  useEffect(() => {
    if (!activeProject) return;
    let cancelled = false;

    const loadProjectData = async () => {
      setLoadingNotes(true);
      try {
        const [notesRes, tasksRes] = await Promise.all([
          fetch(`/api/v1/projects/${activeProject.id}/notes`).then((r) => r.json()).catch(() => null),
          fetch(`/api/v1/projects/${activeProject.id}/tasks`).then((r) => r.json()).catch(() => null),
        ]);
        if (!cancelled) {
          if (notesRes?.success) setNotes(notesRes.data || []);
          if (tasksRes?.success) setTasks(tasksRes.data || []);
        }
      } finally {
        if (!cancelled) setLoadingNotes(false);
      }
    };

    loadProjectData();

    const cached = repoReadByProject[activeProject.id];
    const hasImprovements = cached && Array.isArray(cached.improvements) && cached.improvements.length > 0;
    if (!hasImprovements && !autoFetchedRef.current.has(activeProject.id)) {
      autoFetchedRef.current.add(activeProject.id);
      setReadingRepo(true);
      fetchRepoDiagnosis(activeProject, true).finally(() => {
        if (!cancelled) setReadingRepo(false);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [activeProject?.id]);

  const handleReadRepository = async () => {
    if (!activeProject) return;
    setReadingRepo(true);
    try {
      await fetchRepoDiagnosis(activeProject, false);
    } finally {
      setReadingRepo(false);
    }
  };

  const handleAnalyzeAllProjects = async () => {
    if (projects.length === 0 || scanningAll) return;
    const missing = projects.filter((p) => {
      const cached = repoReadByProject[p.id];
      return !cached || !Array.isArray(cached.improvements) || cached.improvements.length === 0;
    });
    const targets = missing.length > 0 ? missing : projects;
    setScanningAll(true);
    setScanAllProgress({ current: 0, total: targets.length });

    let done = 0;
    for (const proj of targets) {
      await fetchRepoDiagnosis(proj, true);
      done += 1;
      setScanAllProgress({ current: done, total: targets.length });
    }

    setScanningAll(false);
    onNotify(`Comentarios de mejora actualizados para ${targets.length} proyectos.`);
  };

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !noteContent.trim()) return;
    setSendingNote(true);
    try {
      const res = await fetch(`/api/v1/projects/${activeProject.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: noteContent.trim(),
          note_type: noteType,
          read_repo: readRepoOnNote,
          repo_ref: activeProject.repo_ref || `sony0908/${activeProject.slug}`,
          compact_context: activeProject.compact_context,
          learned_rules: learnedRules,
          project_name: activeProject.name,
          project_purpose: activeProject.purpose,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setNotes((prev) => [data.data, ...prev]);
        setNoteContent('');
        setReadRepoOnNote(false);
        setSubTab('dialog');
        onNoteRecorded();
        onNotify('Consulta respondida por el Asesor IA.');
      }
    } catch {
      onNotify('No se pudo conectar con el Asesor IA.');
    } finally {
      setSendingNote(false);
    }
  };

  const handleCreateTask = async (title: string, priority: TaskPriority = 'medium') => {
    if (!activeProject || !title.trim()) return;
    try {
      const res = await fetch(`/api/v1/projects/${activeProject.id}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), priority }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setTasks((prev) => [data.data, ...prev]);
        setNewTaskTitle('');
        onNotify('Tarea añadida al proyecto.');
      }
    } catch {
      onNotify('Error al crear tarea.');
    }
  };

  const handleToggleTask = async (task: Task) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    try {
      await fetch(`/api/v1/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
    } catch {
      // mantener estado local
    }
  };

  const handleAddProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    await onCreateProject({
      name: newProjName.trim(),
      purpose: newProjPurpose.trim() || `Proyecto ${newProjName.trim()}`,
      repo_ref: newProjRepo.trim() || undefined,
    });
    setNewProjName('');
    setNewProjPurpose('');
    setNewProjRepo('');
    setShowNewProject(false);
  };

  const impactStyles: Record<'high' | 'medium' | 'low', string> = {
    high: 'bg-[#fff2dd] text-[#b45309]',
    medium: 'bg-[#e6f8f4] text-[#07685f]',
    low: 'bg-[#f2f5f7] text-[#607083]',
  };

  const impactLabels: Record<'high' | 'medium' | 'low', string> = {
    high: 'Impacto alto',
    medium: 'Impacto medio',
    low: 'Impacto bajo',
  };

  return (
    <section className="mx-auto max-w-[1230px] px-3 sm:px-8 py-5 sm:py-8 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            CENTRO TÉCNICO · OPERION WEB
          </p>
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0">
            Proyectos y Asesor IA
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={scanningAll || projects.length === 0}
            onClick={handleAnalyzeAllProjects}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#b9e7e0] bg-[#f4fdfb] hover:bg-[#e5faf6] disabled:opacity-60 px-3 py-2 text-xs font-bold text-[#078e85] transition cursor-pointer"
          >
            {scanningAll ? (
              <Loader2 className="w-3.5 h-3.5 operion-spinner" />
            ) : (
              <TrendingUp className="w-3.5 h-3.5" />
            )}
            {scanningAll
              ? `Analizando ${scanAllProgress.current}/${scanAllProgress.total}...`
              : 'Mejoras para todos'}
          </button>

          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white px-3 py-2 text-xs font-bold text-[#172334] hover:bg-[#f6f8fa] transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo
          </button>

          <button
            type="button"
            disabled={!activeProject || readingRepo}
            onClick={handleReadRepository}
            className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.25)] transition cursor-pointer"
          >
            {readingRepo ? (
              <Loader2 className="w-3.5 h-3.5 operion-spinner" />
            ) : (
              <FolderGit2 className="w-3.5 h-3.5" />
            )}
            {readingRepo ? 'Leyendo...' : 'Leer repo'}
          </button>
        </div>
      </div>

      {/* Formulario crear proyecto */}
      {showNewProject && (
        <form
          onSubmit={handleAddProjectSubmit}
          className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Nombre del proyecto
            <input
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Ej. operion-web"
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm font-medium text-[#172334] outline-[#13b8a6]"
            />
          </label>

          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Repositorio GitHub (opcional)
            <select
              value={newProjRepo}
              onChange={(e) => {
                setNewProjRepo(e.target.value);
                if (!newProjName && e.target.value) {
                  setNewProjName(e.target.value.split('/')[1] || e.target.value);
                }
              }}
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm font-medium text-[#172334] bg-white outline-[#13b8a6]"
            >
              <option value="">Seleccionar repo de GitHub...</option>
              {githubRepos.map((r) => (
                <option key={r.full_name} value={r.full_name}>
                  {r.full_name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Propósito breve
            <input
              value={newProjPurpose}
              onChange={(e) => setNewProjPurpose(e.target.value)}
              placeholder="Qué resuelve este proyecto"
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm font-medium text-[#172334] outline-[#13b8a6]"
            />
          </label>

          <button
            type="submit"
            className="min-h-[40px] rounded-lg bg-[#13b8a6] hover:bg-[#078e85] text-white text-xs font-bold px-4 transition cursor-pointer"
          >
            Guardar proyecto
          </button>
        </form>
      )}

      {/* Selector horizontal de proyectos con contador de mejoras */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#8997a6]">
            PROYECTO ACTIVO ({projects.length})
          </span>
          {activeProject && activeRepoUrl && (
            <a
              href={activeRepoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#078e85] bg-[#e6f8f4] hover:bg-[#d2f3eb] px-3 py-1 rounded-full no-underline transition"
            >
              <Github className="w-3.5 h-3.5" />
              <span>{activeRepoRef}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {projects.map((p) => {
            const selected = activeProject?.id === p.id;
            const impCount = repoReadByProject[p.id]?.improvements?.length || 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                  selected
                    ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                    : 'bg-[#f6f8fa] text-[#4c5b6e] border-[#e7ecf1] hover:border-[#b9e7e0]'
                }`}
              >
                <span>{p.name}</span>
                {impCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                      selected ? 'bg-[#1e3a4c] text-[#55dacd]' : 'bg-[#e6f8f4] text-[#078e85]'
                    }`}
                  >
                    {impCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeProject && (
          <p className="mt-3 text-xs text-[#6f7f90] m-0">
            {activeProject.purpose || activeProject.description}
          </p>
        )}
      </div>

      {/* Pestañas de resultados: Comentarios de mejora primero */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#eef1f4] pb-3 mb-4">
          {[
            { id: 'improvements' as const, label: `Mejoras (${improvements.length})` },
            { id: 'dialog' as const, label: `Diálogo (${notes.length})` },
            { id: 'context' as const, label: 'Contexto JSON' },
            { id: 'tasks' as const, label: `Tareas (${tasks.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                subTab === tab.id
                  ? 'bg-[#e3f7f3] text-[#078e85]'
                  : 'bg-[#f2f5f7] text-[#6f7f90] hover:text-[#172334]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Loader cuando lee el repositorio */}
        {readingRepo && (
          <div className="flex items-center gap-3 rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 mb-4">
            <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">
                Analizando {activeProject?.name} para generar comentarios de mejora...
              </p>
              <p className="text-[11px] text-[#607083] m-0">
                Inspeccionando árbol de archivos, stack y oportunidades de mejora.
              </p>
            </div>
          </div>
        )}

        {/* SUBTAB 1: COMENTARIOS DE MEJORA */}
        {subTab === 'improvements' && (
          <div className="space-y-3">
            {!readingRepo && improvements.length === 0 ? (
              <div className="text-center py-8 space-y-3">
                <p className="text-xs text-[#7e8b9d] m-0">
                  Aún no hay comentarios de mejora generados para este proyecto.
                </p>
                <button
                  type="button"
                  onClick={handleReadRepository}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#13b8a6] hover:bg-[#078e85] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Generar comentarios de mejora
                </button>
              </div>
            ) : (
              improvements.map((imp) => (
                <div
                  key={imp.id}
                  className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#101d2d] text-[#55dacd]">
                        {imp.category}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${impactStyles[imp.impact]}`}
                      >
                        {impactLabels[imp.impact]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAntigravityTarget(imp)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#13b8a6] hover:bg-[#078e85] px-2.5 py-1 text-[11px] font-bold text-white transition cursor-pointer"
                      >
                        <Rocket className="w-3 h-3" />
                        Implementar en Antigravity
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCreateTask(imp.title, imp.impact === 'high' ? 'high' : 'medium')
                        }
                        className="rounded-lg border border-[#b9e7e0] bg-white px-2.5 py-1 text-[11px] font-bold text-[#078e85] hover:bg-[#e3f7f3] cursor-pointer"
                      >
                        + Pasar a tarea
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-[#172334] m-0">{imp.title}</h3>
                  <p className="text-xs text-[#4b5c6e] m-0 leading-relaxed">{imp.comment}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* SUBTAB 2: DIÁLOGO */}
        {subTab === 'dialog' && (
          <div className="space-y-3">
            {loadingNotes ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#7e8b9d]">
                <Loader2 className="w-4 h-4 operion-spinner text-[#13b8a6]" />
                Cargando historial del proyecto...
              </div>
            ) : notes.length === 0 ? (
              <p className="text-xs text-[#8997a6] py-6 text-center m-0">
                Aún no hay notas registradas para este proyecto. Escribe abajo para consultar al Asesor IA.
              </p>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
                      {n.note_type === 'fix' ? 'Fallo' : n.note_type === 'idea' ? 'Idea' : 'Nota'}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-[#8997a6]">
                      {n.read_repo_used && (
                        <span className="text-[10px] font-bold text-[#6b59cb] bg-[#eeeafe] px-2 py-0.5 rounded-full">
                          Repo leído
                        </span>
                      )}
                      <span>{new Date(n.created_at).toLocaleString('es-CL')}</span>
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-[#172334] m-0">{n.content}</p>
                  {n.ai_response && (
                    <div className="rounded-lg bg-white border border-[#e7ecf1] p-3 text-xs text-[#435468] whitespace-pre-line flex gap-2.5">
                      <Bot className="w-4 h-4 text-[#13b8a6] shrink-0 mt-0.5" />
                      <span>{n.ai_response}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* SUBTAB 3: CONTEXTO COMPACTO JSON & RIESGOS */}
        {subTab === 'context' && (
          <div className="space-y-4">
            {!repoReadResult && !activeProject?.compact_context ? (
              <div className="text-center py-8 space-y-3">
                <p className="text-xs text-[#7e8b9d] m-0">
                  Todavía no has ejecutado una lectura directa del repositorio para este proyecto.
                </p>
                <button
                  type="button"
                  onClick={handleReadRepository}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#13b8a6] hover:bg-[#078e85] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Leer repositorio ahora
                </button>
              </div>
            ) : (
              <>
                {repoReadResult && (
                  <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#078e85] mb-1">
                      <Sparkles className="w-4 h-4" />
                      Lectura directa de {repoReadResult.repoRef} ({repoReadResult.filesInspected.length} de{' '}
                      {repoReadResult.totalFilesInTree} archivos)
                    </div>
                    <p className="text-xs text-[#3b4d61] m-0">{repoReadResult.summary}</p>
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1.5">
                    CONTEXTO COMPACTO (JSON — BAJO CONSUMO DE TOKENS)
                  </p>
                  <pre className="rounded-xl bg-[#101d2d] text-[#d8e5ec] p-4 text-xs overflow-x-auto m-0">
                    {JSON.stringify(
                      repoReadResult?.compactContext || activeProject?.compact_context,
                      null,
                      2
                    )}
                  </pre>
                </div>

                {repoReadResult && repoReadResult.risks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                      RIESGOS DETECTADOS
                    </p>
                    {repoReadResult.risks.map((r, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#fde2e2] bg-[#fff7f7] p-3 text-xs text-[#7f1d1d] flex gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#e11d48]" />
                        <div>
                          <strong>{r.item}:</strong> {r.description} <em>({r.recommendation})</em>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* SUBTAB 4: TAREAS */}
        {subTab === 'tasks' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Nueva tarea técnica del proyecto..."
                className="flex-1 min-w-[180px] min-h-[38px] rounded-lg border border-[#dce4ea] px-3 text-xs font-medium text-[#172334] outline-[#13b8a6]"
              />
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                className="min-h-[38px] rounded-lg border border-[#dce4ea] px-2.5 text-xs font-bold text-[#172334] bg-white"
              >
                <option value="low">Baja</option>
                <option value="medium">Media</option>
                <option value="high">Alta</option>
                <option value="critical">Crítica</option>
              </select>
              <button
                type="button"
                onClick={() => handleCreateTask(newTaskTitle, newTaskPriority)}
                className="rounded-lg bg-[#13b8a6] hover:bg-[#078e85] text-white px-3.5 text-xs font-bold cursor-pointer"
              >
                Añadir
              </button>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-[#8997a6] py-5 text-center m-0">
                Sin tareas aún para este proyecto.
              </p>
            ) : (
              <div className="divide-y divide-[#eef1f4]">
                {tasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(t)}
                      className="flex items-center gap-2.5 text-left cursor-pointer bg-transparent border-0 p-0"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          t.status === 'done' ? 'text-[#13b8a6]' : 'text-[#bdc9d4]'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold ${
                          t.status === 'done' ? 'line-through text-[#9aa7b5]' : 'text-[#172334]'
                        }`}
                      >
                        {t.title}
                      </span>
                    </button>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#f2f5f7] text-[#607083]">
                      {t.priority}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Formulario de registro técnico + Asesor IA */}
      {activeProject && (
        <form
          onSubmit={handleSendNote}
          className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#91a0b0] m-0">
                ASESOR TÉCNICO · CONTEXTO COMPACTO JSON
              </p>
              <h2 className="text-base sm:text-lg font-semibold text-[#172334] mt-0.5 m-0">
                Registrar en {activeProject.name}
              </h2>
            </div>

            <div className="flex items-center gap-1 bg-[#f2f5f7] p-1 rounded-xl">
              {[
                { id: 'idea' as const, label: 'Idea', icon: Lightbulb },
                { id: 'fix' as const, label: 'Fallo', icon: Wrench },
                { id: 'note' as const, label: 'Nota', icon: StickyNote },
              ].map((t) => {
                const Icon = t.icon;
                const active = noteType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setNoteType(t.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                      active ? 'bg-white text-[#078e85] shadow-xs' : 'text-[#6f7f90] hover:text-[#172334]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <textarea
            rows={3}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder={`Escribe tu ${
              noteType === 'fix' ? 'fallo o bug' : noteType === 'idea' ? 'idea técnica' : 'nota'
            } para ${activeProject.name}...`}
            className="w-full rounded-xl border border-[#dce4ea] bg-[#fafcfd] p-3 text-sm text-[#172334] outline-[#13b8a6] resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#556577] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={readRepoOnNote}
                onChange={(e) => setReadRepoOnNote(e.target.checked)}
                className="accent-[#13b8a6] w-4 h-4"
              />
              Leer repositorio completo en esta consulta
            </label>

            <button
              type="submit"
              disabled={sendingNote || !noteContent.trim()}
              className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-50 px-4 py-2 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
            >
              {sendingNote ? (
                <Loader2 className="w-4 h-4 operion-spinner" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {sendingNote ? 'Consultando...' : 'Consultar Asesor IA'}
            </button>
          </div>
        </form>
      )}

      {/* Modal para elegir conversación existente o crear una nueva en Antigravity */}
      {antigravityTarget && (
        <div
          onClick={() => setAntigravityTarget(null)}
          className="fixed inset-0 z-50 bg-[#101d2d]/55 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[500px] rounded-t-[20px] sm:rounded-[18px] bg-white border-t sm:border border-[#e7ecf1] p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#078e85] m-0">
                  IMPLEMENTAR EN ANTIGRAVITY
                </p>
                <h2 className="text-lg font-bold text-[#172334] mt-1 m-0">
                  {antigravityTarget.title}
                </h2>
                <p className="text-xs text-[#6f7f90] mt-1 m-0">
                  Elige cómo abrir Antigravity. Copiaremos el texto listo para pegar.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAntigravityTarget(null)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full bg-[#f1f4f6] text-[#657484] hover:bg-[#e5eaee] grid place-items-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => handleLaunchAntigravity('existing')}
                className="w-full text-left rounded-xl border border-[#dce4ea] bg-[#fafcfd] hover:border-[#13b8a6] p-4 flex items-start gap-3 transition cursor-pointer"
              >
                <span className="w-9 h-9 rounded-lg bg-[#e6f8f4] text-[#078e85] grid place-items-center shrink-0">
                  <MessagesSquare className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#172334] m-0">
                    Escoger conversación existente
                  </p>
                  <p className="text-xs text-[#6f7f90] mt-0.5 m-0">
                    Copia la mejora y abre Antigravity para que elijas el chat del proyecto y la pegues.
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 text-[#8997a6] shrink-0 mt-1" />
              </button>

              <button
                type="button"
                onClick={() => handleLaunchAntigravity('new')}
                className="w-full text-left rounded-xl border border-[#13b8a6] bg-[#f4fdfb] hover:bg-[#e3f7f3] p-4 flex items-start gap-3 transition cursor-pointer"
              >
                <span className="w-9 h-9 rounded-lg bg-[#13b8a6] text-white grid place-items-center shrink-0">
                  <MessageSquarePlus className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#172334] m-0">
                    Crear nueva conversación (+ link del repositorio)
                  </p>
                  <p className="text-xs text-[#607083] mt-0.5 m-0">
                    Copia la mejora junto al enlace{' '}
                    <strong className="text-[#078e85] break-all">{activeRepoUrl}</strong> y abre Antigravity para empezar un chat nuevo.
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 text-[#078e85] shrink-0 mt-1" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
