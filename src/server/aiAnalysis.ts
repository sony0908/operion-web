/**
 * OPERION AI Engine v2
 * - Contexto ultracompacto en JSON (ahorro de tokens)
 * - Lectura explícita de repositorio en GitHub bajo demanda
 * - Motor de IA Aprendizaje (perfil de trabajo + generación de skills personalizadas)
 * - Motor de Aprendizaje del Usuario (bibliografía para NotebookLM + pruebas interactivas)
 */

import { GoogleGenAI } from '@google/genai';
import { db, CURRENT_USER_ID } from './db.js';
import { fetchGitHubRepoSnapshot, fetchUserRepositories, RepoSnapshot } from './integrations.js';
import type {
  AILearningProfile,
  AITrendCategory,
  AITrendItem,
  GeneratedSkillDraft,
  GitHubRepoSummary,
  IdeaMessage,
  IdeaStructuredSummary,
  ImprovementComment,
  LearningArea,
  Project,
  ProjectCompactContext,
  QuizEvaluation,
  QuizQuestion,
  QuizSession,
  RepoReadResult,
  StudyBundle,
  UserSetupProfile,
} from '../types.js';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({ apiKey });
}

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || 'gemini-2.5-flash';
}

function buildCompactRepoText(snapshot: RepoSnapshot): string {
  const filesSummary = snapshot.filesContent
    .map((f) => `[${f.path}]\n${f.content.slice(0, 1800)}`)
    .join('\n\n');
  return JSON.stringify({
    repo: snapshot.repoRef,
    branch: snapshot.branch,
    totalFiles: snapshot.totalFilesInTree,
    treeSample: snapshot.treePaths.slice(0, 35),
  }) + '\n\n' + filesSummary;
}

function inferStackFromSnapshot(snapshot: RepoSnapshot | null, fallbackName: string): string[] {
  if (!snapshot) return ['TypeScript', 'Web'];
  const pkg = snapshot.filesContent.find((f) => f.path.toLowerCase().endsWith('package.json'));
  const stack = new Set<string>();
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg.content);
      const deps = { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) };
      if (deps.react) stack.add('React');
      if (deps.vite) stack.add('Vite');
      if (deps.tailwindcss || deps['@tailwindcss/vite']) stack.add('Tailwind CSS');
      if (deps.express) stack.add('Express');
      if (deps['@supabase/supabase-js']) stack.add('Supabase');
      if (deps['@google/genai']) stack.add('Gemini API');
      if (deps.three) stack.add('Three.js');
      if (deps.typescript) stack.add('TypeScript');
    } catch {
      // ignore parse errors
    }
  }
  const pathsJoined = snapshot.treePaths.join(' ');
  if (/\.tsx?(\s|$)/.test(pathsJoined)) stack.add('TypeScript');
  if (/\.py(\s|$)/.test(pathsJoined)) stack.add('Python');
  if (/\.sql(\s|$)/.test(pathsJoined)) stack.add('PostgreSQL / SQL');
  if (/\.html(\s|$)/.test(pathsJoined)) stack.add('HTML/CSS');
  if (stack.size === 0) stack.add(fallbackName);
  return Array.from(stack).slice(0, 8);
}

/**
 * Ordena explícitamente a la IA leer el repositorio completo (árbol + archivos clave)
 * y genera contexto JSON compacto + diagnóstico profundo.
 */
