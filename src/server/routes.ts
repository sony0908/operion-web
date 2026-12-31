/**
 * OPERION REST API v1 Router (v2 Unificado)
 * Compatible con Express local (server.ts) y Vercel Serverless (api/index.ts).
 */

import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { db, CURRENT_USER_ID } from './db.js';
import { getFirebaseUsageSnapshot } from './usageTracker.js';
import {
  testSupabaseConnection,
  testGitHubConnection,
  fetchUserRepositories,
} from './integrations.js';
import {
  readRepositoryDeep,
  respondToProjectNote,
  analyzeAILearningProfile,
  generateCustomSkillForArea,
  generateStudyBibliography,
  generateProjectQuiz,
  evaluateProjectQuiz,
  searchAITrends,
  generateTrendStudyBundle,
  generateTrendQuiz,
  summarizeTrendInSpanish,
  organizeIdeaWithAI,
  refineIdeaConversation,
} from './aiAnalysis.js';

export const apiRouter = Router();

// --- MIGRACIONES & SISTEMA ---

apiRouter.get('/migrations', (_req: Request, res: Response) => {
  try {
    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    let files: string[] = [];
    if (fs.existsSync(migrationsDir)) {
      files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    }

    const migrations = files.map((file) => {
      const filePath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(filePath, 'utf-8');
      const isApplied = db.migrationsApplied.includes(file);
      return {
        filename: file,
        applied: isApplied,
        sql,
        sizeBytes: Buffer.byteLength(sql, 'utf8'),
      };
    });

    res.json({
      success: true,
      data: {
        total: migrations.length,
        appliedCount: migrations.filter((m) => m.applied).length,
        migrations,
        databaseTarget: 'Supabase PostgreSQL 15 (RLS Enabled)',
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// --- PROYECTOS (CRUD) ---

apiRouter.get('/projects', (_req: Request, res: Response) => {
  const projects = db.getProjects(CURRENT_USER_ID);
  res.json({ success: true, data: projects });
});

apiRouter.post('/projects', (req: Request, res: Response) => {
  const { name, description, purpose, status, repo_ref } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, error: 'name es obligatorio' });
  }

  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '-');

  const project: any = db.createProject(
    {
      name,
      slug,
      description: description || '',
      purpose: purpose || `Proyecto técnico ${name}`,
      privacy_tier: 'personal',
      status: status || 'active',
    },
    CURRENT_USER_ID
  );

  if (repo_ref) {
    project.repo_ref = repo_ref;
  }

  res.status(201).json({ success: true, data: project });
});

apiRouter.get('/projects/:projectId', (req: Request, res: Response) => {
  const project = db.getProjectById(req.params.projectId, CURRENT_USER_ID);
  if (!project) {
    return res.status(404).json({ success: false, error: 'Proyecto no encontrado' });
  }
  res.json({ success: true, data: project });
});

apiRouter.patch('/projects/:projectId', (req: Request, res: Response) => {
  const updated = db.updateProject(req.params.projectId, req.body, CURRENT_USER_ID);
  if (!updated) {
    return res.status(404).json({ success: false, error: 'Proyecto no encontrado' });
  }
  res.json({ success: true, data: updated });
});

apiRouter.delete('/projects/:projectId', (req: Request, res: Response) => {
  const deleted = db.deleteProject(req.params.projectId, CURRENT_USER_ID);
  if (!deleted) {
    return res.status(404).json({ success: false, error: 'Proyecto no encontrado' });
  }
  res.json({ success: true, message: 'Proyecto eliminado con éxito' });
});

// --- TAREAS POR PROYECTO ---

apiRouter.get('/projects/:projectId/tasks', (req: Request, res: Response) => {
  const tasks = db.getTasks(req.params.projectId, CURRENT_USER_ID);
  res.json({ success: true, data: tasks });
});

apiRouter.post('/projects/:projectId/tasks', (req: Request, res: Response) => {
  const { title, description, priority, due_at } = req.body;
  if (!title) {
    return res.status(400).json({ success: false, error: 'title es requerido' });
  }

  const task = db.createTask(
    {
      project_id: req.params.projectId,
      title,
      description: description || '',
      status: 'todo',
      priority: priority || 'medium',
      due_at: due_at || null,
    },
    CURRENT_USER_ID
  );

  res.status(201).json({ success: true, data: task });
});

apiRouter.patch('/tasks/:taskId', (req: Request, res: Response) => {
  const updated = db.updateTask(req.params.taskId, req.body, CURRENT_USER_ID);
  if (!updated) {
    return res.status(404).json({ success: false, error: 'Tarea no encontrada' });
  }
  res.json({ success: true, data: updated });
});

// --- NOTAS + ASESOR IA + LECTURA PROFUNDA DE REPOSITORIO ---

apiRouter.get('/projects/:projectId/notes', (req: Request, res: Response) => {
  const notes = db.getProjectNotes(req.params.projectId);
  res.json({ success: true, data: notes });
});

apiRouter.post('/projects/:projectId/notes', async (req: Request, res: Response) => {
  const { content, note_type, read_repo, repo_ref, compact_context, learned_rules, project_name, project_purpose } = req.body;
  if (!content) {
    return res.status(400).json({ success: false, error: 'El contenido de la nota es requerido' });
  }

  const existingProject = db.getProjectById(req.params.projectId, CURRENT_USER_ID);
  const project: any = existingProject || {
    id: req.params.projectId,
    owner_id: CURRENT_USER_ID,
    name: project_name || req.params.projectId,
    slug: (project_name || req.params.projectId).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
    description: '',
    purpose: project_purpose || 'Proyecto técnico',
    status: 'active',
    repo_ref,
    compact_context,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const note = db.createProjectNote(project.id, content, note_type || 'idea');

  try {
    const { reply, readRepoUsed } = await respondToProjectNote(project, content, note_type || 'idea', {
      readRepo: Boolean(read_repo),
      repoRef: repo_ref,
      compactContext: compact_context,
      learnedRules: learned_rules,
    });
    note.ai_response = reply;
    note.read_repo_used = readRepoUsed;
    note.ai_status = 'answered';
  } catch (err: any) {
    note.ai_response = `Nota registrada. No se pudo completar el diagnóstico IA: ${err.message}`;
    note.ai_status = 'answered';
  }

  res.status(201).json({ success: true, data: note });
});

apiRouter.post('/projects/:projectId/read-repo', async (req: Request, res: Response) => {
  const { repo_ref, project_name, project_purpose } = req.body;
  const existingProject = db.getProjectById(req.params.projectId, CURRENT_USER_ID);
  const project: any = existingProject || {
    id: req.params.projectId,
    owner_id: CURRENT_USER_ID,
    name: project_name || req.params.projectId,
    slug: (project_name || req.params.projectId).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
    description: '',
    purpose: project_purpose || 'Repositorio de GitHub',
    status: 'active',
    repo_ref,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  try {
    const result = await readRepositoryDeep(project, repo_ref);
    if (existingProject) {
      (existingProject as any).compact_context = result.compactContext;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- IA APRENDIZAJE (PERFIL DE TRABAJO + GENERACIÓN DE SKILLS) ---

apiRouter.post('/ai-learning/analyze', async (req: Request, res: Response) => {
  try {
    const { repos, notesCount, tasksCount, existingProfile } = req.body || {};
    const profile = await analyzeAILearningProfile({
      repos,
      notesCount,
      tasksCount,
      existingProfile,
    });
    res.json({ success: true, data: profile });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai-learning/generate-skill', async (req: Request, res: Response) => {
  try {
    const { area, profile } = req.body || {};
    if (!area || !profile) {
      return res.status(400).json({ success: false, error: 'Se requieren area y profile' });
    }
    const skillDraft = await generateCustomSkillForArea(area, profile);
    res.json({ success: true, data: skillDraft });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- APRENDIZAJE DEL USUARIO (BIBLIOGRAFÍA NOTEBOOKLM + PRUEBAS) ---

apiRouter.post('/study/:projectId/bibliography', async (req: Request, res: Response) => {
  try {
    const { repo_ref, project_name, project_purpose } = req.body || {};
    const existingProject = db.getProjectById(req.params.projectId, CURRENT_USER_ID);
    const project: any = existingProject || {
      id: req.params.projectId,
      owner_id: CURRENT_USER_ID,
      name: project_name || req.params.projectId,
      slug: (project_name || req.params.projectId).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      description: '',
      purpose: project_purpose || 'Estudio de repositorio',
      status: 'active',
      repo_ref,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const bundle = await generateStudyBibliography(project, repo_ref);
    res.json({ success: true, data: bundle });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/study/:projectId/quiz', async (req: Request, res: Response) => {
  try {
    const { project_name, project_purpose, study_bundle } = req.body || {};
    const existingProject = db.getProjectById(req.params.projectId, CURRENT_USER_ID);
    const project: any = existingProject || {
      id: req.params.projectId,
      owner_id: CURRENT_USER_ID,
      name: project_name || req.params.projectId,
      slug: (project_name || req.params.projectId).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      description: '',
      purpose: project_purpose || 'Proyecto técnico',
      status: 'active',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const quiz = await generateProjectQuiz(project, study_bundle);
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/study/:projectId/quiz/evaluate', (req: Request, res: Response) => {
  try {
    const { questions, answers } = req.body || {};
    if (!Array.isArray(questions) || !answers) {
      return res.status(400).json({ success: false, error: 'questions y answers son requeridos' });
    }
    const evaluation = evaluateProjectQuiz(questions, answers);
    res.json({ success: true, data: evaluation });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- INTEGRACIONES & CREDENCIALES (SIN GOOGLE CLOUD ENTERPRISE) ---

apiRouter.get('/integrations/credentials-status', (_req: Request, res: Response) => {
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  const supabaseUrlConfigured = Boolean(
    process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('tu-proyecto')
  );
  const supabaseKeyConfigured = Boolean(
    (process.env.SUPABASE_ANON_KEY && !process.env.SUPABASE_ANON_KEY.includes('tu-anon')) ||
      (process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY.includes('tu-service'))
  );
  const githubTokenConfigured = Boolean(
    process.env.GITHUB_TOKEN && !process.env.GITHUB_TOKEN.includes('tu_token')
  );

  res.json({
    success: true,
    data: {
      gemini: {
        configured: geminiConfigured,
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        status: geminiConfigured ? 'CONNECTED' : 'FALLBACK_MODE',
      },
      supabase: {
        configured: supabaseUrlConfigured && supabaseKeyConfigured,
        url: supabaseUrlConfigured ? process.env.SUPABASE_URL : null,
        status: supabaseUrlConfigured && supabaseKeyConfigured ? 'CONNECTED' : 'LOCAL_STORAGE_MODE',
      },
      github: {
        configured: true,
        username: process.env.GITHUB_USERNAME || 'sony0908',
        mode: githubTokenConfigured ? 'AUTHENTICATED_READ_ONLY' : 'PUBLIC_READ_ONLY',
        status: githubTokenConfigured ? 'CONNECTED' : 'PUBLIC_ACTIVE',
      },
      notebooklm: {
        configured: true,
        mode: 'PERSONAL_STUDY_PACKAGE',
        status: 'READY',
      },
    },
  });
});

apiRouter.post('/integrations/test-supabase', async (_req: Request, res: Response) => {
  const result = await testSupabaseConnection();
  res.json({ success: true, data: result });
});

apiRouter.post('/integrations/test-github', async (_req: Request, res: Response) => {
  const result = await testGitHubConnection();
  res.json({ success: true, data: result });
});

apiRouter.get('/integrations/github/repos', async (_req: Request, res: Response) => {
  const repos = await fetchUserRepositories();
  res.json({ success: true, data: repos });
});

// --- IA NOVEDADES (TENDENCIAS IA + BIBLIOGRAFÍA NOTEBOOKLM + PRUEBAS) ---

apiRouter.post('/ai-trends/search', async (req: Request, res: Response) => {
  try {
    const { category, query, page, userSetup, setupFocus } = req.body || {};
    const result = await searchAITrends({ category, query, page, userSetup, setupFocus });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai-trends/study', async (req: Request, res: Response) => {
  try {
    const { trend } = req.body || {};
    if (!trend) {
      return res.status(400).json({ success: false, error: 'trend es requerido' });
    }
    const bundle = await generateTrendStudyBundle(trend);
    res.json({ success: true, data: bundle });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai-trends/quiz', async (req: Request, res: Response) => {
  try {
    const { trend, study_bundle } = req.body || {};
    if (!trend) {
      return res.status(400).json({ success: false, error: 'trend es requerido' });
    }
    const quiz = await generateTrendQuiz(trend, study_bundle);
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ai-trends/summarize', async (req: Request, res: Response) => {
  try {
    const { trend } = req.body || {};
    if (!trend) {
      return res.status(400).json({ success: false, error: 'trend es requerido' });
    }
    const summary = await summarizeTrendInSpanish(trend);
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- IDEAS Y VOZ (TRANSCRIPCIÓN, CHATS GEMINI, RESUMEN + PLAN DE ACCIÓN) ---

apiRouter.post('/ideas/organize', async (req: Request, res: Response) => {
  try {
    const { rawText, chat, todayIso } = req.body || {};
    if (!rawText || !String(rawText).trim()) {
      return res.status(400).json({ success: false, error: 'rawText es requerido' });
    }
    const structured = await organizeIdeaWithAI({ rawText, chat, todayIso });
    res.json({ success: true, data: structured });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/ideas/refine', async (req: Request, res: Response) => {
  try {
    const { rawText, structured, chat, message } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, error: 'message es requerido' });
    }
    const result = await refineIdeaConversation({ rawText: rawText || '', structured, chat, message });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- ACTIVIDAD / AUDITORÍA ---

apiRouter.get('/activity', (_req: Request, res: Response) => {
  res.json({ success: true, data: db.activity_logs });
});

// --- CONSUMO CAPA GRATUITA FIREBASE BLAZE ---

apiRouter.get('/usage/firebase', (_req: Request, res: Response) => {
  res.json({ success: true, data: getFirebaseUsageSnapshot() });
});
