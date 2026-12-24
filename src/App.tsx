import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  CalendarDays,
  Compass,
  FolderGit2,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import type {
  AILearningProfile,
  DayEntryType,
  GeneratedSkillDraft,
  GitHubRepoSummary,
  PersonalArea,
  Project,
  RepoReadResult,
  ShiftOverrideEntry,
  ShiftSettings,
} from './types';
import {
  formatChileDate,
  loadCalendarState,
  saveCalendarState,
} from './utils/shifts';
import { HomeCalendarView } from './components/HomeCalendarView';
import { ProjectsControlView } from './components/ProjectsControlView';
import { AILearningView } from './components/AILearningView';
import { UserStudyView } from './components/UserStudyView';
import { AINewsView } from './components/AINewsView';
import { SettingsView } from './components/SettingsView';
import { FirebaseQuotaBar } from './components/FirebaseQuotaBar';
import { OperionLogo } from './components/OperionLogo';

type ActiveView = 'home' | 'projects' | 'ai-learning' | 'study' | 'ai-news' | 'settings';

const AI_LEARNING_STORAGE_KEY = 'operion-ai-learning-v1';
const STUDY_MASTERY_STORAGE_KEY = 'operion-study-mastery-v1';
const TREND_MASTERY_STORAGE_KEY = 'operion-trend-mastery-v1';
const THEME_STORAGE_KEY = 'operion-theme-v1';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark-theme', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Estado local del calendario de turnos 2x2 (compatible con operion-app)
  const [calendarState, setCalendarState] = useState(() => loadCalendarState());

  // Estado de proyectos y repos de GitHub
  const [projects, setProjects] = useState<Project[]>([]);
  const [githubRepos, setGithubRepos] = useState<GitHubRepoSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [notesRecordedCount, setNotesRecordedCount] = useState(0);

  // Estado de IA Aprendizaje
  const [aiProfile, setAiProfile] = useState<AILearningProfile | null>(() => {
    try {
      const saved = localStorage.getItem(AI_LEARNING_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [analyzingAI, setAnalyzingAI] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState('');

  // Estado de dominio personal por proyecto (sección Aprendizaje 📚)
  const [masteryByProject, setMasteryByProject] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(STUDY_MASTERY_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Estado de dominio personal por tendencia (sección IA Novedades)
  const [masteryByTrend, setMasteryByTrend] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(TREND_MASTERY_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Toast estilo operion-app
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  useEffect(() => {
    saveCalendarState(calendarState);
  }, [calendarState]);

  useEffect(() => {
    if (aiProfile) {
      try {
        localStorage.setItem(AI_LEARNING_STORAGE_KEY, JSON.stringify(aiProfile));
      } catch {
        // ignore
      }
    }
  }, [aiProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(STUDY_MASTERY_STORAGE_KEY, JSON.stringify(masteryByProject));
    } catch {
      // ignore
    }
  }, [masteryByProject]);

  useEffect(() => {
    try {
      localStorage.setItem(TREND_MASTERY_STORAGE_KEY, JSON.stringify(masteryByTrend));
    } catch {
      // ignore
    }
  }, [masteryByTrend]);

  // Cargar proyectos y repositorios al iniciar
  useEffect(() => {
    let cancelled = false;

    const initData = async () => {
      try {
        const [projRes, reposRes] = await Promise.all([
          fetch('/api/v1/projects').then((r) => r.json()).catch(() => null),
          fetch('/api/v1/integrations/github/repos').then((r) => r.json()).catch(() => null),
        ]);

        if (cancelled) return;

        const apiProjects: Project[] = projRes?.success ? projRes.data || [] : [];
        const repos: GitHubRepoSummary[] = reposRes?.success ? reposRes.data || [] : [];
        setGithubRepos(repos);

        // Fusionar proyectos con repos públicos principales si aún no existen
        const merged: Project[] = [...apiProjects];
        const existingSlugs = new Set(merged.map((p) => p.slug.toLowerCase()));

        for (const repo of repos.slice(0, 8)) {
          const slug = repo.name.toLowerCase();
          if (!existingSlugs.has(slug)) {
            merged.push({
              id: `gh-${slug}`,
              owner_id: 'local',
              name: repo.name,
              slug,
              description: repo.description || `Repositorio GitHub ${repo.full_name}`,
              purpose: repo.description || `Proyecto en ${repo.language || 'Web'} (${repo.full_name})`,
              status: 'active',
              repo_ref: repo.full_name,
              created_at: repo.updated_at,
              updated_at: repo.updated_at,
            });
            existingSlugs.add(slug);
          }
        }

        if (merged.length === 0) {
          merged.push({
            id: 'p-operion-web',
            owner_id: 'local',
            name: 'operion-web',
            slug: 'operion-web',
            description: 'Centro de control personal y técnico Operion',
            purpose: 'Unificar calendario de turnos 2×2, proyectos con IA y aprendizaje.',
            status: 'active',
            repo_ref: 'sony0908/operion-web',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }

        setProjects(merged);
        setSelectedProjectId((prev) => prev || merged[0].id);
      } catch {
        // fallback silencioso
      }
    };

    initData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Ejecutar análisis inicial de IA Aprendizaje si aún no existe perfil guardado
  const runAILearningAnalysis = async () => {
    setAnalyzingAI(true);
    setAnalyzeStage('Escaneando tus repositorios de GitHub y proyectos activos...');
    const t1 = setTimeout(() => {
      setAnalyzeStage('Extrayendo patrones repetidos de tu forma de trabajar...');
    }, 700);
    const t2 = setTimeout(() => {
      setAnalyzeStage('Calculando nivel de autonomía para creación de skills personalizadas...');
    }, 1400);

    try {
      const res = await fetch('/api/v1/ai-learning/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repos: githubRepos,
          notesCount: notesRecordedCount,
          tasksCount: calendarState.tasks.length,
          existingProfile: aiProfile,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setAiProfile(data.data);
        showToast('Perfil de IA Aprendizaje actualizado.');
      }
    } catch {
      showToast('No se pudo actualizar IA Aprendizaje.');
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      setAnalyzingAI(false);
    }
  };

  useEffect(() => {
    if (activeView === 'ai-learning' && !aiProfile && !analyzingAI) {
      runAILearningAnalysis();
    }
  }, [activeView]);

  const handleUpdateShiftSettings = (next: ShiftSettings) => {
    setCalendarState((prev) => ({ ...prev, shiftSettings: next }));
  };

  const handleSetShiftOverride = (
    date: string,
    override: ShiftOverrideEntry | null,
    linkPartner = true
  ) => {
    setCalendarState((prev) => {
      const nextOverrides = { ...(prev.shiftOverrides || {}) };
      const previous = nextOverrides[date];

      // Si antes estaba enlazado a otra fecha de cambio y ahora se cambia/elimina, limpiamos el enlace anterior
      if (previous?.type === 'swap' && previous.swapWithDate && nextOverrides[previous.swapWithDate]?.swapWithDate === date) {
        delete nextOverrides[previous.swapWithDate];
      }

      if (override === null) {
        delete nextOverrides[date];
      } else {
        nextOverrides[date] = override;
        if (override.type === 'swap' && override.swapWithDate && linkPartner && override.swapWithDate !== date) {
          nextOverrides[override.swapWithDate] = {
            type: 'swap',
            swapWithDate: date,
            swapNote: override.swapNote,
          };
        }
      }
      return { ...prev, shiftOverrides: nextOverrides };
    });

    if (!override) {
      showToast('Día restaurado al ciclo 2×2 normal.');
    } else if (override.type === 'swap' && override.swapWithDate) {
      showToast(`Cambio de turno guardado (⇄ ${override.swapWithDate}).`);
    } else if (override.type === 'off') {
      showToast('Día marcado como turno sacado (libre).');
    } else if (override.type === 'extra') {
      showToast('Día marcado como turno extra.');
    } else {
      showToast('Cambio de turno guardado.');
    }
  };

  const handleAddDayEntry = (entry: {
    date: string;
    type: DayEntryType;
    text: string;
    emoji?: string;
    time?: string;
    area?: PersonalArea;
  }) => {
    const newId = Date.now() + Math.floor(Math.random() * 1000);
    setCalendarState((prev) => ({
      ...prev,
      dayEntries: [
        {
          id: newId,
          date: entry.date,
          type: entry.type,
          text: entry.text,
          emoji: entry.emoji,
          time: entry.time,
          area: entry.area,
          done: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.dayEntries,
      ],
    }));
    const labelMap: Record<DayEntryType, string> = {
      note: 'Nota guardada',
      reminder: 'Recordatorio guardado',
      alarm: 'Alarma guardada',
      task: 'Tarea guardada',
    };
    showToast(`${labelMap[entry.type]} en el día.`);
  };

  const handleToggleDayEntry = (id: number) => {
    setCalendarState((prev) => ({
      ...prev,
      dayEntries: prev.dayEntries.map((e) => (e.id === id ? { ...e, done: !e.done } : e)),
    }));
  };

  const handleDeleteDayEntry = (id: number) => {
    setCalendarState((prev) => ({
      ...prev,
      dayEntries: prev.dayEntries.filter((e) => e.id !== id),
    }));
    showToast('Registro eliminado.');
  };

  const handleToggleLegacyTask = (id: number) => {
    setCalendarState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }));
  };

  const handleDeleteLegacyTask = (id: number) => {
    setCalendarState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
    showToast('Tarea eliminada.');
  };

  const handleDeleteLegacyReminder = (id: number) => {
    setCalendarState((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== id),
    }));
    showToast('Recordatorio eliminado.');
  };

  const handleCreateProject = async (payload: { name: string; purpose: string; repo_ref?: string }) => {
    try {
      const res = await fetch('/api/v1/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const created: Project = { ...data.data, repo_ref: payload.repo_ref || data.data.repo_ref };
        setProjects((prev) => [created, ...prev]);
        setSelectedProjectId(created.id);
        showToast(`Proyecto "${created.name}" creado.`);
      }
    } catch {
      showToast('Error al crear el proyecto.');
    }
  };

  const handleUpdateProjectContext = (projectId: string, result: RepoReadResult) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, compact_context: result.compactContext, repo_ref: result.repoRef } : p
      )
    );
  };

  const handleTogglePattern = (areaId: string, patternId: string) => {
    setAiProfile((prev) => {
      if (!prev) return prev;
      const areas = prev.areas.map((area) => {
        if (area.id !== areaId) return area;
        const patterns = area.patterns.map((p) =>
          p.id === patternId ? { ...p, confirmed: !p.confirmed } : p
        );
        const confirmedCount = patterns.filter((p) => p.confirmed).length;
        const baseScore =
          34 + confirmedCount * 15 + Math.min(18, area.evidenceCount * 2) - area.gaps.length * 5;
        const learnedPct = Math.max(25, Math.min(96, baseScore));
        return {
          ...area,
          patterns,
          learnedPct,
          remainingPct: 100 - learnedPct,
          readyForSkill: learnedPct >= 70,
        };
      });
      const overallAutonomyPct = Math.round(
        areas.reduce((acc, a) => acc + a.learnedPct, 0) / Math.max(1, areas.length)
      );
      return { ...prev, areas, overallAutonomyPct, updatedAt: new Date().toISOString() };
    });
  };

  const handleSkillGenerated = (areaId: string, draft: GeneratedSkillDraft) => {
    setAiProfile((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        areas: prev.areas.map((a) => (a.id === areaId ? { ...a, skillDraft: draft } : a)),
      };
    });
  };

  const learnedRules = useMemo(() => {
    if (!aiProfile) return [];
    return aiProfile.areas.flatMap((a) => a.patterns.filter((p) => p.confirmed).map((p) => p.rule));
  }, [aiProfile]);

  const todayFormatted = useMemo(
    () => formatChileDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }),
    []
  );

  const navItems: Array<{ id: ActiveView; label: string; icon: React.ComponentType<any>; badge?: string }> = [
    { id: 'home', label: 'Inicio', icon: CalendarDays },
    { id: 'projects', label: 'Proyectos', icon: FolderGit2, badge: String(projects.length || '') },
    {
      id: 'ai-learning',
      label: 'IA Aprendizaje',
      icon: Brain,
      badge: aiProfile ? `${aiProfile.overallAutonomyPct}%` : undefined,
    },
    { id: 'study', label: 'Aprendizaje', icon: BookOpen },
    { id: 'ai-news', label: 'IA Novedades', icon: Compass },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  const handleSelectNav = (id: ActiveView) => {
    setActiveView(id);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#f6f8fa] text-[#172334] flex flex-col">
      {/* Topbar limpia y compacta para celular con botón hamburguesa siempre accesible */}
      <header className="sticky top-0 z-30 h-[56px] sm:h-[64px] px-3 sm:px-6 border-b border-[#e7ecf1] bg-white/95 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menú lateral"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-[#e7ecf1] bg-[#f6f8fa] hover:bg-[#eaf3f7] text-[#172334] grid place-items-center transition cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer"
          >
            <OperionLogo
              className="w-8 h-8 sm:w-9 sm:h-9 shrink-0"
              variant={theme === 'dark' ? 'dark' : 'light'}
            />
            <span className="font-display font-bold text-xl sm:text-2xl tracking-[-0.5px] text-[#172334]">
              operion
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <FirebaseQuotaBar onNotify={showToast} />
          <span className="hidden lg:inline text-xs font-medium text-[#7e8b9d] capitalize">
            {todayFormatted}
          </span>
        </div>
      </header>

      {/* Menú lateral tipo hamburguesa (Drawer oscuro fiel a operion-app) */}
      {drawerOpen && (
        <div
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-[#101d2d]/45 backdrop-blur-[1px] transition-opacity"
        />
      )}

      <aside
        aria-label="Menú lateral Operion"
        className={`fixed top-0 left-0 z-50 h-full w-[264px] bg-[#101d2d] text-[#c6d0dc] p-6 flex flex-col shadow-2xl transition-transform duration-200 ease-out ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between pb-7">
          <div className="flex items-center gap-2.5">
            <OperionLogo className="w-9 h-9 shrink-0" variant="dark" />
            <span className="font-display font-bold text-2xl tracking-[-0.5px] text-white">
              operion
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Cerrar menú"
            className="w-8 h-8 rounded-lg bg-[#1b2b3d] text-[#c6d0dc] hover:text-white grid place-items-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="grid gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#183a48] text-[#55dacd] font-semibold'
                    : 'text-[#9dacbd] hover:text-[#eaf3f7] hover:bg-[#1b2b3d]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
                {item.badge && (
                  <span className="ml-auto text-[11px] font-bold bg-[#2a4052] text-[#d8e5ec] rounded-full px-2 py-0.5">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto pt-6 border-t border-[#1e3146] space-y-2">
          <div className="text-[11px] text-[#718197] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#45d3a7] inline-block" />
            Guardado en este dispositivo
          </div>
          <p className="text-[10px] text-[#5c6f85] m-0">
            Operion v2 · Turnos, Proyectos e IA
          </p>
        </div>
      </aside>

      {/* Contenido principal */}
      <main className="flex-1 min-w-0">
        {activeView === 'home' && (
          <HomeCalendarView
            shiftSettings={calendarState.shiftSettings}
            tasks={calendarState.tasks}
            reminders={calendarState.reminders}
            dayEntries={calendarState.dayEntries}
            shiftOverrides={calendarState.shiftOverrides}
            onSetShiftOverride={handleSetShiftOverride}
            onUpdateShiftSettings={handleUpdateShiftSettings}
            onAddDayEntry={handleAddDayEntry}
            onToggleDayEntry={handleToggleDayEntry}
            onDeleteDayEntry={handleDeleteDayEntry}
            onToggleLegacyTask={handleToggleLegacyTask}
            onDeleteLegacyTask={handleDeleteLegacyTask}
            onDeleteLegacyReminder={handleDeleteLegacyReminder}
            onNotify={showToast}
          />
        )}

        {activeView === 'projects' && (
          <ProjectsControlView
            projects={projects}
            githubRepos={githubRepos}
            selectedProjectId={selectedProjectId}
            learnedRules={learnedRules}
            onSelectProject={setSelectedProjectId}
            onCreateProject={handleCreateProject}
            onUpdateProjectContext={handleUpdateProjectContext}
            onNoteRecorded={() => setNotesRecordedCount((c) => c + 1)}
            onNotify={showToast}
          />
        )}

        {activeView === 'ai-learning' && (
          <AILearningView
            profile={aiProfile}
            analyzing={analyzingAI}
            analyzeStage={analyzeStage}
            onRunAnalysis={runAILearningAnalysis}
            onTogglePattern={handleTogglePattern}
            onSkillGenerated={handleSkillGenerated}
            onNotify={showToast}
          />
        )}

        {activeView === 'study' && (
          <UserStudyView
            projects={projects}
            selectedProjectId={selectedProjectId}
            onSelectProject={setSelectedProjectId}
            masteryByProject={masteryByProject}
            onUpdateMastery={(projectId, scorePct) =>
              setMasteryByProject((prev) => ({ ...prev, [projectId]: scorePct }))
            }
            onNotify={showToast}
          />
        )}

        {activeView === 'ai-news' && (
          <AINewsView
            masteryByTrend={masteryByTrend}
            onUpdateTrendMastery={(trendId, scorePct) =>
              setMasteryByTrend((prev) => ({ ...prev, [trendId]: scorePct }))
            }
            onNotify={showToast}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            shiftSettings={calendarState.shiftSettings}
            theme={theme}
            onChangeTheme={setTheme}
            onUpdateShiftSettings={handleUpdateShiftSettings}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Toast estilo operion-app */}
      <div
        role="status"
        className={`fixed left-1/2 bottom-6 z-50 -translate-x-1/2 rounded-lg bg-[#172536] text-white px-4 py-2.5 text-xs font-medium shadow-xl transition-all duration-200 ${
          toastMsg ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        {toastMsg}
      </div>
    </div>
  );
}
