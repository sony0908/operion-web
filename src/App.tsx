import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  CalendarDays,
  Compass,
  FolderGit2,
  Lightbulb,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AILearningProfile,
  AITrendItem,
  DayEntryType,
  GeneratedSkillDraft,
  GitHubRepoSummary,
  IdeaStatus,
  PersonalArea,
  Project,
  RepoReadResult,
  ShiftOverrideEntry,
  ShiftSettings,
  UserSetupProfile,
  VoiceIdeaItem,
} from './types';
import {
  formatChileDate,
  loadCalendarState,
  saveCalendarState,
  todayISO,
} from './utils/shifts';
import {
  CLIENT_DEVICE_ID,
  resolveRedirectSignIn,
  saveUserCloudState,
  signInWithGoogleCloud,
  signInWithGoogleRedirect,
  signOutGoogleCloud,
  subscribeAuthUser,
  subscribeMacroDroidInbox,
  subscribeUserCloudState,
  type CloudUserState,
  type SyncStatus,
} from './utils/firebaseSync';
import { HomeCalendarView } from './components/HomeCalendarView';
import { ProjectsControlView } from './components/ProjectsControlView';
import { AILearningView } from './components/AILearningView';
import { UserStudyView } from './components/UserStudyView';
import { AINewsView } from './components/AINewsView';
import { IdeasVoiceView } from './components/IdeasVoiceView';
import { SettingsView } from './components/SettingsView';
import { FirebaseQuotaBar } from './components/FirebaseQuotaBar';
import { OperionLogo } from './components/OperionLogo';

type ActiveView = 'home' | 'ideas' | 'projects' | 'ai-learning' | 'study' | 'ai-news' | 'settings';

const AI_LEARNING_STORAGE_KEY = 'operion-ai-learning-v1';
const STUDY_MASTERY_STORAGE_KEY = 'operion-study-mastery-v1';
const TREND_MASTERY_STORAGE_KEY = 'operion-trend-mastery-v1';
const SAVED_TRENDS_STORAGE_KEY = 'operion-saved-trends-v1';
const DISMISSED_TRENDS_STORAGE_KEY = 'operion-dismissed-trends-v1';
const USER_SETUP_STORAGE_KEY = 'operion-user-setup-v1';
const VOICE_IDEAS_STORAGE_KEY = 'operion-voice-ideas-v1';
const VOICE_INBOX_KEY_STORAGE = 'operion-voice-inbox-key-v1';
const THEME_STORAGE_KEY = 'operion-theme-v1';