export async function readRepositoryDeep(
  project: Project,
  repoRefOverride?: string
): Promise<RepoReadResult> {
  const repoRef =
    repoRefOverride ||
    project.repo_ref ||
    db.project_integrations.find((pi) => pi.project_id === project.id)?.external_reference ||
    `sony0908/${project.slug}`;

  const snapshot = await fetchGitHubRepoSnapshot(repoRef);
  const inferredStack = inferStackFromSnapshot(snapshot, project.name);
  const ai = getGeminiClient();

function buildStructuralImprovements(
  project: Project,
  snapshot: RepoSnapshot | null,
  inferredStack: string[]
): ImprovementComment[] {
  const paths = snapshot?.treePaths || [];
  const lowerPaths = paths.map((p) => p.toLowerCase());
  const list: ImprovementComment[] = [];

  const hasReadme = lowerPaths.some((p) => p === 'readme.md' || p.endsWith('/readme.md'));
  const hasTests = lowerPaths.some((p) => /\.(test|spec)\.(ts|tsx|js|jsx|py)$/.test(p) || p.includes('__tests__'));
  const hasVercel = lowerPaths.some((p) => p === 'vercel.json' || p === 'firebase.json');
  const hasEnvExample = lowerPaths.some((p) => p.endsWith('.env.example'));
  const is3D = inferredStack.includes('Three.js') || /3d|world|zombie|pabell/i.test(project.name);

  if (!hasReadme) {
    list.push({
      id: `${project.id}-imp-readme`,
      category: 'Documentación',
      title: 'Agregar guía rápida de instalación y arquitectura',
      comment: `El repositorio ${project.name} no tiene un README.md en la raíz. Añadir pasos de ejecución y estructura facilita retomar el proyecto más rápido.`,
      impact: 'medium',
      source: 'repo_scan',
    });
  }

  if (!hasTests) {
    list.push({
      id: `${project.id}-imp-tests`,
      category: 'Calidad',
      title: 'Agregar pruebas básicas en los flujos críticos',
      comment: `No se detectaron archivos de pruebas (*.test.* / *.spec.*) en ${project.name}. Cubrir la lógica principal evita romper funciones al iterar.`,
      impact: 'high',
      source: 'repo_scan',
    });
  }

  if (is3D) {
    list.push({
      id: `${project.id}-imp-3d`,
      category: 'Rendimiento',
      title: 'Optimizar FPS, carga de assets y controles táctiles',
      comment: `Para ${project.name}, conviene revisar compresión de texturas/modelos, límite de pixelRatio en móviles y respuesta fluida de cámara/controles.`,
      impact: 'high',
      source: 'repo_scan',
    });
  } else if (inferredStack.includes('React') || inferredStack.includes('HTML/CSS')) {
    list.push({
      id: `${project.id}-imp-mobile`,
      category: 'UI / Móvil',
      title: 'Pulir vista móvil y estados de carga',
      comment: `Revisar que los componentes principales de ${project.name} se adapten a pantallas pequeñas sin desborde horizontal y muestren loaders claros al esperar datos.`,
      impact: 'high',
      source: 'repo_scan',
    });
  }

  if (!hasVercel && (inferredStack.includes('Vite') || inferredStack.includes('Express'))) {
    list.push({
      id: `${project.id}-imp-deploy`,
      category: 'Despliegue',
      title: 'Estandarizar configuración de producción',
      comment: `Definir configuración explícita de rutas SPA/API (por ejemplo vercel.json o firebase.json) evita errores 404 al desplegar ${project.name}.`,
      impact: 'medium',
      source: 'repo_scan',
    });
  }

  if (!hasEnvExample && (inferredStack.includes('Supabase') || inferredStack.includes('Gemini API') || inferredStack.includes('Express'))) {
    list.push({
      id: `${project.id}-imp-env`,
      category: 'Configuración',
      title: 'Documentar variables de entorno en .env.example',
      comment: `Listar las claves requeridas en .env.example acelera configurar ${project.name} en nuevos entornos o despliegues.`,
      impact: 'medium',
      source: 'repo_scan',
    });
  }

  if (list.length < 3) {
    list.push({
      id: `${project.id}-imp-modular`,
      category: 'Arquitectura',
      title: 'Modularizar lógica de negocio y estado',
      comment: `Separar utilidades y llamadas externas en módulos pequeños dentro de ${project.name} mejora el mantenimiento y reduce el consumo de tokens al pedir cambios a la IA.`,
      impact: 'medium',
      source: 'repo_scan',
    });
  }

  return list.slice(0, 4);
}

  if (ai) {
    try {
      const payload = snapshot
        ? buildCompactRepoText(snapshot)
        : JSON.stringify({ project: project.name, purpose: project.purpose, description: project.description });

      const prompt = `Eres el motor técnico de OPERION. Lee este repositorio real y devuelve ÚNICAMENTE JSON válido (sin Markdown extra) con:
{
  "summary": "resumen técnico breve (máx 2 frases)",
  "compactContext": {
    "stack": ["..."],
    "architecture": "frase corta de arquitectura",
    "keyFiles": ["ruta1", "ruta2"],
    "openDecisions": ["decisión pendiente 1"]
  },
  "observed": [{"item": "...", "details": "...", "evidencePath": "..."}],
  "risks": [{"item": "...", "severity": "critical|high|medium", "description": "...", "recommendation": "..."}],
  "improvements": [{"category": "UI / Móvil|Arquitectura|Rendimiento|Despliegue|Calidad", "title": "...", "comment": "comentario concreto de mejora accionable", "impact": "high|medium|low"}],
  "suggestedTasks": [{"title": "...", "priority": "critical|high|medium|low", "reason": "..."}]
}
Incluye SIEMPRE al menos 3 comentarios concretos en "improvements".

PROYECTO: ${project.name} (${project.purpose})
DATOS DEL REPOSITORIO:
${payload}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        const compactContext: ProjectCompactContext = {
          stack: parsed.compactContext?.stack || inferredStack,
          architecture: parsed.compactContext?.architecture || 'Arquitectura analizada desde repositorio',
          keyFiles: parsed.compactContext?.keyFiles || (snapshot?.filesContent.map((f) => f.path) ?? []),
          openDecisions: parsed.compactContext?.openDecisions || [],
          lastRepoReadAt: new Date().toISOString(),
        };

        const aiImprovements: ImprovementComment[] = Array.isArray(parsed.improvements) && parsed.improvements.length > 0
          ? parsed.improvements.map((imp: any, i: number) => ({
              id: `${project.id}-ai-imp-${i}`,
              category: imp.category || 'Mejora',
              title: imp.title || 'Oportunidad de mejora',
              comment: imp.comment || imp.rationale || '',
              impact: imp.impact === 'high' || imp.impact === 'low' ? imp.impact : 'medium',
              source: 'ai' as const,
            }))
          : buildStructuralImprovements(project, snapshot, inferredStack);

        db.logActivity(CURRENT_USER_ID, project.id, 'REPO_DEEP_READ_COMPLETED', {
          repoRef,
          filesInspected: snapshot?.filesContent.length || 0,
        });

        return {
          repoRef,
          branch: snapshot?.branch || 'main',
          filesInspected: snapshot?.filesContent.map((f) => f.path) || [],
          totalFilesInTree: snapshot?.totalFilesInTree || 0,
          compactContext,
          summary: parsed.summary || `Repositorio ${repoRef} leído y resumido en contexto compacto.`,
          observed: parsed.observed || [],
          risks: parsed.risks || [],
          improvements: aiImprovements,
          suggestedTasks: parsed.suggestedTasks || [],
          readAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn('Gemini fallback en readRepositoryDeep:', err);
    }
  }

  // Fallback real basado en los archivos leídos del repositorio
  const filesInspected = snapshot?.filesContent.map((f) => f.path) || [];
  const compactContext: ProjectCompactContext = {
    stack: inferredStack,
    architecture: snapshot
      ? `Repositorio ${repoRef} (${snapshot.totalFilesInTree} archivos en rama ${snapshot.branch}) con stack ${inferredStack.join(', ')}.`
      : `Proyecto ${project.name}: ${project.purpose}`,
    keyFiles: filesInspected.length > 0 ? filesInspected : ['README.md'],
    openDecisions: [
      'Definir pruebas automatizadas para flujos críticos',
      'Verificar variables de entorno en producción',
    ],
    lastRepoReadAt: new Date().toISOString(),
  };

  const observed = filesInspected.map((p) => ({
    item: p,
    details: `Archivo inspeccionado directamente desde ${repoRef}`,
    evidencePath: p,
  }));

  if (observed.length === 0) {
    observed.push({
      item: project.name,
      details: 'No se pudo descargar el árbol remoto; se usó el perfil base del proyecto.',
      evidencePath: repoRef,
    });
  }

  const improvements = buildStructuralImprovements(project, snapshot, inferredStack);

  db.logActivity(CURRENT_USER_ID, project.id, 'REPO_DEEP_READ_COMPLETED', {
    repoRef,
    filesInspected: filesInspected.length,
    mode: 'structural_fallback',
  });

  return {
    repoRef,
    branch: snapshot?.branch || 'main',
    filesInspected,
    totalFilesInTree: snapshot?.totalFilesInTree || 0,
    compactContext,
    summary: snapshot
      ? `Se inspeccionaron ${filesInspected.length} archivos clave de ${snapshot.totalFilesInTree} en ${repoRef} (${inferredStack.join(', ')}).`
      : `Contexto base actualizado para ${project.name}. Configura GEMINI_API_KEY para diagnóstico profundo con IA.`,
    observed,
    risks: [
      {
        item: 'Validación de entorno en despliegue',
        severity: 'medium',
        description: 'Verificar que las variables de entorno y rutas API estén sincronizadas con producción.',
        recommendation: 'Ejecutar verificación de endpoints /api/health tras cada despliegue.',
      },
    ],
    improvements,
    suggestedTasks: [
      {
        title: `Revisar módulos principales de ${project.name}`,
        priority: 'high',
        reason: 'Consolidar arquitectura detectada tras la lectura del repositorio.',
      },
      {
        title: 'Documentar decisiones técnicas clave en contexto JSON',
        priority: 'medium',
        reason: 'Ahorrar tokens en futuras consultas del asesor IA.',
      },
    ],
    readAt: new Date().toISOString(),
  };
}

/**
 * Responde a una Idea, Fallo o Nota del usuario.
 * Usa contexto JSON ultracompacto por defecto (ahorra tokens), o lee el repo si readRepo === true.
 */
export async function respondToProjectNote(
  project: Project,
  noteContent: string,
  noteType: 'idea' | 'note' | 'fix',
  options?: {
    readRepo?: boolean;
    repoRef?: string;
    compactContext?: ProjectCompactContext;
    learnedRules?: string[];
  }
): Promise<{ reply: string; readRepoUsed: boolean }> {
  let repoContextBlock = '';
  let readRepoUsed = false;

  if (options?.readRepo) {
    const repoRef = options.repoRef || project.repo_ref || `sony0908/${project.slug}`;
    const snapshot = await fetchGitHubRepoSnapshot(repoRef);
    if (snapshot) {
      readRepoUsed = true;
      repoContextBlock = buildCompactRepoText(snapshot);
    }
  }

  const ai = getGeminiClient();
  const compactJson = JSON.stringify({
    project: project.name,
    purpose: project.purpose,
    context: options?.compactContext || project.compact_context || null,
    userWorkStyle: (options?.learnedRules || []).slice(0, 8),
  });

  if (ai) {
    try {
      const prompt = `Eres el asesor técnico de OPERION. Responde de forma directa, práctica y breve (sin relleno) en español.
CONTEXTO COMPACTO (JSON): ${compactJson}
${repoContextBlock ? `\nLECTURA DIRECTA DEL REPOSITORIO:\n${repoContextBlock}\n` : ''}
TIPO DE REGISTRO: ${noteType.toUpperCase()}
MENSAJE DEL USUARIO: ${noteContent}

Entrega:
1) Diagnóstico o valoración directa (2-3 líneas).
2) 2 o 3 pasos concretos accionables.`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
      });

      if (res.text) {
        return { reply: res.text.trim(), readRepoUsed };
      }
    } catch (err) {
      console.warn('Gemini fallback en respondToProjectNote:', err);
    }
  }

  const prefix =
    noteType === 'fix'
      ? 'Fallo registrado'
      : noteType === 'idea'
      ? 'Idea registrada'
      : 'Nota técnica registrada';

  const modeNote = readRepoUsed
    ? 'Se leyó el repositorio en GitHub para cruzar esta observación con los archivos reales.'
    : 'Se usó el contexto compacto JSON (ahorro de tokens). Activa "Leer repositorio" si necesitas revisión línea por línea.';

  return {
    reply: `${prefix} para "${project.name}". ${modeNote}\n\nPróximos pasos sugeridos:\n1. Validar el impacto sobre los archivos clave del proyecto.\n2. Convertir esta observación en una tarea concreta si requiere cambios de código.\n3. Recalcular IA Aprendizaje si esto define un patrón recurrente en tu forma de trabajar.`,
    readRepoUsed,
  };
}

/**
 * Analiza repositorios reales de GitHub, proyectos y notas para construir el perfil de IA Aprendizaje.
 */
export async function analyzeAILearningProfile(input: {
  repos?: GitHubRepoSummary[];
  notesCount?: number;
  tasksCount?: number;
  existingProfile?: AILearningProfile | null;
}): Promise<AILearningProfile> {
  const repos = input.repos && input.repos.length > 0 ? input.repos : await fetchUserRepositories();
  const notes = db.project_notes || [];
  const totalNotes = Math.max(notes.length, input.notesCount || 0);
  const totalTasks = Math.max(db.tasks.length, input.tasksCount || 0);

  // Contar lenguajes reales de los repositorios
  const langCounts: Record<string, number> = {};
  for (const r of repos) {
    const lang = r.language || 'HTML/Web';
    langCounts[lang] = (langCounts[lang] || 0) + 1;
  }

  // Inferir herramientas desde nombres/descripciones de repos
  const repoText = repos.map((r) => `${r.name} ${r.description || ''}`).join(' ').toLowerCase();
  const toolCounts: Array<{ name: string; count: number; category: string }> = Object.entries(langCounts).map(
    ([name, count]) => ({ name, count, category: 'Lenguaje' })
  );

  if (repoText.includes('web') || langCounts['TypeScript'] || langCounts['JavaScript']) {
    toolCounts.push({ name: 'React / Vite', count: Math.max(2, (langCounts['TypeScript'] || 1) + 1), category: 'Frontend' });
  }
  if (repoText.includes('operion') || repoText.includes('hospital') || repoText.includes('turnos')) {
    toolCounts.push({ name: 'Apps de Gestión / Turnos', count: 3, category: 'Dominio' });
  }
  if (repoText.includes('procedural') || repoText.includes('summer') || repoText.includes('minecraft') || repoText.includes('zombie')) {
    toolCounts.push({ name: '3D / Juegos Web', count: 4, category: 'Creativo' });
  }

  toolCounts.sort((a, b) => b.count - a.count);
  const maxToolCount = Math.max(1, toolCounts[0]?.count || 1);
  const topTools = toolCounts.slice(0, 6).map((t) => ({
    ...t,
    pct: Math.min(100, Math.round((t.count / maxToolCount) * 100)),
  }));

  const prevConfirmedMap = new Map<string, boolean>();
  if (input.existingProfile) {
    for (const area of input.existingProfile.areas) {
      for (const p of area.patterns) {
        prevConfirmedMap.set(p.id, p.confirmed);
      }
    }
  }

  const mkPattern = (id: string, rule: string, defaultConfirmed = true) => ({
    id,
    rule,
    confirmed: prevConfirmedMap.has(id) ? Boolean(prevConfirmedMap.get(id)) : defaultConfirmed,
  });

  const repoFactor = Math.min(20, repos.length);
  const notesFactor = Math.min(15, totalNotes * 2);

  const rawAreas: Array<Omit<LearningArea, 'learnedPct' | 'remainingPct' | 'readyForSkill'>> = [
    {
      id: 'frontend-ui',
      name: 'Frontend & Estética Visual',
      description: 'Estilo de interfaces, navegación limpia, componentes y experiencia responsive.',
      evidenceCount: Math.max(4, Math.round(repoFactor * 0.5) + 3),
      patterns: [
        mkPattern('fe-1', 'Prefiere dashboards claros y limpios (estilo operion-app) con acentos teal/verde', true),
        mkPattern('fe-2', 'Usa menú hamburguesa plegable y pantallas iniciales minimalistas sin ruido visual', true),
        mkPattern('fe-3', 'Prioriza feedback visual claro con loaders y spinners en procesos con IA', true),
      ],
      gaps: [
        'Definir preferencia fija entre modo claro único o soporte de tema oscuro opcional',
        'Estándar de animaciones y transiciones para vistas móviles',
      ],
    },
    {
      id: 'architecture-ai',
      name: 'Arquitectura IA & Ahorro de Tokens',
      description: 'Cómo estructuras prompts, contexto de repositorios y skills reutilizables.',
      evidenceCount: Math.max(3, Math.round(notesFactor * 0.6) + 3),
      patterns: [
        mkPattern('ai-1', 'Evita Markdown largos para contexto interno; prefiere JSON compacto para ahorrar tokens', true),
        mkPattern('ai-2', 'Exige lectura directa del repositorio cuando se requiere precisión detallada', true),
        mkPattern('ai-3', 'Separa la sanitización de datos como skill por proyecto, no acoplada globalmente', true),
      ],
      gaps: [
        'Definir umbral de archivos máximos por lectura profunda de repositorio',
      ],
    },
    {
      id: 'backend-deploy',
      name: 'Backend, APIs & Despliegue',
      description: 'Endpoints REST, Serverless en Vercel, Supabase y conectores de GitHub.',
      evidenceCount: Math.max(2, Math.round(repoFactor * 0.35) + 2),
      patterns: [
        mkPattern('be-1', 'Despliega proyectos web en Vercel vinculados directamente a GitHub', true),
        mkPattern('be-2', 'Usa Node/TypeScript (Express + Vite) con fallbacks funcionales sin depender de servicios Enterprise', true),
      ],
      gaps: [
        'Convención estándar de manejo de errores HTTP y reintentos',
        'Estrategia preferida de persistencia (localStorage vs Supabase por tipo de proyecto)',
      ],
    },
    {
      id: 'organization-shifts',
      name: 'Organización Personal & Turnos 2×2',
      description: 'Ciclos de trabajo 2×2 (Día 1, Día 2, Libre 1, Libre 2), agenda y tareas.',
      evidenceCount: Math.max(3, totalTasks + 2),
      patterns: [
        mkPattern('org-1', 'Trabaja con ciclo de turnos 2×2 en zona horaria de Chile (08:00–20:00 por defecto)', true),
        mkPattern('org-2', 'Divide pendientes por áreas: Trabajo, Personal, Universidad y Salud', true),
      ],
      gaps: [
        'Soporte de excepciones puntuales cuando cambian un turno específico',
        'Reglas para priorizar tareas técnicas en días libres vs días de turno',
      ],
    },
    {
      id: 'learning-knowledge',
      name: 'Aprendizaje & Documentación',
      description: 'Uso de NotebookLM personal para estudiar repositorios y validar conocimiento.',
      evidenceCount: Math.max(2, Math.round(notesFactor * 0.4) + 2),
      patterns: [
        mkPattern('lrn-1', 'Usa NotebookLM (cuenta personal) alimentado con bibliografía estructurada por repositorio', true),
        mkPattern('lrn-2', 'Valida su comprensión mediante pruebas prácticas sobre el código real', false),
      ],
      gaps: [
        'Nivel de dificultad preferido para las evaluaciones (conceptual vs código)',
        'Formato favorito de bibliografía (guías breves vs documentación oficial extensa)',
      ],
    },
  ];

  const areas: LearningArea[] = rawAreas.map((area) => {
    const confirmedCount = area.patterns.filter((p) => p.confirmed).length;
    const baseScore = 34 + confirmedCount * 15 + Math.min(18, area.evidenceCount * 2) - area.gaps.length * 5;
    const learnedPct = Math.max(25, Math.min(96, baseScore));
    const existingArea = input.existingProfile?.areas.find((a) => a.id === area.id);
    return {
      ...area,
      learnedPct,
      remainingPct: 100 - learnedPct,
      readyForSkill: learnedPct >= 70,
      skillDraft: existingArea?.skillDraft,
    };
  });

  const overallAutonomyPct = Math.round(
    areas.reduce((acc, a) => acc + a.learnedPct, 0) / Math.max(1, areas.length)
  );

  db.logActivity(CURRENT_USER_ID, null, 'AI_LEARNING_PROFILE_UPDATED', {
    reposScanned: repos.length,
    overallAutonomyPct,
  });

  return {
    updatedAt: new Date().toISOString(),
    reposScanned: repos.length,
    notesAnalyzed: totalNotes,
    overallAutonomyPct,
    topTools,
    areas,
  };
}

/**
 * Genera una Skill personalizada y un Informe de Capacidades listo para texto o NotebookLM.
 */
export async function generateCustomSkillForArea(
  area: LearningArea,
  profile: AILearningProfile
): Promise<GeneratedSkillDraft> {
  const confirmedRules = area.patterns.filter((p) => p.confirmed).map((p) => p.rule);
  const slug = `operion-${area.id}`;
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Genera una Skill personalizada reutilizable para agentes IA basada en la forma de trabajar real del usuario.
Devuelve ÚNICAMENTE JSON válido con las claves:
{
  "name": "${slug}",
  "capabilitiesSummary": "resumen claro en 3-4 líneas de qué trabajos puede completar la IA sola en esta área",
  "skillContent": "contenido completo de SKILL.md con frontmatter YAML (name, description) e instrucciones precisas y compactas",
  "notebookLmReport": "informe estructurado listo para subir a NotebookLM explicando las capacidades aprendidas, reglas confirmadas y brechas restantes"
}

ÁREA: ${area.name} (${area.learnedPct}% autonomía)
REGLAS CONFIRMADAS: ${JSON.stringify(confirmedRules)}
BRECHAS PENDIENTES: ${JSON.stringify(area.gaps)}
HERRAMIENTAS MÁS USADAS: ${JSON.stringify(profile.topTools.map((t) => t.name))}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        return {
          name: parsed.name || slug,
          areaName: area.name,
          capabilitiesSummary: parsed.capabilitiesSummary,
          skillContent: parsed.skillContent,
          notebookLmReport: parsed.notebookLmReport,
          generatedAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn('Gemini fallback en generateCustomSkillForArea:', err);
    }
  }

  const rulesList = confirmedRules.length > 0 ? confirmedRules : area.patterns.map((p) => p.rule);
  const toolsList = profile.topTools.map((t) => t.name).join(', ') || 'TypeScript, React, Vite';

  const capabilitiesSummary = `Con ${area.learnedPct}% de aprendizaje en "${area.name}", la IA puede ejecutar de forma autónoma tareas alineadas a tus ${rulesList.length} reglas confirmadas usando tu stack habitual (${toolsList}). Falta un ${area.remainingPct}% enfocado en: ${area.gaps.join('; ') || 'refinamiento continuo'}.`;

  const skillContent = `---
name: ${slug}
description: Skill personalizada generada por Operion para ${area.name} basada en los patrones reales de trabajo del usuario (${area.learnedPct}% autonomía).
---

# ${area.name} — Skill Personalizada

## Reglas obligatorias aprendidas
${rulesList.map((r, i) => `${i + 1}. ${r}`).join('\n')}

## Stack y contexto habitual
- Herramientas frecuentes: ${toolsList}
- Repositorios analizados: ${profile.reposScanned}

## Límites actuales (confirmar con el usuario)
${area.gaps.map((g) => `- ${g}`).join('\n')}
`;

  const notebookLmReport = `INFORME DE CAPACIDADES IA — ${area.name.toUpperCase()}
Fecha: ${new Date().toISOString().slice(0, 10)}
Nivel de autonomía alcanzado: ${area.learnedPct}% (Restante: ${area.remainingPct}%)

1. RESUMEN DE LO QUE LA IA PUEDE HACER SOLA
${capabilitiesSummary}

2. PATRONES CONFIRMADOS DE TU FORMA DE TRABAJAR
${rulesList.map((r) => `- ${r}`).join('\n')}

3. BRECHAS POR APRENDER PARA EL 100%
${area.gaps.map((g) => `- ${g}`).join('\n')}

4. SKILL GENERADA (${slug})
${skillContent}`;

  return {
    name: slug,
    areaName: area.name,
    capabilitiesSummary,
    skillContent,
    notebookLmReport,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Genera el paquete completo de bibliografía y estudio para NotebookLM (cuenta personal, sin GCP Enterprise).
 */
export async function generateStudyBibliography(
  project: Project,
  repoRefOverride?: string
): Promise<StudyBundle> {
  const repoRef = repoRefOverride || project.repo_ref || `sony0908/${project.slug}`;
  const snapshot = await fetchGitHubRepoSnapshot(repoRef);
  const stack = inferStackFromSnapshot(snapshot, project.name);
  const ai = getGeminiClient();

  if (ai) {
    try {
      const payload = snapshot
        ? buildCompactRepoText(snapshot)
        : JSON.stringify({ project: project.name, purpose: project.purpose, description: project.description });

      const prompt = `Eres un tutor técnico experto. Analiza este proyecto/repositorio y genera la bibliografía y guía completa para que el usuario lo entienda al 100% usando NotebookLM.
Responde ÚNICAMENTE JSON válido con:
{
  "overview": "explicación clara de qué hace el proyecto y cómo se organiza",
  "learningPath": ["Paso 1...", "Paso 2...", "Paso 3...", "Paso 4..."],
  "keyConcepts": [{"term": "...", "explanation": "..."}],
  "bibliography": [
    {"title": "...", "type": "official_docs|repo_file|concept_guide|architecture", "url": "https://...", "reason": "por qué debes leer esto", "summary": "resumen útil de lo que cubre"}
  ]
}

PROYECTO: ${project.name} (${repoRef})
DATOS DEL REPO:
${payload}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        const bibliography = parsed.bibliography || [];
        const learningPath = parsed.learningPath || [];
        const keyConcepts = parsed.keyConcepts || [];
        const overview = parsed.overview || project.description || project.purpose;

        const notebookLmText = formatNotebookLmStudyText(
          project.name,
          repoRef,
          overview,
          learningPath,
          keyConcepts,
          bibliography
        );

        return {
          projectId: project.id,
          projectName: project.name,
          repoRef,
          generatedAt: new Date().toISOString(),
          overview,
          learningPath,
          keyConcepts,
          bibliography,
          notebookLmText,
        };
      }
    } catch (err) {
      console.warn('Gemini fallback en generateStudyBibliography:', err);
    }
  }

  // Fallback estructurado basado en los archivos reales del repo y su stack
  const docLinks: Record<string, { title: string; url: string; reason: string; summary: string }> = {
    React: {
      title: 'Documentación oficial de React (Componentes, Estado y Hooks)',
      url: 'https://es.react.dev/learn',
      reason: 'Base de la interfaz interactiva y manejo de estado en el proyecto.',
      summary: 'Explica el modelo mental de renderizado, props, useState y useEffect.',
    },
    Vite: {
      title: 'Guía de Vite (Build, Dev Server y Variables de Entorno)',
      url: 'https://vite.dev/guide/',
      reason: 'Empaquetador y servidor de desarrollo utilizado en el repositorio.',
      summary: 'Cómo se sirven los módulos ESM, configuración de vite.config.ts y compilación a producción.',
    },
    'Tailwind CSS': {
      title: 'Tailwind CSS v4 — Clases utilitarias y diseño responsive',
      url: 'https://tailwindcss.com/docs',
      reason: 'Sistema de estilos utilizado para maquetar vistas y componentes.',
      summary: 'Layout con Grid/Flexbox, espaciados, colores y breakpoints responsive.',
    },
    Express: {
      title: 'Express.js — Enrutamiento y Middlewares REST',
      url: 'https://expressjs.com/es/guide/routing.html',
      reason: 'Servidor backend que expone los endpoints /api/v1.',
      summary: 'Cómo se estructuran routers, middlewares JSON y manejo de peticiones HTTP.',
    },
    Supabase: {
      title: 'Supabase — PostgreSQL, RLS y Cliente JS',
      url: 'https://supabase.com/docs',
      reason: 'Capa de persistencia relacional y migraciones SQL.',
      summary: 'Políticas Row Level Security, consultas desde el SDK y migraciones versionadas.',
    },
    'Gemini API': {
      title: 'Google GenAI SDK (@google/genai) — Modelos y Salidas JSON',
      url: 'https://ai.google.dev/gemini-api/docs',
      reason: 'Motor de IA integrado para análisis, contexto y evaluación.',
      summary: 'Invocación de modelos Gemini, structured outputs JSON y buenas prácticas de contexto.',
    },
    TypeScript: {
      title: 'TypeScript Handbook — Tipos e Interfaces',
      url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
      reason: 'Tipado estático que define los contratos entre frontend y backend.',
      summary: 'Interfaces, tipos de unión y prevención de errores antes de ejecutar.',
    },
  };

  const bibliography: StudyBundle['bibliography'] = stack
    .filter((s) => docLinks[s])
    .map((s) => ({
      ...docLinks[s],
      type: 'official_docs' as const,
    }));

  if (snapshot) {
    snapshot.filesContent.slice(0, 4).forEach((f) => {
      bibliography.push({
        title: `Archivo clave del repo: ${f.path}`,
        type: 'repo_file',
        url: `https://github.com/${repoRef}/blob/${snapshot.branch}/${f.path}`,
        reason: 'Código fuente real que estructura el funcionamiento del proyecto.',
        summary: `Archivo de ${f.content.length} caracteres inspeccionado directamente en ${repoRef}.`,
      });
    });
  }

  const overview = `${project.name} (${repoRef}) está construido con ${stack.join(', ')}. ${project.purpose || project.description}`;
  const learningPath = [
    `1. Entender el propósito general y estructura de carpetas de ${project.name}.`,
    `2. Revisar las dependencias y el punto de entrada principal (${snapshot?.filesContent[0]?.path || 'index.html / App.tsx'}).`,
    `3. Seguir el flujo de datos entre interfaz, estado y API (${stack.join(' → ')}).`,
    `4. Completar la prueba interactiva para detectar qué conceptos reforzar.`,
  ];
  const keyConcepts = stack.slice(0, 5).map((tech) => ({
    term: tech,
    explanation: docLinks[tech]?.summary || `Tecnología principal detectada en ${project.name}.`,
  }));

  return {
    projectId: project.id,
    projectName: project.name,
    repoRef,
    generatedAt: new Date().toISOString(),
    overview,
    learningPath,
    keyConcepts,
    bibliography,
    notebookLmText: formatNotebookLmStudyText(
      project.name,
      repoRef,
      overview,
      learningPath,
      keyConcepts,
      bibliography
    ),
  };
}

