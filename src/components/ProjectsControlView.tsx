import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FolderGit2,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  StickyNote,
  Wrench,
} from 'lucide-react';
import type {
  GitHubRepoSummary,
  Project,
  ProjectNote,
  RepoReadResult,
  Task,
  TaskPriority,
} from '../types';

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
  const [subTab, setSubTab] = useState<'dialog' | 'context' | 'tasks'>('dialog');
  const [noteType, setNoteType] = useState<'idea' | 'fix' | 'note'>('idea');
  const [noteContent, setNoteContent] = useState('');
  const [readRepoOnNote, setReadRepoOnNote] = useState(false);

  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [repoReadResult, setRepoReadResult] = useState<RepoReadResult | null>(null);

  const [loadingNotes, setLoadingNotes] = useState(false);
  const [sendingNote, setSendingNote] = useState(false);
  const [readingRepo, setReadingRepo] = useState(false);

  // Nuevo proyecto modal inline
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjPurpose, setNewProjPurpose] = useState('');
  const [newProjRepo, setNewProjRepo] = useState('');

  // Nueva tarea
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];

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
    setRepoReadResult(null);

    return () => {
      cancelled = true;
    };
  }, [activeProject?.id]);

  const handleReadRepository = async () => {
    if (!activeProject) return;
    setReadingRepo(true);
    try {
      const repoRef = activeProject.repo_ref || `sony0908/${activeProject.slug}`;
      const res = await fetch(`/api/v1/projects/${activeProject.id}/read-repo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_ref: repoRef,
          project_name: activeProject.name,
          project_purpose: activeProject.purpose,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setRepoReadResult(data.data);
        onUpdateProjectContext(activeProject.id, data.data);
        setSubTab('context');
        onNotify(`Repositorio ${data.data.repoRef} leído y resumido en JSON compacto.`);
      } else {
        onNotify(data.error || 'No se pudo leer el repositorio.');
      }
    } catch {
      onNotify('Error de red al leer el repositorio.');
    } finally {
      setReadingRepo(false);
    }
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

  return (
    <section className="mx-auto max-w-[1230px] px-5 sm:px-10 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            CENTRO TÉCNICO · OPERION WEB
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0">
            Proyectos y Asesor IA
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white px-3.5 py-2 text-xs font-bold text-[#172334] hover:bg-[#f6f8fa] transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo proyecto
          </button>

          <button
            type="button"
            disabled={!activeProject || readingRepo}
            onClick={handleReadRepository}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.25)] transition cursor-pointer"
          >
            {readingRepo ? (
              <Loader2 className="w-4 h-4 operion-spinner" />
            ) : (
              <FolderGit2 className="w-4 h-4" />
            )}
            {readingRepo ? 'Leyendo repositorio...' : 'Leer repositorio'}
          </button>
        </div>
      </div>

      {/* Formulario crear proyecto */}
      {showNewProject && (
        <form
          onSubmit={handleAddProjectSubmit}
          className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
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

      {/* Selector horizontal de proyectos */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <span className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#8997a6]">
            PROYECTO ACTIVO ({projects.length})
          </span>
          {activeProject && (
            <span className="text-xs font-semibold text-[#078e85] bg-[#e6f8f4] px-2.5 py-1 rounded-full">
              {activeProject.repo_ref || `sony0908/${activeProject.slug}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {projects.map((p) => {
            const selected = activeProject?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer border ${
                  selected
                    ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                    : 'bg-[#f6f8fa] text-[#4c5b6e] border-[#e7ecf1] hover:border-[#b9e7e0]'
                }`}
              >
                {p.name}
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

      {/* Formulario de registro técnico + Asesor IA */}
      {activeProject && (
        <form
          onSubmit={handleSendNote}
          className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#91a0b0] m-0">
                ASESOR TÉCNICO · CONTEXTO COMPACTO JSON
              </p>
              <h2 className="text-lg font-semibold text-[#172334] mt-0.5 m-0">
                ¿Qué quieres registrar en {activeProject.name}?
              </h2>
            </div>

            <div className="flex items-center gap-1.5 bg-[#f2f5f7] p-1 rounded-xl">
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
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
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
            className="w-full rounded-xl border border-[#dce4ea] bg-[#fafcfd] p-3.5 text-sm text-[#172334] outline-[#13b8a6] resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#556577] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={readRepoOnNote}
                onChange={(e) => setReadRepoOnNote(e.target.checked)}
                className="accent-[#13b8a6] w-4 h-4"
              />
              Ordenar a la IA leer el repositorio en GitHub en esta consulta (máximo detalle)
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
              {sendingNote ? 'Consultando a la IA...' : 'Consultar Asesor IA'}
            </button>
          </div>
        </form>
      )}

      {/* Pestañas de resultados */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#eef1f4] pb-3 mb-4">
          {[
            { id: 'dialog' as const, label: `Diálogo (${notes.length})` },
            { id: 'context' as const, label: 'Contexto JSON & Diagnóstico' },
            { id: 'tasks' as const, label: `Tareas (${tasks.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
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
              <p className="text-sm font-bold text-[#078e85] m-0">
                Inspeccionando árbol y archivos clave en GitHub...
              </p>
              <p className="text-xs text-[#607083] m-0">
                Generando contexto compacto en JSON y detectando riesgos/tareas.
              </p>
            </div>
          </div>
        )}

        {/* SUBTAB 1: DIÁLOGO */}
        {subTab === 'dialog' && (
          <div className="space-y-3">
            {loadingNotes ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#7e8b9d]">
                <Loader2 className="w-4 h-4 operion-spinner text-[#13b8a6]" />
                Cargando historial del proyecto...
              </div>
            ) : notes.length === 0 ? (
              <p className="text-xs text-[#8997a6] py-6 text-center m-0">
                Aún no hay notas registradas para este proyecto. Escribe arriba para consultar al Asesor IA.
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

        {/* SUBTAB 2: CONTEXTO COMPACTO JSON & DIAGNÓSTICO */}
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

                {repoReadResult && repoReadResult.suggestedTasks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                      TAREAS SUGERIDAS POR LA IA
                    </p>
                    {repoReadResult.suggestedTasks.map((st, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7ecf1] p-3 bg-[#fafcfd]"
                      >
                        <div>
                          <p className="text-xs font-bold text-[#172334] m-0">{st.title}</p>
                          <p className="text-[11px] text-[#6f7f90] m-0">{st.reason}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCreateTask(st.title, st.priority)}
                          className="rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] px-2.5 py-1 text-[11px] font-bold text-[#078e85] hover:bg-[#e3f7f3] cursor-pointer"
                        >
                          + Agregar a tareas
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* SUBTAB 3: TAREAS */}
        {subTab === 'tasks' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Nueva tarea técnica del proyecto..."
                className="flex-1 min-w-[200px] min-h-[38px] rounded-lg border border-[#dce4ea] px-3 text-xs font-medium text-[#172334] outline-[#13b8a6]"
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
                      className="flex items-center gap-2.5 text-left cursor-pointer"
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
    </section>
  );
};