const DEFAULT_USER_SETUP: UserSetupProfile = {
  pc: {
    cpu: '',
    gpu: '',
    ram: '',
    os: 'Windows 11',
    notes: '',
  },
  platforms: ['Gemini Pro', 'Antigravity', 'Google Drive', 'NotebookLM', 'GitHub', 'Vercel', 'Firebase'],
  projects: [
    {
      id: 'setup-proj-operion',
      name: 'Operion',
      stack: 'React, Vite, TypeScript, Firebase, Vercel',
      goal: 'Calendario personal, proyectos IA y radar de tendencias',
    },
  ],
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('voice') === '1') return 'ideas';
    } catch {
      // ignore
    }
    return 'home';
  });
  const [autoStartMic, setAutoStartMic] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('voice') === '1';
    } catch {
      return false;
    }
  });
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

  // Tarjetas guardadas y descartadas de IA Novedades (sincronizadas con Firebase)
  const [savedTrends, setSavedTrends] = useState<AITrendItem[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_TRENDS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [dismissedTrendIds, setDismissedTrendIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DISMISSED_TRENDS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Perfil de PC, plataformas de pago y proyectos para recomendaciones personalizadas
  const [userSetup, setUserSetup] = useState<UserSetupProfile>(() => {
    try {
      const raw = localStorage.getItem(USER_SETUP_STORAGE_KEY);
      if (!raw) return DEFAULT_USER_SETUP;
      const parsed = JSON.parse(raw);
      return {
        pc: { ...DEFAULT_USER_SETUP.pc, ...(parsed.pc || {}) },
        platforms: Array.isArray(parsed.platforms) ? parsed.platforms : DEFAULT_USER_SETUP.platforms,
        projects: Array.isArray(parsed.projects) ? parsed.projects : DEFAULT_USER_SETUP.projects,
      };
    } catch {
      return DEFAULT_USER_SETUP;
    }
  });

  // Buzón híbrido de Ideas y Voz (P40i / Mic / MacroDroid / Chats Gemini)
  const [voiceIdeas, setVoiceIdeas] = useState<VoiceIdeaItem[]>(() => {
    try {
      const raw = localStorage.getItem(VOICE_IDEAS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [voiceInboxKey, setVoiceInboxKey] = useState<string>(() => {
    try {
      const existing = localStorage.getItem(VOICE_INBOX_KEY_STORAGE);
      if (existing) return existing;
      const generated = `opv_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
      localStorage.setItem(VOICE_INBOX_KEY_STORAGE, generated);
      return generated;
    } catch {
      return 'opv_operion_default';
    }
  });

  // Estado de sincronización en la nube (Firebase Auth + Firestore)
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('disconnected');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const cloudReadyRef = useRef(false);
  const suppressCloudPushRef = useRef(false);
  const latestLocalStateRef = useRef<CloudUserState>({});

  latestLocalStateRef.current = {
    calendarState,
    savedTrends,
    dismissedTrendIds,
    masteryByProject,
    masteryByTrend,
    aiProfile,
    userSetup,
    voiceIdeas,
    voiceInboxKey,
    theme,
  };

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

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_TRENDS_STORAGE_KEY, JSON.stringify(savedTrends));
    } catch {
      // ignore
    }
  }, [savedTrends]);

  useEffect(() => {
    try {
      localStorage.setItem(DISMISSED_TRENDS_STORAGE_KEY, JSON.stringify(dismissedTrendIds));
    } catch {
      // ignore
    }
  }, [dismissedTrendIds]);

  useEffect(() => {
    try {
      localStorage.setItem(USER_SETUP_STORAGE_KEY, JSON.stringify(userSetup));
    } catch {
      // ignore
    }
  }, [userSetup]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_IDEAS_STORAGE_KEY, JSON.stringify(voiceIdeas));
    } catch {
      // ignore
    }
  }, [voiceIdeas]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_INBOX_KEY_STORAGE, voiceInboxKey);
    } catch {
      // ignore
    }
  }, [voiceInboxKey]);

  // Suscripción a Firebase Auth + resolver retorno si se usó redirección
  useEffect(() => {
    resolveRedirectSignIn().catch((err: any) => {
      if (err?.code) {
        setSyncError(`Error al volver del inicio de sesión (${err.code}): ${err.message || ''}`);
      }
    });
    const unsub = subscribeAuthUser((user) => {
      setCloudUser(user);
      if (!user) {
        cloudReadyRef.current = false;
        setSyncStatus('disconnected');
      } else {
        setSyncError(null);
        setSyncStatus('connecting');
      }
    });
    return () => unsub();
  }, []);

  // Suscripción en tiempo real a Firestore cuando hay sesión iniciada
  useEffect(() => {
    if (!cloudUser) return;
    let firstSnapshot = true;

    const unsub = subscribeUserCloudState(
      cloudUser.uid,
      async (remote) => {
        setSyncError(null);

        if (!remote) {
          // Primer inicio de sesión: subir datos locales actuales a la nube
          cloudReadyRef.current = true;
          setSyncStatus('syncing');
          try {
            await saveUserCloudState(cloudUser.uid, latestLocalStateRef.current);
            setSyncStatus('synced');
            setLastSyncedAt(Date.now());
          } catch (err: any) {
            setSyncStatus('error');
            setSyncError(
              err?.code === 'permission-denied'
                ? 'Permiso denegado en Firestore: verifica que hayas publicado las reglas de seguridad en Firebase.'
                : `Error al subir datos iniciales: ${err?.message || 'desconocido'}`
            );
          }
          firstSnapshot = false;
          return;
        }

        // Ignorar eco de nuestra propia escritura si ya estamos hidratados
        if (!firstSnapshot && remote.updatedByDevice === CLIENT_DEVICE_ID) {
          setSyncStatus('synced');
          setLastSyncedAt(remote.updatedAt || Date.now());
          return;
        }

        suppressCloudPushRef.current = true;
        const local = latestLocalStateRef.current;

        // Fusionar guardadas y descartadas en la primera carga para no perder datos locales
        let needsMergePush = false;
        let nextSaved = Array.isArray(remote.savedTrends) ? remote.savedTrends : [];
        let nextDismissed = Array.isArray(remote.dismissedTrendIds) ? remote.dismissedTrendIds : [];

        if (firstSnapshot) {
          const remoteSavedIds = new Set(nextSaved.map((t) => t.id));
          const extraLocalSaved = (local.savedTrends || []).filter((t) => !remoteSavedIds.has(t.id));
          if (extraLocalSaved.length > 0) {
            nextSaved = [...extraLocalSaved, ...nextSaved];
            needsMergePush = true;
          }
          const remoteDismissedSet = new Set(nextDismissed);
          const extraLocalDismissed = (local.dismissedTrendIds || []).filter(
            (id) => !remoteDismissedSet.has(id)
          );
          if (extraLocalDismissed.length > 0) {
            nextDismissed = [...nextDismissed, ...extraLocalDismissed];
            needsMergePush = true;
          }
        }

        if (remote.calendarState) setCalendarState(remote.calendarState);
        setSavedTrends(nextSaved);
        setDismissedTrendIds(nextDismissed);
        if (remote.masteryByProject) setMasteryByProject(remote.masteryByProject);
        if (remote.masteryByTrend) setMasteryByTrend(remote.masteryByTrend);
        if (remote.aiProfile !== undefined) setAiProfile(remote.aiProfile);
        if (remote.userSetup) {
          setUserSetup({
            pc: { ...DEFAULT_USER_SETUP.pc, ...(remote.userSetup.pc || {}) },
            platforms: Array.isArray(remote.userSetup.platforms)
              ? remote.userSetup.platforms
              : DEFAULT_USER_SETUP.platforms,
            projects: Array.isArray(remote.userSetup.projects)
              ? remote.userSetup.projects
              : DEFAULT_USER_SETUP.projects,
          });
        }
        if (remote.voiceInboxKey && typeof remote.voiceInboxKey === 'string') {
          setVoiceInboxKey(remote.voiceInboxKey);
        }
        if (Array.isArray(remote.voiceIdeas)) {
          if (firstSnapshot) {
            const remoteIds = new Set(remote.voiceIdeas.map((i) => i.id));
            const extraLocal = (local.voiceIdeas || []).filter((i) => !remoteIds.has(i.id));
            if (extraLocal.length > 0) {
              setVoiceIdeas([...extraLocal, ...remote.voiceIdeas]);
              needsMergePush = true;
            } else {
              setVoiceIdeas(remote.voiceIdeas);
            }
          } else {
            setVoiceIdeas(remote.voiceIdeas);
          }
        }
        if (remote.theme === 'dark' || remote.theme === 'light') setTheme(remote.theme);

        cloudReadyRef.current = true;
        firstSnapshot = false;
        setSyncStatus('synced');
        setLastSyncedAt(remote.updatedAt || Date.now());

        setTimeout(() => {
          suppressCloudPushRef.current = false;
          if (needsMergePush) {
            saveUserCloudState(cloudUser.uid, {
              ...latestLocalStateRef.current,
              savedTrends: nextSaved,
              dismissedTrendIds: nextDismissed,
            }).catch(() => {
              // ignore merge push error
            });
          }
        }, 120);
      },
      (err: any) => {
        setSyncStatus('error');
        setSyncError(
          err?.code === 'permission-denied'
            ? 'Permiso denegado en Firestore: publica las reglas de seguridad en tu consola de Firebase (Firestore → Reglas).'
            : `No se pudo sincronizar con Firestore: ${err?.message || 'error de red'}`
        );
      }
    );

    return () => unsub();
  }, [cloudUser]);

  // Escuchar notas de voz enviadas desde Soundcore P40i + MacroDroid en tiempo real
  useEffect(() => {
    if (!cloudUser || !voiceInboxKey) return;
    const unsub = subscribeMacroDroidInbox(voiceInboxKey, (incoming) => {
      const now = new Date().toISOString();
      const newItems: VoiceIdeaItem[] = incoming.map((entry) => ({
        id: `macro-${entry.id}-${Date.now()}`,
        rawText: entry.text,
        source: 'macrodroid',
        status: 'inbox',
        createdAt: entry.createdAt || now,
        updatedAt: now,
      }));
      setVoiceIdeas((prev) => [...newItems, ...prev]);
      showToast(`🎧 ${newItems.length} nota(s) recibida(s) desde tus P40i / MacroDroid.`);
    });
    return () => unsub();
  }, [cloudUser, voiceInboxKey]);

  // Subida automática con debounce cuando cambia cualquier dato local
  useEffect(() => {
    if (!cloudUser || !cloudReadyRef.current || suppressCloudPushRef.current) return;

    const timer = setTimeout(async () => {
      if (suppressCloudPushRef.current) return;
      setSyncStatus('syncing');
      try {
        await saveUserCloudState(cloudUser.uid, latestLocalStateRef.current);
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
        setSyncError(null);
      } catch (err: any) {
        setSyncStatus('error');
        setSyncError(
          err?.code === 'permission-denied'
            ? 'Permiso denegado en Firestore: revisa las reglas de seguridad en Firebase.'
            : `Error al guardar en la nube: ${err?.message || 'error de red'}`
        );
      }
    }, 700);

    return () => clearTimeout(timer);
  }, [
    cloudUser,
    calendarState,
    savedTrends,
    dismissedTrendIds,
    masteryByProject,
    masteryByTrend,
    aiProfile,
    userSetup,
    voiceIdeas,
    voiceInboxKey,
    theme,
  ]);

  const handleOrganizeIdea = async (ideaId: string, overrideItem?: VoiceIdeaItem) => {
    const target = overrideItem || voiceIdeas.find((i) => i.id === ideaId);
    if (!target) return;
    try {
      const res = await fetch('/api/v1/ideas/organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: target.rawText,
          chat: target.chat || [],
          todayIso: todayISO(),
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setVoiceIdeas((prev) =>
          prev.map((item) =>
            item.id === ideaId
              ? {
                  ...item,
                  structured: data.data,
                  status: item.status === 'archived' ? 'archived' : 'ready',
                  updatedAt: new Date().toISOString(),
                }
              : item
          )
        );
        showToast('Idea ordenada con resumen, decisiones y plan de acción.');
      } else {
        showToast(data.error || 'No se pudo ordenar la idea.');
      }
    } catch {
      showToast('Error de red al ordenar la idea.');
    }
  };

  const handleCreateIdea = async (
    rawText: string,
    source: VoiceIdeaItem['source'],
    autoOrganize = true
  ) => {
    const now = new Date().toISOString();
    const newItem: VoiceIdeaItem = {
      id: `idea-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rawText: rawText.trim(),
      source,
      status: 'inbox',
      createdAt: now,
      updatedAt: now,
    };
    setVoiceIdeas((prev) => [newItem, ...prev]);
    if (autoOrganize) {
      await handleOrganizeIdea(newItem.id, newItem);
    } else {
      showToast('Guardado en tu bandeja de Ideas y Voz.');
    }
  };

  const handleRefineIdea = async (ideaId: string, message: string) => {
    const target = voiceIdeas.find((i) => i.id === ideaId);
    if (!target) return;
    const now = new Date().toISOString();
    const userMsg = { role: 'user' as const, text: message, at: now };
    const nextChat = [...(target.chat || []), userMsg];

    setVoiceIdeas((prev) =>
      prev.map((item) => (item.id === ideaId ? { ...item, chat: nextChat, updatedAt: now } : item))
    );

    try {
      const res = await fetch('/api/v1/ideas/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: target.rawText,
          structured: target.structured,
          chat: target.chat || [],
          message,
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.reply) {
        const replyMsg = {
          role: 'assistant' as const,
          text: data.data.reply,
          at: new Date().toISOString(),
        };
        setVoiceIdeas((prev) =>
          prev.map((item) =>
            item.id === ideaId
              ? { ...item, chat: [...(item.chat || []), replyMsg], updatedAt: replyMsg.at }
              : item
          )
        );
      }
    } catch {
      showToast('No se pudo responder en el chat de la idea.');
    }
  };

  const handleUpdateIdeaStatus = (ideaId: string, status: IdeaStatus) => {
    setVoiceIdeas((prev) =>
      prev.map((item) =>
        item.id === ideaId ? { ...item, status, updatedAt: new Date().toISOString() } : item
      )
    );
  };

  const handleDeleteIdea = (ideaId: string) => {
    setVoiceIdeas((prev) => prev.filter((item) => item.id !== ideaId));
    showToast('Elemento eliminado de Ideas y Voz.');
  };

  const handleSendIdeaToCalendar = (
    idea: VoiceIdeaItem,
    dateISO: string,
    type: DayEntryType
  ) => {
    const title = idea.structured?.title || idea.rawText.slice(0, 70);
    const details = idea.structured?.summary;
    const text = details && details !== title ? `${title} — ${details}` : title;
    const emoji = type === 'reminder' ? '⏰' : type === 'alarm' ? '🔔' : type === 'task' ? '✅' : '💡';
    handleAddDayEntry({ date: dateISO, type, text, emoji });
    setVoiceIdeas((prev) =>
      prev.map((item) =>
        item.id === idea.id
          ? { ...item, sentToCalendarDate: dateISO, updatedAt: new Date().toISOString() }
          : item
      )
    );
    showToast(`Enviado al calendario (${dateISO}).`);
  };

  const handleSendIdeaToSetupProjects = (idea: VoiceIdeaItem) => {
    const name = idea.structured?.title || idea.rawText.slice(0, 50);
    const stack = idea.structured?.tags?.join(', ') || 'IA, Automatización';
    const goal = idea.structured?.summary || idea.rawText.slice(0, 140);
    const exists = userSetup.projects.some(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (!exists) {
      setUserSetup((prev) => ({
        ...prev,
        projects: [
          ...prev.projects,
          { id: `setup-idea-${Date.now()}`, name, stack, goal },
        ],
      }));
    }
    setVoiceIdeas((prev) =>
      prev.map((item) =>
        item.id === idea.id
          ? { ...item, sentToProjectName: name, updatedAt: new Date().toISOString() }
          : item
      )
    );
    showToast(`"${name}" sumado a tus proyectos de IA Novedades (Para mí).`);
  };

  const handleSignInGoogle = async () => {
    setSyncError(null);
    try {
      const user = await signInWithGoogleCloud();
      if (user) {
        showToast(`Conectado como ${user.email || user.displayName || 'Google'}. Sincronizando...`);
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      let msg = `No se pudo iniciar sesión (${code || 'error'}): ${err?.message || ''}`;
      if (code === 'auth/unauthorized-domain') {
        msg = 'Agrega operion-web-one.vercel.app en Dominios autorizados de Firebase Auth.';
      } else if (code === 'auth/popup-closed-by-user') {
        msg = 'La ventana emergente se cerró antes de completar el acceso. Prueba el botón "Entrar en esta pestaña".';
      }
      setSyncError(msg);
      showToast(msg);
    }
  };

  const handleSignInGoogleRedirect = async () => {
    setSyncError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err: any) {
      const msg = `No se pudo redirigir a Google: ${err?.message || err?.code || 'error'}`;
      setSyncError(msg);
      showToast(msg);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOutGoogleCloud();
    showToast('Sesión cerrada. Operion sigue funcionando en modo local.');
  };

  const handleForceSync = async () => {
    if (!cloudUser) return;
    setSyncStatus('syncing');
    try {
      await saveUserCloudState(cloudUser.uid, latestLocalStateRef.current);
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
      setSyncError(null);
      showToast('Datos sincronizados con Firebase.');
    } catch (err: any) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Error al sincronizar.');
      showToast('No se pudo sincronizar con Firebase.');
    }
  };

  const handleToggleSaveTrend = (trend: AITrendItem) => {
    const exists = savedTrends.some((t) => t.id === trend.id);
    if (exists) {
      setSavedTrends((prev) => prev.filter((t) => t.id !== trend.id));
      showToast('Tarjeta quitada de Guardadas.');
    } else {
      setSavedTrends((prev) => [trend, ...prev]);
      showToast('Tarjeta movida a Guardadas.');
    }
  };

  const handleDismissTrend = (trend: AITrendItem) => {
    setDismissedTrendIds((prev) => (prev.includes(trend.id) ? prev : [...prev, trend.id]));
    showToast('Tarjeta descartada de novedades.');
  };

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

  const activeIdeasCount = voiceIdeas.filter((i) => i.status !== 'archived').length;

  const navItems: Array<{ id: ActiveView; label: string; icon: React.ComponentType<any>; badge?: string }> = [
    { id: 'home', label: 'Inicio', icon: CalendarDays },
    {
      id: 'ideas',
      label: 'Ideas y Voz',
      icon: Lightbulb,
      badge: activeIdeasCount > 0 ? String(activeIdeasCount) : undefined,
    },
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
          <button
            type="button"
            onClick={() => handleSelectNav('settings')}
            className="w-full text-left text-[11px] text-[#9dacbd] hover:text-white flex items-center gap-2 cursor-pointer bg-transparent border-0 p-0"
          >
            <span
              className={`w-2 h-2 rounded-full inline-block shrink-0 ${
                syncStatus === 'synced'
                  ? 'bg-[#45d3a7]'
                  : syncStatus === 'syncing' || syncStatus === 'connecting'
                  ? 'bg-[#38bdf8]'
                  : syncStatus === 'error'
                  ? 'bg-[#f87171]'
                  : 'bg-[#64748b]'
              }`}
            />
            <span className="truncate">
              {cloudUser
                ? syncStatus === 'synced'
                  ? `Sincronizado · ${cloudUser.email || 'Google'}`
                  : syncStatus === 'error'
                  ? 'Error de sync · revisar Ajustes'
                  : 'Sincronizando con Firebase...'
                : 'Solo local · Conectar en Ajustes'}
            </span>
          </button>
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

        {activeView === 'ideas' && (
          <IdeasVoiceView
            ideas={voiceIdeas}
            voiceInboxKey={voiceInboxKey}
            autoStartMic={autoStartMic}
            onConsumeAutoStartMic={() => setAutoStartMic(false)}
            onCreateIdea={handleCreateIdea}
            onOrganizeIdea={(id) => handleOrganizeIdea(id)}
            onRefineIdea={handleRefineIdea}
            onUpdateIdeaStatus={handleUpdateIdeaStatus}
            onDeleteIdea={handleDeleteIdea}
            onSendToCalendar={handleSendIdeaToCalendar}
            onSendToSetupProjects={handleSendIdeaToSetupProjects}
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
            savedTrends={savedTrends}
            dismissedIds={dismissedTrendIds}
            userSetup={userSetup}
            onOpenSettings={() => setActiveView('settings')}
            onToggleSaveTrend={handleToggleSaveTrend}
            onDismissTrend={handleDismissTrend}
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
            userSetup={userSetup}
            onUpdateUserSetup={setUserSetup}
            projects={projects}
            cloudUserEmail={cloudUser?.email || null}
            cloudUserName={cloudUser?.displayName || null}
            syncStatus={syncStatus}
            syncError={syncError}
            lastSyncedAt={lastSyncedAt}
            onSignInGoogle={handleSignInGoogle}
            onSignInGoogleRedirect={handleSignInGoogleRedirect}
            onSignOutGoogle={handleSignOutGoogle}
            onForceSync={handleForceSync}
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