function formatNotebookLmStudyText(
  projectName: string,
  repoRef: string,
  overview: string,
  learningPath: string[],
  keyConcepts: Array<{ term: string; explanation: string }>,
  bibliography: StudyBundle['bibliography'],
  extraSourceMaterial?: string
): string {
  const isGithubSlug = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoRef);
  const primaryRefLine = isGithubSlug
    ? `Repositorio: https://github.com/${repoRef}`
    : bibliography[0]?.url
    ? `Fuente principal: ${bibliography[0].url}`
    : `Categoría: ${repoRef}`;

  const uniqueUrls = Array.from(
    new Set(bibliography.map((b) => b.url).filter((u): u is string => Boolean(u && u.startsWith('http'))))
  );

  const sourceMaterialBlock = extraSourceMaterial?.trim()
    ? `
==================================================
2. CONTENIDO TÉCNICO EXTRAÍDO DE LA FUENTE
==================================================
${extraSourceMaterial.trim()}
`
    : '';

  const offset = extraSourceMaterial?.trim() ? 1 : 0;

  return `GUÍA DE ESTUDIO Y BIBLIOGRAFÍA PARA NOTEBOOKLM
Tema / Proyecto: ${projectName}
${primaryRefLine}
Fecha: ${new Date().toISOString().slice(0, 10)}

==================================================
1. VISIÓN GENERAL
==================================================
${overview}
${sourceMaterialBlock}
==================================================
${2 + offset}. RUTA DE APRENDIZAJE RECOMENDADA
==================================================
${learningPath.map((s) => `- ${s}`).join('\n')}

==================================================
${3 + offset}. CONCEPTOS Y TECNOLOGÍAS CLAVE
==================================================
${keyConcepts.map((c) => `* ${c.term}: ${c.explanation}`).join('\n')}

==================================================
${4 + offset}. BIBLIOGRAFÍA Y FUENTES RELACIONADAS (${bibliography.length})
==================================================
${bibliography
  .map(
    (b, i) =>
      `${i + 1}. ${b.title} [${b.type}]\n   Por qué leerla: ${b.reason}\n   Resumen: ${b.summary}${b.url ? `\n   Enlace: ${b.url}` : ''}`
  )
  .join('\n\n')}
${
  uniqueUrls.length > 0
    ? `
==================================================
${5 + offset}. ENLACES DIRECTOS PARA PEGAR EN NOTEBOOKLM ("AGREGAR FUENTE -> SITIO WEB")
==================================================
${uniqueUrls.join('\n')}
`
    : ''
}`;
}

/**
 * Genera una prueba de 5 preguntas para evaluar el dominio real del usuario sobre un proyecto.
 */
export async function generateProjectQuiz(
  project: Project,
  studyBundle?: StudyBundle | null
): Promise<QuizSession> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const context = studyBundle
        ? JSON.stringify({
            project: studyBundle.projectName,
            overview: studyBundle.overview,
            concepts: studyBundle.keyConcepts,
            sources: studyBundle.bibliography.map((b) => b.title),
          })
        : JSON.stringify({ project: project.name, purpose: project.purpose, description: project.description });

      const prompt = `Genera una prueba técnica de 5 preguntas de opción múltiple (4 opciones cada una) en español para evaluar si el usuario comprende a fondo este proyecto.
Devuelve ÚNICAMENTE JSON válido:
{
  "questions": [
    {
      "id": "q1",
      "question": "...",
      "options": ["Opción A", "Opción B", "Opción C", "Opción D"],
      "correctIndex": 0,
      "explanation": "explicación clara de por qué esa es la respuesta correcta",
      "relatedTopic": "tema de la bibliografía"
    }
  ]
}
CONTEXTO DEL PROYECTO: ${context}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          return {
            id: `quiz-${Date.now()}`,
            projectId: project.id,
            projectName: project.name,
            generatedAt: new Date().toISOString(),
            questions: parsed.questions,
          };
        }
      }
    } catch (err) {
      console.warn('Gemini fallback en generateProjectQuiz:', err);
    }
  }

  const concepts = studyBundle?.keyConcepts || [
    { term: 'Arquitectura del proyecto', explanation: 'Separación entre interfaz, lógica y persistencia.' },
    { term: 'Flujo de datos', explanation: 'Cómo viajan las peticiones desde el frontend hasta el backend o almacenamiento.' },
    { term: 'Dependencias y build', explanation: 'Configuración de paquetes y compilación para producción.' },
  ];

  const questions: QuizQuestion[] = [
    {
      id: 'q1',
      question: `¿Cuál es el objetivo principal del repositorio ${project.name}?`,
      options: [
        project.purpose || 'Centralizar y organizar el flujo principal del proyecto',
        'Servir únicamente como copia de respaldo de archivos binarios sin lógica',
        'Reemplazar el sistema operativo local del computador',
        'Ejecutar scripts de minería de datos sin interfaz',
      ],
      correctIndex: 0,
      explanation: `El propósito declarado del proyecto es: ${project.purpose || project.description}.`,
      relatedTopic: 'Visión general del proyecto',
    },
    {
      id: 'q2',
      question: `¿Por qué es importante inspeccionar los archivos de configuración (como package.json o config) al estudiar ${project.name}?`,
      options: [
        'Porque revelan dependencias exactas, scripts de ejecución y arquitectura base',
        'Porque contienen automáticamente todos los datos de los usuarios',
        'Porque reemplazan la necesidad de leer el código fuente',
        'Solo sirven para cambiar el ícono del navegador',
      ],
      correctIndex: 0,
      explanation: 'Los archivos de configuración muestran el stack real, versiones y comandos de build/desarrollo.',
      relatedTopic: concepts[0]?.term || 'Estructura y configuración',
    },
    {
      id: 'q3',
      question: '¿Cuál es la ventaja de separar la lógica de negocio/servicios de los componentes visuales?',
      options: [
        'Facilita mantener, probar y reutilizar el código sin romper la interfaz',
        'Hace que la aplicación no necesite CSS',
        'Elimina la necesidad de usar variables de entorno',
        'Impide desplegar el proyecto en plataformas como Vercel',
      ],
      correctIndex: 0,
      explanation: 'Desacoplar UI y lógica reduce errores colaterales y hace el repositorio mucho más fácil de entender.',
      relatedTopic: 'Arquitectura y modularidad',
    },
    {
      id: 'q4',
      question: 'Cuando una API REST devuelve 404 en producción (ej. Vercel) pero funciona en local, ¿cuál es la causa más común?',
      options: [
        'El servidor Express local no está expuesto como función serverless o faltan rewrites en vercel.json',
        'El navegador bloqueó el archivo HTML por ser muy corto',
        'El monitor del usuario tiene poca resolución',
        'GitHub eliminó los comentarios del código',
      ],
      correctIndex: 0,
      explanation: 'En despliegues estáticos/serverless, las rutas /api/* deben mapearse a un entrypoint serverless (ej. api/index.ts + vercel.json).',
      relatedTopic: 'Despliegue y APIs',
    },
    {
      id: 'q5',
      question: '¿Qué estrategia ahorra más tokens al trabajar con IA sobre un repositorio?',
      options: [
        'Mantener un contexto compacto en JSON y ordenar lectura profunda del repo solo cuando se necesita detalle',
        'Pegar todo el contenido de node_modules en cada pregunta',
        'Duplicar cada archivo en 5 formatos Markdown distintos',
        'No darle ningún contexto sobre el stack ni los archivos clave',
      ],
      correctIndex: 0,
      explanation: 'Combinar contexto compacto para el día a día + lectura bajo demanda del repo equilibra precisión y costo de tokens.',
      relatedTopic: 'Gestión de contexto e IA',
    },
  ];

  return {
    id: `quiz-${Date.now()}`,
    projectId: project.id,
    projectName: project.name,
    generatedAt: new Date().toISOString(),
    questions,
  };
}

export function evaluateProjectQuiz(
  questions: QuizQuestion[],
  answers: Record<string, number>
): QuizEvaluation {
  const results = questions.map((q) => {
    const selectedIndex = answers[q.id] ?? -1;
    const isCorrect = selectedIndex === q.correctIndex;
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
      relatedTopic: q.relatedTopic,
    };
  });

  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalQuestions = Math.max(1, questions.length);
  const scorePct = Math.round((correctCount / totalQuestions) * 100);
  const topicsToReview = Array.from(
    new Set(results.filter((r) => !r.isCorrect).map((r) => r.relatedTopic))
  );

  const feedback =
    scorePct >= 80
      ? `¡Excelente dominio (${scorePct}%)! Comprendes muy bien la estructura y decisiones clave del proyecto.`
      : scorePct >= 60
      ? `Buen avance (${scorePct}%). Ya manejas la base, pero conviene repasar los temas marcados en NotebookLM.`
      : `Dominio inicial (${scorePct}%). Sube la bibliografía generada a NotebookLM, repasa los temas clave y vuelve a intentar la prueba.`;

  return {
    scorePct,
    correctCount,
    totalQuestions,
    feedback,
    topicsToReview,
    results,
    evaluatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// IA NOVEDADES: BÚSQUEDA REAL DE TENDENCIAS IA (GITHUB STARS + EMERGENTES + HN)
// ============================================================================

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function formatCompactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatRelativeDays(dateIso: string): string {
  const diffDays = Math.max(
    0,
    Math.floor((Date.now() - new Date(dateIso).getTime()) / 86400000)
  );
  if (diffDays === 0) return 'hoy';
  if (diffDays === 1) return 'hace 1 día';
  return `hace ${diffDays} días`;
}

interface SetupSearchTarget {
  focusKey: string;
  label: string;
  ghQuery: string;
  hnQuery: string;
  kind: 'platform' | 'pc' | 'project';
}

function buildPersonalizedSetupTargets(userSetup?: UserSetupProfile): SetupSearchTarget[] {
  const targets: SetupSearchTarget[] = [];

  const platforms = userSetup?.platforms?.length
    ? userSetup.platforms
    : ['Gemini Pro', 'Antigravity', 'Google Drive', 'NotebookLM'];

  for (const rawPlatform of platforms) {
    const p = rawPlatform.trim();
    if (!p) continue;
    const focusKey = `platform:${p}`;
    const lower = p.toLowerCase();
    if (lower.includes('gemini')) {
      targets.push({ focusKey, label: p, ghQuery: 'gemini mcp', hnQuery: 'Gemini API', kind: 'platform' });
    } else if (lower.includes('antigravity')) {
      targets.push({ focusKey, label: p, ghQuery: 'agent skills mcp', hnQuery: 'MCP server agent', kind: 'platform' });
    } else if (lower.includes('drive')) {
      targets.push({ focusKey, label: p, ghQuery: 'google drive mcp', hnQuery: 'Google Drive AI', kind: 'platform' });
    } else if (lower.includes('notebooklm')) {
      targets.push({ focusKey, label: p, ghQuery: 'notebooklm', hnQuery: 'NotebookLM', kind: 'platform' });
    } else if (lower.includes('firebase')) {
      targets.push({ focusKey, label: p, ghQuery: 'firebase mcp', hnQuery: 'Firebase Firestore', kind: 'platform' });
    } else if (lower.includes('vercel')) {
      targets.push({ focusKey, label: p, ghQuery: 'vercel ai sdk', hnQuery: 'Vercel AI', kind: 'platform' });
    } else if (lower.includes('supabase')) {
      targets.push({ focusKey, label: p, ghQuery: 'supabase mcp', hnQuery: 'Supabase AI', kind: 'platform' });
    } else if (lower.includes('cursor')) {
      targets.push({ focusKey, label: p, ghQuery: 'cursor rules mcp', hnQuery: 'Cursor IDE', kind: 'platform' });
    } else if (lower.includes('vs code') || lower.includes('vscode')) {
      targets.push({ focusKey, label: p, ghQuery: 'vscode ai extension', hnQuery: 'VS Code AI', kind: 'platform' });
    } else if (lower.includes('claude')) {
      targets.push({ focusKey, label: p, ghQuery: 'claude code skills', hnQuery: 'Claude Code', kind: 'platform' });
    } else if (lower.includes('chatgpt') || lower.includes('openai')) {
      targets.push({ focusKey, label: p, ghQuery: 'openai agents sdk', hnQuery: 'OpenAI Codex', kind: 'platform' });
    } else if (lower.includes('github')) {
      targets.push({ focusKey, label: p, ghQuery: 'github mcp server', hnQuery: 'GitHub Copilot agent', kind: 'platform' });
    } else {
      targets.push({ focusKey, label: p, ghQuery: `${p} plugin`, hnQuery: p, kind: 'platform' });
    }
  }

  // Hardware del PC (GPU / CPU / RAM)
  const pc = userSetup?.pc;
  const gpu = (pc?.gpu || '').trim();
  const cpu = (pc?.cpu || '').trim();
  const ram = (pc?.ram || '').trim();
  const hwCombo = `${gpu} ${cpu} ${ram}`.toLowerCase();
  if (gpu || cpu || ram) {
    if (/(rtx|nvidia|gtx|cuda)/i.test(hwCombo)) {
      targets.push({
        focusKey: 'pc',
        label: `Tu PC (${gpu || cpu})`,
        ghQuery: 'ollama cuda local llm',
        hnQuery: 'local LLM NVIDIA',
        kind: 'pc',
      });
    } else if (/(rx\s?\d|amd|radeon|rocm)/i.test(hwCombo)) {
      targets.push({
        focusKey: 'pc',
        label: `Tu PC (${gpu || cpu})`,
        ghQuery: 'rocm llama.cpp local llm',
        hnQuery: 'AMD ROCm LLM',
        kind: 'pc',
      });
    } else if (/(apple|m1|m2|m3|m4|mac)/i.test(hwCombo)) {
      targets.push({
        focusKey: 'pc',
        label: `Tu PC (${cpu || gpu})`,
        ghQuery: 'mlx local llm',
        hnQuery: 'Apple MLX LLM',
        kind: 'pc',
      });
    } else {
      targets.push({
        focusKey: 'pc',
        label: `Tu PC (${ram || cpu || gpu})`,
        ghQuery: 'llama.cpp quantization',
        hnQuery: 'local LLM CPU quantization',
        kind: 'pc',
      });
    }
  }

  // Proyectos del usuario
  for (const proj of userSetup?.projects || []) {
    const cleanStack = (proj.stack || proj.goal || proj.name || '')
      .replace(/[,;/|]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 3)
      .join(' ');
    if (cleanStack) {
      targets.push({
        focusKey: `project:${proj.id}`,
        label: `Proyecto: ${proj.name}`,
        ghQuery: `${cleanStack} ai`,
        hnQuery: cleanStack,
        kind: 'project',
      });
    }
  }

  return targets;
}

export async function searchAITrends(options?: {
  category?: AITrendCategory;
  query?: string;
  page?: number;
  userSetup?: UserSetupProfile;
  setupFocus?: string;
}): Promise<{
  items: AITrendItem[];
  liveSourcesCount: number;
  searchedAt: string;
  page: number;
  hasMore: boolean;
}> {
  const category = options?.category || 'all';
  const rawQuery = (options?.query || '').trim();
  const page = Math.max(1, Math.min(10, Number(options?.page) || 1));
  const setupFocus = (options?.setupFocus || 'all').trim();

  const ghHeaders: Record<string, string> = {
    'User-Agent': 'OPERION-App-v2',
    Accept: 'application/vnd.github+json',
  };
  const token = process.env.GITHUB_TOKEN;
  if (token && !token.includes('tu_token')) {
    ghHeaders['Authorization'] = `Bearer ${token}`;
  }

  const risingSince = daysAgoISO(45);
  const activeSince = daysAgoISO(21);
  const sixtyDaysAgo = daysAgoISO(60);
  const thirtyDaysAgoUnix = Math.floor((Date.now() - 30 * 86400000) / 1000);
  const ninetyDaysAgoUnix = Math.floor((Date.now() - 90 * 86400000) / 1000);

  const items: AITrendItem[] = [];

  // 0. Pestaña "Para mí": recomendaciones reales basadas en el PC, plataformas de pago y proyectos del usuario
  if (category === 'recommended') {
    const allTargets = buildPersonalizedSetupTargets(options?.userSetup);
    const filteredTargets =
      setupFocus && setupFocus !== 'all'
        ? allTargets.filter((t) => t.focusKey === setupFocus)
        : allTargets;
    const activeTargets = filteredTargets.length > 0 ? filteredTargets : allTargets;
    const isSingleFocus = activeTargets.length === 1;

    const batchSize = isSingleFocus ? 1 : 3;
    const startIdx = ((page - 1) * batchSize) % Math.max(1, activeTargets.length);
    const ghPage = Math.floor(((page - 1) * batchSize) / Math.max(1, activeTargets.length)) + 1;

    const batch: SetupSearchTarget[] = [];
    for (let i = 0; i < Math.min(batchSize, activeTargets.length); i++) {
      batch.push(activeTargets[(startIdx + i) % activeTargets.length]);
    }

    const ghLimit = isSingleFocus ? 8 : 4;
    const ghTake = isSingleFocus ? 7 : 3;
    const hnLimit = isSingleFocus ? 6 : 3;

    const perTargetResults = await Promise.allSettled(
      batch.map(async (target) => {
        const collected: AITrendItem[] = [];
        const ghSearch = rawQuery
          ? `${rawQuery} ${target.ghQuery} pushed:>${sixtyDaysAgo} stars:>10`
          : `${target.ghQuery} pushed:>${sixtyDaysAgo} stars:>15`;

        const [ghRes, hnRes] = await Promise.allSettled([
          fetch(
            `https://api.github.com/search/repositories?q=${encodeURIComponent(ghSearch)}&sort=stars&order=desc&per_page=${ghLimit}&page=${ghPage}`,
            { signal: AbortSignal.timeout(5500), headers: ghHeaders }
          ),
          fetch(
            `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
              rawQuery ? `${rawQuery} ${target.hnQuery}` : target.hnQuery
            )}&tags=story&numericFilters=${encodeURIComponent(`created_at_i>${ninetyDaysAgoUnix},points>15`)}&hitsPerPage=${hnLimit}&page=${ghPage - 1}`,
            { signal: AbortSignal.timeout(5000) }
          ),
        ]);

        if (ghRes.status === 'fulfilled' && ghRes.value.ok) {
          const data = await ghRes.value.json();
          const repos = Array.isArray(data.items) ? data.items : [];
          for (const r of repos.slice(0, ghTake)) {
            const stars = r.stargazers_count || 0;
            collected.push({
              id: `rec-gh-${r.id}`,
              title: r.name,
              category: 'recommended',
              categoryLabel: 'Para ti',
              signalLabel: `★ ${formatCompactCount(stars)} · ${target.label}`,
              matchReason: `Recomendado para ${target.label}`,
              summary:
                r.description ||
                `Herramienta/plugin en ${r.language || 'Open Source'} útil para ${target.label}.`,
              whyItMatters: `Encaja con tu configuración (${target.label}) y tiene actividad reciente (${formatRelativeDays(r.pushed_at)}).`,
              howToApply:
                target.kind === 'pc'
                  ? `Evalúa correrlo localmente aprovechando ${target.label}.`
                  : target.kind === 'project'
                  ? `Revisa si puedes integrarlo como mejora o plugin en ${target.label}.`
                  : `Explora cómo conectarlo o usarlo como skill/plugin junto a ${target.label}.`,
              difficulty: 'Intermedio',
              stars,
              publishedAt: r.pushed_at || r.updated_at || new Date().toISOString(),
              sources: [
                { title: `GitHub: ${r.full_name}`, url: r.html_url },
                ...(r.homepage ? [{ title: 'Sitio / Docs oficiales', url: r.homepage }] : []),
              ],
            });
          }
        }

        if (hnRes.status === 'fulfilled' && hnRes.value.ok) {
          const hnData = await hnRes.value.json();
          const hits = Array.isArray(hnData.hits) ? hnData.hits : [];
          for (const h of hits.filter((x: any) => Boolean(x.title)).slice(0, isSingleFocus ? 5 : 2)) {
            const points = h.points || 0;
            const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
            collected.push({
              id: `rec-hn-${h.objectID}`,
              title: h.title,
              category: 'recommended',
              categoryLabel: 'Para ti',
              signalLabel: `▲ ${points} · ${target.label}`,
              matchReason: `Recomendado para ${target.label}`,
              summary: `Avance o herramienta relevante para ${target.label} (${points} votos en Hacker News, ${formatRelativeDays(h.created_at)}).`,
              whyItMatters: `Seleccionado por afinidad directa con ${target.label}.`,
              howToApply: `Abre la ficha en español para ver si aporta un upgrade a ${target.label}.`,
              difficulty: 'Intermedio',
              points,
              publishedAt: h.created_at || new Date().toISOString(),
              sources: [
                { title: 'Fuente / Artículo original', url },
                {
                  title: `Debate en Hacker News (${h.num_comments || 0} comentarios)`,
                  url: `https://news.ycombinator.com/item?id=${h.objectID}`,
                },
              ],
            });
          }
        }

        return collected;
      })
    );

    for (const res of perTargetResults) {
      if (res.status === 'fulfilled') {
        items.push(...res.value);
      }
    }

    const uniqueRecs = await translateItemSummariesToSpanish(
      Array.from(new Map(items.map((i) => [i.id, i])).values())
    );
    return {
      items: uniqueRecs,
      liveSourcesCount: uniqueRecs.length,
      searchedAt: new Date().toISOString(),
      page,
      hasMore: uniqueRecs.length > 0 && page < 10,
    };
  }

  // 1. GitHub Emergentes: repos nuevos de IA creados en los últimos 45 días ordenados por estrellas
  if (category === 'all' || category === 'rising') {
    try {
      const q = rawQuery
        ? `${rawQuery} created:>${risingSince} stars:>20`
        : `topic:ai created:>${risingSince} stars:>30`;

      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=8&page=${page}`,
        { signal: AbortSignal.timeout(6500), headers: ghHeaders }
      );
      if (res.ok) {
        const data = await res.json();
        const repos = Array.isArray(data.items) ? data.items : [];
        for (const r of repos.slice(0, 6)) {
          const stars = r.stargazers_count || 0;
          const topicsList = Array.isArray(r.topics) ? r.topics.slice(0, 4).join(', ') : '';
          items.push({
            id: `gh-rising-${r.id}`,
            title: r.name,
            category: 'rising',
            categoryLabel: 'Emergente',
            signalLabel: `Nuevo · ★ ${formatCompactCount(stars)}`,
            summary:
              r.description ||
              `Repositorio de IA en ${r.language || 'Open Source'}${topicsList ? ` (${topicsList})` : ''}.`,
            whyItMatters: `Creado ${formatRelativeDays(r.created_at)} en ${r.language || 'Open Source'} (${formatCompactCount(stars)} ★)${topicsList ? ` · Temas: ${topicsList}` : ''}.`,
            howToApply:
              'Revisa su README y ejemplos en GitHub para evaluar si aporta a tu flujo o proyectos.',
            difficulty: 'Intermedio',
            stars,
            publishedAt: r.created_at || r.updated_at || new Date().toISOString(),
            sources: [
              { title: `GitHub: ${r.full_name}`, url: r.html_url },
              ...(r.homepage ? [{ title: 'Sitio / Docs oficiales', url: r.homepage }] : []),
            ],
          });
        }
      }
    } catch {
      // continuar si GitHub falla
    }
  }

  // 2. GitHub Tendencia Consolidada: repos de IA con movimiento reciente (últimos 21 días) y alta tracción
  if (category === 'all' || category === 'github') {
    try {
      const q = rawQuery
        ? `${rawQuery} pushed:>${activeSince} stars:>100`
        : `topic:llm pushed:>${activeSince} stars:>300`;

      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=8&page=${page}`,
        { signal: AbortSignal.timeout(6500), headers: ghHeaders }
      );
      if (res.ok) {
        const data = await res.json();
        const repos = Array.isArray(data.items) ? data.items : [];
        for (const r of repos.slice(0, 6)) {
          const stars = r.stargazers_count || 0;
          const topicsList = Array.isArray(r.topics) ? r.topics.slice(0, 4).join(', ') : '';
          items.push({
            id: `gh-hot-${r.id}`,
            title: r.name,
            category: 'github',
            categoryLabel: 'GitHub Top',
            signalLabel: `★ ${formatCompactCount(stars)} · activo ${formatRelativeDays(r.pushed_at)}`,
            summary:
              r.description ||
              `Proyecto líder de IA en ${r.language || 'Open Source'}${topicsList ? ` (${topicsList})` : ''}.`,
            whyItMatters: `Lenguaje principal: ${r.language || 'Multi'} · ${formatCompactCount(stars)} ★ · Último push ${formatRelativeDays(r.pushed_at)}${topicsList ? ` · ${topicsList}` : ''}.`,
            howToApply:
              'Explora su repositorio y documentación oficial para ver cómo se integra en producción.',
            difficulty: 'Intermedio',
            stars,
            publishedAt: r.pushed_at || r.updated_at || new Date().toISOString(),
            sources: [
              { title: `GitHub: ${r.full_name}`, url: r.html_url },
              ...(r.homepage ? [{ title: 'Sitio / Docs oficiales', url: r.homepage }] : []),
            ],
          });
        }
      }
    } catch {
      // continuar si GitHub falla
    }
  }

  // 3. Hacker News: historias reales de los últimos 30 días con más de 50 votos
  if (category === 'all' || category === 'community') {
    try {
      const hnQuery = rawQuery || 'AI OR LLM';
      const numericFilters = `created_at_i>${thirtyDaysAgoUnix},points>50`;
      const hnRes = await fetch(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(hnQuery)}&tags=story&numericFilters=${encodeURIComponent(numericFilters)}&hitsPerPage=10&page=${page - 1}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (hnRes.ok) {
        const hnData = await hnRes.json();
        const hits = Array.isArray(hnData.hits) ? hnData.hits : [];
        const sortedHits = hits
          .filter((h: any) => Boolean(h.title))
          .sort((a: any, b: any) => (b.points || 0) - (a.points || 0));

        for (const h of sortedHits.slice(0, 6)) {
          const points = h.points || 0;
          const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
          items.push({
            id: `hn-trend-${h.objectID}`,
            title: h.title,
            category: 'community',
            categoryLabel: 'Comunidad HN',
            signalLabel: `▲ ${points} votos · ${formatRelativeDays(h.created_at)}`,
            summary: `Tendencia destacada en Hacker News (${points} votos, ${h.num_comments || 0} comentarios) publicada ${formatRelativeDays(h.created_at)}.`,
            whyItMatters: `Superó los ${points} votos en menos de 30 días, señal de fuerte interés real de desarrolladores e ingenieros.`,
            howToApply:
              'Lee el resumen en español y revisa la fuente original para ver si esta novedad aporta valor a tu forma de trabajar.',
            difficulty: 'Intermedio',
            points,
            publishedAt: h.created_at || new Date().toISOString(),
            sources: [
              { title: 'Fuente / Artículo original', url },
              {
                title: `Debate en Hacker News (${h.num_comments || 0} comentarios)`,
                url: `https://news.ycombinator.com/item?id=${h.objectID}`,
              },
            ],
          });
        }
      }
    } catch {
      // continuar si HN falla
    }
  }

  // Si hay GEMINI_API_KEY y una búsqueda libre del usuario, enriquecer en página 1 con una ficha directa en español
  const ai = getGeminiClient();
  if (ai && rawQuery && page === 1) {
    try {
      const prompt = `El usuario busca aprender sobre esta tendencia o herramienta de IA: "${rawQuery}".
Devuelve ÚNICAMENTE JSON válido en español:
{
  "title": "título claro en español",
  "summary": "explicación clara en 2 frases",
  "whyItMatters": "por qué es relevante hoy en el ecosistema de IA",
  "howToApply": "cómo probarlo o aplicarlo en proyectos reales",
  "difficulty": "Básico|Intermedio|Avanzado",
  "sources": [{"title": "...", "url": "https://..."}]
}`;
      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      if (res.text) {
        const parsed = JSON.parse(res.text);
        items.unshift({
          id: `custom-trend-${Date.now()}`,
          title: parsed.title || rawQuery,
          category: 'custom',
          categoryLabel: 'Búsqueda IA',
          signalLabel: 'Curado por Gemini',
          summary: parsed.summary || `Guía curada sobre ${rawQuery}.`,
          whyItMatters: parsed.whyItMatters || 'Tema relevante en el ecosistema actual de IA.',
          howToApply: parsed.howToApply || 'Pruébalo en un proyecto piloto acotado.',
          difficulty:
            parsed.difficulty === 'Básico' || parsed.difficulty === 'Avanzado'
              ? parsed.difficulty
              : 'Intermedio',
          publishedAt: new Date().toISOString(),
          sources: Array.isArray(parsed.sources) ? parsed.sources : [],
        });
      }
    } catch {
      // continuar con resultados reales
    }
  }

  const uniqueById = await translateItemSummariesToSpanish(
    Array.from(new Map(items.map((i) => [i.id, i])).values())
  );

  return {
    items: uniqueById,
    liveSourcesCount: uniqueById.length,
    searchedAt: new Date().toISOString(),
    page,
    hasMore: uniqueById.length > 0 && page < 10,
  };
}

function buildBibliographySearchQuery(trend: AITrendItem): string {
  const cleanedTitle = trend.title
    .replace(/^(Show HN|Ask HN|Launch HN|Tell HN)\s*:\s*/i, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'into', 'about', 'using', 'how',
    'why', 'what', 'when', 'para', 'con', 'sobre', 'como', 'una', 'unos', 'del', 'las', 'los',
  ]);
  const words = cleanedTitle
    .split(' ')
    .filter((w) => w.length > 2 && !stopWords.has(w.toLowerCase()));

  return (words.slice(0, 5).join(' ') || cleanedTitle || trend.title).slice(0, 70);
}

async function discoverRelatedBibliography(
  trend: AITrendItem
): Promise<StudyBundle['bibliography']> {
  const query = buildBibliographySearchQuery(trend);
  const existingUrls = new Set(
    (trend.sources || [])
      .map((s) => s.url?.replace(/\/+$/, '').toLowerCase())
      .filter(Boolean)
  );

  const ghHeaders: Record<string, string> = {
    'User-Agent': 'OPERION-App-v2',
    Accept: 'application/vnd.github+json',
  };
  const token = process.env.GITHUB_TOKEN;
  if (token && !token.includes('tu_token')) {
    ghHeaders['Authorization'] = `Bearer ${token}`;
  }

  const [arxivRes, ghRes, hnRes, wikiRes] = await Promise.allSettled([
    // 1. Papers académicos reales en arXiv
    (async (): Promise<StudyBundle['bibliography']> => {
      const res = await fetch(
        `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=3&sortBy=relevance`,
        { signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'OPERION-App-v2' } }
      );
      if (!res.ok) return [];
      const xml = await res.text();
      const entries = Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi));
      const out: StudyBundle['bibliography'] = [];
      for (const match of entries.slice(0, 3)) {
        const block = match[1];
        const title = decodeHtmlEntities(
          (block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim()
        );
        const idUrl = (block.match(/<id>([\s\S]*?)<\/id>/i)?.[1] || '').trim().replace(/^http:/i, 'https:');
        const abstract = decodeHtmlEntities(
          (block.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || '').replace(/\s+/g, ' ').trim()
        );
        if (title && idUrl) {
          out.push({
            title: `Paper arXiv: ${title}`,
            type: 'concept_guide',
            url: idUrl,
            reason: 'Paper académico relacionado para profundizar en los fundamentos teóricos.',
            summary: truncateAtSentence(abstract || title, 220),
          });
        }
      }
      return out;
    })(),

    // 2. Repositorios open-source relacionados en GitHub
    (async (): Promise<StudyBundle['bibliography']> => {
      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=4`,
        { signal: AbortSignal.timeout(4500), headers: ghHeaders }
      );
      if (!res.ok) return [];
      const data = await res.json();
      const repos = Array.isArray(data.items) ? data.items : [];
      const out: StudyBundle['bibliography'] = [];
      for (const r of repos) {
        const url = String(r.html_url || '');
        if (!url || existingUrls.has(url.replace(/\/+$/, '').toLowerCase())) continue;
        out.push({
          title: `GitHub: ${r.full_name} (${formatCompactCount(r.stargazers_count || 0)} ★)`,
          type: 'repo_file',
          url,
          reason: 'Implementación o herramienta open-source relacionada para comparar enfoques.',
          summary: decodeHtmlEntities(
            r.description || `Repositorio relacionado en ${r.language || 'Open Source'}.`
          ),
        });
        if (out.length >= 3) break;
      }
      return out;
    })(),

    // 3. Artículos y debates técnicos en Hacker News
    (async (): Promise<StudyBundle['bibliography']> => {
      const res = await fetch(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=5`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!res.ok) return [];
      const data = await res.json();
      const hits = Array.isArray(data.hits) ? data.hits : [];
      const out: StudyBundle['bibliography'] = [];
      for (const h of hits) {
        const url = String(h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : ''));
        if (!url || !h.title || existingUrls.has(url.replace(/\/+$/, '').toLowerCase())) continue;
        out.push({
          title: `Artículo / Debate técnico: ${h.title}`,
          type: 'architecture',
          url,
          reason: `Discusión técnica en Hacker News (${h.points || 0} puntos, ${h.num_comments || 0} comentarios).`,
          summary: `Referencia práctica y experiencia de ingenieros sobre "${h.title}".`,
        });
        if (out.length >= 3) break;
      }
      return out;
    })(),

    // 4. Contexto conceptual en Wikipedia (ES, con respaldo EN)
    (async (): Promise<StudyBundle['bibliography']> => {
      const fetchWiki = async (lang: 'es' | 'en') => {
        const res = await fetch(
          `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=2`,
          { signal: AbortSignal.timeout(3500), headers: { 'User-Agent': 'OPERION-App-v2' } }
        );
        if (!res.ok) return [];
        const data = await res.json();
        const results = Array.isArray(data?.query?.search) ? data.query.search : [];
        return results.map((item: any) => ({
          title: `Wikipedia (${lang.toUpperCase()}): ${item.title}`,
          type: 'concept_guide' as const,
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/\s+/g, '_'))}`,
          reason: 'Marco conceptual base para complementar el estudio en NotebookLM.',
          summary: truncateAtSentence(
            decodeHtmlEntities(String(item.snippet || '').replace(/<[^>]+>/g, ' ')),
            180
          ),
        }));
      };
      const esItems = await fetchWiki('es');
      if (esItems.length > 0) return esItems.slice(0, 2);
      return (await fetchWiki('en')).slice(0, 2);
    })(),
  ]);

  const discovered: StudyBundle['bibliography'] = [];
  for (const result of [arxivRes, ghRes, hnRes, wikiRes]) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      discovered.push(...result.value);
    }
  }

  // Deduplicar por URL normalizada
  const seen = new Set<string>(existingUrls);
  const unique: StudyBundle['bibliography'] = [];
  for (const item of discovered) {
    const key = (item.url || item.title).replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique.slice(0, 10);
}

export async function generateTrendStudyBundle(trend: AITrendItem): Promise<StudyBundle> {
  const [extracted, relatedBib] = await Promise.all([
    extractRealSourceContext(trend),
    discoverRelatedBibliography(trend),
  ]);

  const baseBibliography: StudyBundle['bibliography'] = (trend.sources || []).map((s) => ({
    title: s.title,
    type: 'official_docs',
    url: s.url,
    reason: `Fuente principal de ${trend.title}.`,
    summary: extracted.summarySource || trend.summary,
  }));

  const mergedBibliography: StudyBundle['bibliography'] = [...baseBibliography, ...relatedBib];
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Eres un tutor de tecnologías emergentes de IA. Genera una guía de estudio y bibliografía completa en español para NotebookLM sobre esta tendencia:
TÍTULO: ${trend.title}
CATEGORÍA: ${trend.categoryLabel}
RESUMEN: ${trend.summary}
CONTENIDO EXTRAÍDO DE LA FUENTE:
${extracted.rawForAi || trend.summary}
FUENTES ENCONTRADAS (INCLUYE ESTAS Y PUEDES COMPLEMENTAR):
${JSON.stringify(mergedBibliography.map((b) => ({ title: b.title, url: b.url, type: b.type })))}

Devuelve ÚNICAMENTE JSON válido:
{
  "overview": "explicación clara, técnica y práctica en español de esta tecnología IA",
  "learningPath": ["Paso 1...", "Paso 2...", "Paso 3...", "Paso 4..."],
  "keyConcepts": [{"term": "...", "explanation": "..."}],
  "bibliography": [{"title": "...", "type": "official_docs|concept_guide|architecture|repo_file", "url": "https://...", "reason": "...", "summary": "..."}]
}`;
      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      if (res.text) {
        const parsed = JSON.parse(res.text);
        const overview = parsed.overview || trend.summary;
        const learningPath = parsed.learningPath || [];
        const keyConcepts = parsed.keyConcepts || [];
        const aiBib: StudyBundle['bibliography'] = Array.isArray(parsed.bibliography) ? parsed.bibliography : [];
        const seen = new Set(aiBib.map((b) => (b.url || b.title).replace(/\/+$/, '').toLowerCase()));
        const finalBib = [
          ...aiBib,
          ...mergedBibliography.filter(
            (b) => !seen.has((b.url || b.title).replace(/\/+$/, '').toLowerCase())
          ),
        ];
        return {
          projectId: trend.id,
          projectName: trend.title,
          repoRef: trend.categoryLabel,
          generatedAt: new Date().toISOString(),
          overview,
          learningPath,
          keyConcepts,
          bibliography: finalBib,
          notebookLmText: formatNotebookLmStudyText(
            trend.title,
            trend.categoryLabel,
            overview,
            learningPath,
            keyConcepts,
            finalBib,
            extracted.rawForAi
          ),
        };
      }
    } catch {
      // fallback estructurado enriquecido
    }
  }

  // Fallback enriquecido con contenido real + traducción al español + bibliografía multi-fuente
  const rawOverview =
    extracted.summarySource ||
    (trend.id.startsWith('hn-trend-') ? trend.title : trend.summary || trend.title);

  const [overviewEs, ...translatedBullets] = await Promise.all([
    translateTextToSpanish(rawOverview),
    ...extracted.bullets.slice(0, 3).map((b) => translateTextToSpanish(b)),
  ]);

  const overview = overviewEs || rawOverview;
  const learningPath = [
    `1. Revisar la fuente principal de ${trend.title} para entender su arquitectura y casos de uso.`,
    `2. Comparar los papers de arXiv y repositorios relacionados incluidos en la bibliografía para ver alternativas y fundamentos.`,
    `3. Analizar los debates técnicos y documentación complementaria directamente dentro de NotebookLM.`,
    `4. Completar la prueba interactiva en Operion para validar comprensión práctica.`,
  ];

  const keyConcepts: Array<{ term: string; explanation: string }> =
    translatedBullets.filter(Boolean).length > 0
      ? translatedBullets
          .filter(Boolean)
          .map((bullet, idx) => ({
            term: `Punto técnico ${idx + 1}`,
            explanation: bullet,
          }))
      : [
          { term: trend.title, explanation: overview },
          { term: 'Relevancia', explanation: trend.whyItMatters },
        ];

  return {
    projectId: trend.id,
    projectName: trend.title,
    repoRef: trend.categoryLabel,
    generatedAt: new Date().toISOString(),
    overview,
    learningPath,
    keyConcepts,
    bibliography: mergedBibliography,
    notebookLmText: formatNotebookLmStudyText(
      trend.title,
      trend.categoryLabel,
      overview,
      learningPath,
      keyConcepts,
      mergedBibliography,
      extracted.rawForAi
    ),
  };
}

export async function generateTrendQuiz(
  trend: AITrendItem,
  studyBundle?: StudyBundle | null
): Promise<QuizSession> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Genera una prueba práctica de 5 preguntas de opción múltiple (4 opciones cada una) en español para evaluar si el usuario entendió esta tecnología de IA:
TENDENCIA: ${trend.title} (${trend.categoryLabel})
RESUMEN: ${studyBundle?.overview || trend.summary}
APLICACIÓN: ${trend.howToApply}

Devuelve ÚNICAMENTE JSON válido:
{
  "questions": [
    {
      "id": "tq1",
      "question": "...",
      "options": ["Opción A", "Opción B", "Opción C", "Opción D"],
      "correctIndex": 0,
      "explanation": "...",
      "relatedTopic": "..."
    }
  ]
}`;
      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      if (res.text) {
        const parsed = JSON.parse(res.text);
        if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          return {
            id: `tquiz-${Date.now()}`,
            projectId: trend.id,
            projectName: trend.title,
            generatedAt: new Date().toISOString(),
            questions: parsed.questions,
          };
        }
      }
    } catch {
      // fallback
    }
  }

  const questions: QuizQuestion[] = [
    {
      id: 'tq1',
      question: `¿Cuál es el aporte principal de "${trend.title}"?`,
      options: [
        trend.whyItMatters,
        'Eliminar por completo el uso de código fuente en aplicaciones web',
        'Reemplazar la conexión a internet en el navegador',
        'Aumentar el consumo de tokens sin mejorar la precisión',
      ],
      correctIndex: 0,
      explanation: trend.whyItMatters,
      relatedTopic: trend.categoryLabel,
    },
    {
      id: 'tq2',
      question: `¿Cómo se recomienda aplicar ${trend.categoryLabel} en tus proyectos personales?`,
      options: [
        trend.howToApply,
        'Copiando archivos aleatorios sin definir objetivo ni permisos',
        'Evitando cualquier formato estructurado o documentación',
        'Ejecutándolo únicamente una vez al año sin pruebas',
      ],
      correctIndex: 0,
      explanation: trend.howToApply,
      relatedTopic: 'Aplicación práctica',
    },
    {
      id: 'tq3',
      question: '¿Por qué los patrones modernos como Skills y MCP ayudan a ahorrar tokens y mejorar resultados?',
      options: [
        'Porque cargan instrucciones y herramientas específicas solo cuando la tarea las necesita',
        'Porque eliminan la memoria del modelo al responder',
        'Porque convierten toda la aplicación en imágenes estáticas',
        'Porque bloquean el acceso a APIs externas',
      ],
      correctIndex: 0,
      explanation: 'La modularidad bajo demanda evita saturar el contexto con información irrelevante.',
      relatedTopic: 'Eficiencia y contexto',
    },
    {
      id: 'tq4',
      question: 'Al evaluar una herramienta o modelo nuevo de IA para adoptarlo, ¿cuál es el mejor primer paso?',
      options: [
        'Probarlo en un flujo acotado midiendo precisión, velocidad y costo real de tokens',
        'Reescribir todos los proyectos existentes el mismo día sin pruebas',
        'Ignorar la documentación oficial y depender solo de rumores',
        'Mezclar credenciales privadas directamente en el código del frontend',
      ],
      correctIndex: 0,
      explanation: 'Validar en un piloto acotado reduce riesgos y confirma si aporta valor real.',
      relatedTopic: 'Adopción técnica',
    },
  ];

  return {
    id: `tquiz-${Date.now()}`,
    projectId: trend.id,
    projectName: trend.title,
    generatedAt: new Date().toISOString(),
    questions,
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#x2F;/gi, '/')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    });
}

function isNoisyLine(line: string, titleLower: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^[-=*_~`|:\s]{3,}$/.test(trimmed)) return true;
  if (/^\|.*\|$/.test(trimmed)) return true;

  // Barras de idiomas (ej. English · 简体中文 · 日本語 · Français...)
  const sepCount = (trimmed.match(/[·|•]/g) || []).length;
  if (sepCount >= 3) return true;
  if (/(简体中文|繁體中文|日本語|한국어|Bahasa Indonesia|Tiếng Việt|Português \(Brasil\))/i.test(trimmed)) {
    return true;
  }

  // Barras de enlaces rápidos / CTAs / badges
  if (/(try online|live demo|star history|join our discord|follow us on|buy me a coffee|back to top)/i.test(trimmed) && trimmed.length < 140) {
    return true;
  }
  if (/^(https?:\/\/\S+\s*)+$/i.test(trimmed)) return true;

  // Títulos repetitivos o secciones genéricas
  const lower = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  if (lower === titleLower) return true;
  if (
    /^(table of contents|contents|license|installation|install|quick start|getting started|contributing|acknowledgments|roadmap|features|key features|overview|introduction|about|demo|screenshots|sponsors|community|support|changelog|faq)$/.test(
      lower
    )
  ) {
    return true;
  }

  // Avisos de cookies / suscripción en artículos web
  if (/(accept cookies|cookie policy|subscribe to our newsletter|sign up for free|javascript is required|enable javascript)/i.test(trimmed)) {
    return true;
  }

  return false;
}

function cleanMarkdownToBlocks(raw: string, title: string): { paragraphs: string[]; bullets: string[] } {
  const titleLower = title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();

  // Quitar bloques de código, comentarios HTML, scripts, estilos e imágenes/badges
  const stripped = decodeHtmlEntities(
    raw
      .replace(/```[\s\S]*?```/g, '\n')
      .replace(/<!--[\s\S]*?-->/g, '\n')
      .replace(/<(script|style|svg|picture|video|audio|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, '\n')
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[([^\]]+)\]\((?:https?:\/\/|#|\/)[^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
  );

  const lines = stripped.split(/\r?\n/);
  const paragraphs: string[] = [];
  const bullets: string[] = [];
  let currentPara: string[] = [];

  const flushPara = () => {
    if (currentPara.length === 0) return;
    const text = currentPara.join(' ').replace(/\s+/g, ' ').trim();
    currentPara = [];
    if (text.length >= 45 && !isNoisyLine(text, titleLower)) {
      paragraphs.push(text);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) {
      flushPara();
      continue;
    }

    // Encabezado markdown
    if (/^#{1,6}\s+/.test(line)) {
      flushPara();
      continue;
    }

    // Viñetas
    const bulletMatch = line.match(/^(?:[-*•+]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      flushPara();
      const bulletText = bulletMatch[1]
        .replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '')
        .trim();
      if (bulletText.length >= 25 && bulletText.length <= 220 && !isNoisyLine(bulletText, titleLower)) {
        bullets.push(bulletText);
      }
      continue;
    }

    const cleanLine = line.replace(/^>\s*/, '').trim();
    if (isNoisyLine(cleanLine, titleLower)) {
      flushPara();
      continue;
    }

    currentPara.push(cleanLine);
  }
  flushPara();

  return {
    paragraphs: paragraphs.slice(0, 4),
    bullets: bullets.slice(0, 4),
  };
}

function truncateAtSentence(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastPunct = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastPunct > maxLen * 0.45) {
    return slice.slice(0, lastPunct + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

async function translateTextToSpanish(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(
      clean.slice(0, 1400)
    )}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return clean;
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const translated = data[0]
        .map((part: unknown) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (translated.length > 0) return translated;
    }
  } catch {
    // mantener texto limpio si el traductor no responde
  }
  return clean;
}

async function translateItemSummariesToSpanish(items: AITrendItem[]): Promise<AITrendItem[]> {
  if (items.length === 0) return items;

  const alreadySpanishPrefix =
    /^(Repositorio de IA en |Proyecto líder de IA en |Herramienta\/plugin en |Guía curada sobre )/i;

  const jobs: Array<{ idx: number; isHn: boolean; text: string }> = [];
  items.forEach((item, idx) => {
    const isHn = item.id.startsWith('hn-trend-') || item.id.startsWith('rec-hn-');
    if (isHn) {
      const cleanTitle = item.title.replace(/^(Show HN|Ask HN|Launch HN|Tell HN)\s*:\s*/i, '').trim();
      if (cleanTitle) jobs.push({ idx, isHn: true, text: cleanTitle.slice(0, 220) });
    } else if (item.summary && !alreadySpanishPrefix.test(item.summary)) {
      jobs.push({ idx, isHn: false, text: decodeHtmlEntities(item.summary).slice(0, 280) });
    }
  });

  if (jobs.length === 0) return items;

  // Agrupar en lotes de ~1000 caracteres para traducir todas las tarjetas en 1 o 2 peticiones rápidas
  const SEP = '\n§\n';
  const chunks: Array<typeof jobs> = [];
  let current: typeof jobs = [];
  let currentLen = 0;

  for (const job of jobs) {
    if (current.length > 0 && currentLen + job.text.length + SEP.length > 1050) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }
    current.push(job);
    currentLen += job.text.length + SEP.length;
  }
  if (current.length > 0) chunks.push(current);

  const translatedByIdx = new Map<number, string>();

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const joined = chunk.map((j) => j.text).join(SEP);
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(
          joined
        )}`;
        const res = await fetch(url, {
          signal: AbortSignal.timeout(4500),
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && Array.isArray(data[0])) {
            const fullTranslated = data[0]
              .map((part: unknown) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
              .join('');
            const parts = fullTranslated.split(/\s*§\s*/);
            if (parts.length === chunk.length) {
              chunk.forEach((job, i) => {
                const cleanEs = parts[i].replace(/\s+/g, ' ').trim();
                if (cleanEs) translatedByIdx.set(job.idx, cleanEs);
              });
              return;
            }
          }
        }
      } catch {
        // fallback individual abajo
      }

      // Fallback individual en paralelo si el lote falló o cambió separadores
      await Promise.all(
        chunk.map(async (job) => {
          const es = await translateTextToSpanish(job.text);
          if (es) translatedByIdx.set(job.idx, es);
        })
      );
    })
  );

  return items.map((item, idx) => {
    const es = translatedByIdx.get(idx);
    if (!es) return item;
    return {
      ...item,
      summary: es,
    };
  });
}

async function extractRealSourceContext(trend: AITrendItem): Promise<{
  summarySource: string;
  bullets: string[];
  rawForAi: string;
}> {
  const primaryUrl = trend.sources?.[0]?.url || '';
  const paragraphs: string[] = [];
  const bullets: string[] = [];

  // Si GitHub ya trae descripción real (no genérica de HN), incluirla como base
  const isHnItem = trend.id.startsWith('hn-trend-') || trend.id.startsWith('rec-hn-');
  if (trend.summary && !isHnItem && trend.summary.length > 20) {
    paragraphs.push(decodeHtmlEntities(trend.summary));
  }

  // 1. Si es un repositorio de GitHub, leer y limpiar su README real
  const ghMatch = primaryUrl.match(/github\.com\/([^/]+\/[^/]+)/i);
  if (ghMatch) {
    try {
      const ghHeaders: Record<string, string> = {
        'User-Agent': 'OPERION-App-v2',
        Accept: 'application/vnd.github.raw+json',
      };
      const token = process.env.GITHUB_TOKEN;
      if (token && !token.includes('tu_token')) {
        ghHeaders['Authorization'] = `Bearer ${token}`;
      }
      const readmeRes = await fetch(`https://api.github.com/repos/${ghMatch[1]}/readme`, {
        signal: AbortSignal.timeout(4500),
        headers: ghHeaders,
      });
      if (readmeRes.ok) {
        const raw = await readmeRes.text();
        const parsed = cleanMarkdownToBlocks(raw, trend.title);
        for (const p of parsed.paragraphs) {
          const isDup = paragraphs.some(
            (existing) => existing.toLowerCase().includes(p.toLowerCase().slice(0, 40))
          );
          if (!isDup) paragraphs.push(p);
        }
        bullets.push(...parsed.bullets);
      }
    } catch {
      // ignore
    }
  }

  // 2. Si es una noticia de Hacker News, leer texto del post (Show HN / Ask HN) o artículo original
  if (isHnItem) {
    const objectId = trend.id.replace(/^(hn-trend-|rec-hn-)/, '');
    try {
      const itemRes = await fetch(`https://hn.algolia.com/api/v1/items/${objectId}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (itemRes.ok) {
        const itemData = await itemRes.json();
        if (itemData.text) {
          const parsed = cleanMarkdownToBlocks(String(itemData.text), trend.title);
          paragraphs.push(...parsed.paragraphs);
          bullets.push(...parsed.bullets);
        }
        if (paragraphs.length === 0) {
          const topComment = itemData.children?.find((c: any) => c?.text && String(c.text).length > 80)?.text;
          if (topComment) {
            const parsed = cleanMarkdownToBlocks(String(topComment), trend.title);
            if (parsed.paragraphs[0]) {
              paragraphs.push(parsed.paragraphs[0]);
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Leer <meta description> y primeros párrafos <p> del artículo original (si es web pública)
  if (primaryUrl && !ghMatch && primaryUrl.startsWith('http') && !primaryUrl.includes('news.ycombinator.com')) {
    try {
      const pageRes = await fetch(primaryUrl, {
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OperionBot/1.0)' },
      });
      if (pageRes.ok) {
        const html = (await pageRes.text()).slice(0, 45000);
        const metaDesc =
          html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
          html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1];
        if (metaDesc && metaDesc.trim().length > 25) {
          paragraphs.unshift(decodeHtmlEntities(metaDesc.trim()));
        }

        const pMatches = Array.from(html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi));
        const titleLower = trend.title.toLowerCase();
        for (const m of pMatches) {
          const text = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))
            .replace(/\s+/g, ' ')
            .trim();
          if (text.length >= 60 && text.length <= 500 && !isNoisyLine(text, titleLower)) {
            const isDup = paragraphs.some((e) => e.toLowerCase().includes(text.toLowerCase().slice(0, 35)));
            if (!isDup) paragraphs.push(text);
          }
          if (paragraphs.length >= 3) break;
        }
      }
    } catch {
      // ignore
    }
  }

  const summarySource = truncateAtSentence(paragraphs.slice(0, 2).join(' '), 520);
  const cleanBullets = bullets.slice(0, 3).map((b) => truncateAtSentence(b, 170));
  const rawForAi = [...paragraphs.slice(0, 4), ...cleanBullets.map((b) => `- ${b}`)]
    .join('\n\n')
    .slice(0, 2200);

  return {
    summarySource,
    bullets: cleanBullets,
    rawForAi,
  };
}

export async function summarizeTrendInSpanish(trend: AITrendItem): Promise<{
  summaryEs: string;
  keyPointsEs: string[];
}> {
  const extracted = await extractRealSourceContext(trend);
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Eres un ingeniero senior explicando una novedad técnica de IA SIEMPRE EN ESPAÑOL CLARO, DIRECTO Y LEGIBLE.
REGLAS ESTRICTAS:
- NO empieces con frases de relleno como "Extracto técnico", "Este proyecto", ni hables de cuántas estrellas o votos tiene.
- Ve directo al grano: explica qué hace, qué problema resuelve y cómo funciona según el contenido real.
- Escribe en español natural y fluido.

Devuelve ÚNICAMENTE JSON válido:
{
  "summaryEs": "párrafo claro y legible en español (2 a 4 oraciones) explicando concretamente de qué trata este proyecto o artículo",
  "keyPointsEs": ["punto clave técnico 1 en español", "punto clave técnico 2 en español", "punto clave técnico 3 en español"]
}

TÍTULO: ${trend.title}
DESCRIPCIÓN: ${trend.summary}
CONTENIDO DE LA FUENTE:
${extracted.rawForAi || trend.title}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        if (parsed.summaryEs) {
          return {
            summaryEs: parsed.summaryEs,
            keyPointsEs: Array.isArray(parsed.keyPointsEs) ? parsed.keyPointsEs : [],
          };
        }
      }
    } catch {
      // continuar con traducción limpia
    }
  }

  // Fallback sin Gemini: limpiar prosa + traducir directamente a español legible (sin encabezados ni relleno)
  const baseText =
    extracted.summarySource ||
    (trend.id.startsWith('hn-trend-') ? trend.title : trend.summary || trend.title);

  const [translatedSummary, ...translatedBullets] = await Promise.all([
    translateTextToSpanish(baseText),
    ...extracted.bullets.map((b) => translateTextToSpanish(b)),
  ]);

  return {
    summaryEs: translatedSummary || baseText,
    keyPointsEs: translatedBullets.filter((b) => b.trim().length > 0),
  };
}

// ============================================================================
// IDEAS Y VOZ: ORDENAR CHATS/NOTAS DE VOZ EN RESUMEN + DECISIONES + PLAN
// ============================================================================

function resolveRelativeDateEs(text: string, todayIso: string): string | undefined {
  const lower = text.toLowerCase();
  const base = new Date(`${todayIso}T12:00:00`);
  if (Number.isNaN(base.getTime())) return undefined;

  const isoDate = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (isoDate) return isoDate;

  const toDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (/\bpasado\s+mañana\b/.test(lower)) {
    base.setDate(base.getDate() + 2);
    return toDateStr(base);
  }
  if (/\bmañana\b/.test(lower)) {
    base.setDate(base.getDate() + 1);
    return toDateStr(base);
  }
  if (/\bhoy\b/.test(lower)) {
    return toDateStr(base);
  }
  return undefined;
}

export async function organizeIdeaWithAI(options: {
  rawText: string;
  chat?: IdeaMessage[];
  todayIso?: string;
}): Promise<IdeaStructuredSummary> {
  const rawText = (options.rawText || '').trim();
  const chat = Array.isArray(options.chat) ? options.chat : [];
  const todayIso = options.todayIso || new Date().toISOString().slice(0, 10);

  const combinedText = [
    rawText,
    ...chat.map((m) => `${m.role === 'user' ? 'Usuario' : 'IA'}: ${m.text}`),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 12000);

  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = `Eres el organizador personal de ideas, recordatorios y proyectos de Operion.
Fecha de hoy: ${todayIso}.
Analiza el siguiente texto (puede ser una nota de voz rápida, un recordatorio para el calendario o un chat completo y desordenado con Gemini) y devuélvelo SIEMPRE EN ESPAÑOL CLARO Y ACCIONABLE.

Devuelve ÚNICAMENTE JSON válido:
{
  "title": "título corto y claro (máx. 8 palabras)",
  "kind": "idea|reminder|calendar|chat_import",
  "suggestedDate": "YYYY-MM-DD si menciona una fecha como hoy/mañana/próximo día o null si no aplica",
  "summary": "resumen concreto en 2 a 4 líneas de lo hablado o capturado",
  "decisions": ["decisión concreta 1", "decisión concreta 2"],
  "actionPlan": ["paso accionable 1", "paso accionable 2", "paso accionable 3"],
  "tags": ["etiqueta1", "etiqueta2"]
}

TEXTO A ORDENAR:
${combinedText}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      if (res.text) {
        const parsed = JSON.parse(res.text);
        const kind =
          parsed.kind === 'reminder' ||
          parsed.kind === 'calendar' ||
          parsed.kind === 'chat_import'
            ? parsed.kind
            : 'idea';
        return {
          title: String(parsed.title || rawText.slice(0, 60) || 'Idea sin título').trim(),
          kind,
          suggestedDate:
            typeof parsed.suggestedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.suggestedDate)
              ? parsed.suggestedDate
              : resolveRelativeDateEs(combinedText, todayIso),
          summary: String(parsed.summary || rawText.slice(0, 260)).trim(),
          decisions: Array.isArray(parsed.decisions)
            ? parsed.decisions.map((d: unknown) => String(d).trim()).filter(Boolean).slice(0, 5)
            : [],
          actionPlan: Array.isArray(parsed.actionPlan)
            ? parsed.actionPlan.map((a: unknown) => String(a).trim()).filter(Boolean).slice(0, 6)
            : [],
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 5)
            : [],
        };
      }
    } catch {
      // fallback estructurado
    }
  }

  // Fallback inteligente sin GEMINI_API_KEY
  const lower = combinedText.toLowerCase();
  const isCalendar = /(turno|cita|médico|medico|reunión|reunion|evento|calendario|alarma|pagar|recordar|recuérdame|recuerdame|mañana|hoy a las)/i.test(
    lower
  );
  const isReminder = /(recordar|recuérdame|recuerdame|no olvidar|alarma|pagar|llamar|comprar)/i.test(lower);
  const isChatImport = combinedText.length > 420 || /(usuario:|gemini:|asistente:|\n.*\n.*\n)/i.test(combinedText);

  const kind: IdeaStructuredSummary['kind'] = isReminder
    ? 'reminder'
    : isCalendar
    ? 'calendar'
    : isChatImport
    ? 'chat_import'
    : 'idea';

  const lines = combinedText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((l) => l.length > 8);

  const firstLine = lines[0] || rawText;
  const title = truncateAtSentence(firstLine, 64);
  const suggestedDate = resolveRelativeDateEs(combinedText, todayIso);
  const summary = truncateAtSentence(lines.slice(0, 3).join(' '), 340) || rawText.slice(0, 300);

  const decisions = lines
    .filter((l) => /(decid|vamos a|eleg|usar|haremos|quedo|queda|mejor opci)/i.test(l))
    .slice(0, 3);
  const actionPlan = lines
    .filter((l) => /(paso|hacer|crear|configurar|agregar|probar|enviar|pagar|llamar|revisar|implementar)/i.test(l))
    .slice(0, 4);

  return {
    title,
    kind,
    suggestedDate,
    summary,
    decisions:
      decisions.length > 0
        ? decisions.map((d) => truncateAtSentence(d, 140))
        : [isReminder || isCalendar ? 'Agendar en el calendario para no olvidarlo.' : 'Idea capturada y lista para afinar o convertir en proyecto.'],
    actionPlan:
      actionPlan.length > 0
        ? actionPlan.map((a) => truncateAtSentence(a, 150))
        : isReminder || isCalendar
        ? [`Enviar al calendario${suggestedDate ? ` (${suggestedDate})` : ''}.`, 'Confirmar hora o detalle si hace falta.']
        : ['Validar alcance mínimo viable de la idea.', 'Definir el primer paso técnico concreto.'],
    tags: [
      kind === 'reminder'
        ? 'Recordatorio'
        : kind === 'calendar'
        ? 'Calendario'
        : kind === 'chat_import'
        ? 'Chat Gemini'
        : 'Idea',
    ],
  };
}

export async function refineIdeaConversation(options: {
  rawText: string;
  structured?: IdeaStructuredSummary;
  chat?: IdeaMessage[];
  message: string;
}): Promise<{ reply: string }> {
  const userMessage = (options.message || '').trim();
  const ai = getGeminiClient();

  if (ai) {
    try {
      const historyText = (options.chat || [])
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Usuario' : 'Operion IA'}: ${m.text}`)
        .join('\n');

      const prompt = `Eres el copiloto técnico y personal de Operion ayudando al usuario a afinar una idea, evaluar su viabilidad y definir cómo llevarla a cabo.
Responde SIEMPRE en español claro, directo y práctico (máximo 10 líneas).

IDEA BASE:
${options.rawText}
${options.structured ? `\nRESUMEN ACTUAL: ${options.structured.summary}` : ''}
${historyText ? `\nCONVERSACIÓN PREVIA:\n${historyText}` : ''}

MENSAJE ACTUAL DEL USUARIO:
${userMessage}`;

      const res = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
      });

      if (res.text && res.text.trim()) {
        return { reply: res.text.trim() };
      }
    } catch {
      // fallback
    }
  }

  return {
    reply: `Anoté tu aporte sobre "${userMessage.slice(0, 90)}". Para que Gemini evalúe viabilidad técnica y te dé respuestas conversacionales completas aquí mismo, agrega GEMINI_API_KEY en Vercel → Environment Variables. Mientras tanto, puedes pulsar "Ordenar y resumir" para consolidar todo lo que escribiste en el resumen y plan de acción.`,
  };
}




