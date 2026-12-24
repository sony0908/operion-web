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
  ImprovementComment,
  LearningArea,
  Project,
  ProjectCompactContext,
  QuizEvaluation,
  QuizQuestion,
  QuizSession,
  RepoReadResult,
  StudyBundle,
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
  bibliography: StudyBundle['bibliography']
): string {
  return `GUÍA DE ESTUDIO Y BIBLIOGRAFÍA PARA NOTEBOOKLM
Proyecto: ${projectName}
Repositorio: https://github.com/${repoRef}
Fecha: ${new Date().toISOString().slice(0, 10)}

==================================================
1. VISIÓN GENERAL DEL PROYECTO
==================================================
${overview}

==================================================
2. RUTA DE APRENDIZAJE RECOMENDADA
==================================================
${learningPath.map((s) => `- ${s}`).join('\n')}

==================================================
3. CONCEPTOS Y TECNOLOGÍAS CLAVE
==================================================
${keyConcepts.map((c) => `* ${c.term}: ${c.explanation}`).join('\n')}

==================================================
4. BIBLIOGRAFÍA Y FUENTES PARA ENTENDER EL REPO
==================================================
${bibliography
  .map(
    (b, i) =>
      `${i + 1}. ${b.title} [${b.type}]\n   Por qué leerla: ${b.reason}\n   Resumen: ${b.summary}${b.url ? `\n   Enlace: ${b.url}` : ''}`
  )
  .join('\n\n')}
`;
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

export async function searchAITrends(options?: {
  category?: AITrendCategory;
  query?: string;
}): Promise<{ items: AITrendItem[]; liveSourcesCount: number; searchedAt: string }> {
  const category = options?.category || 'all';
  const rawQuery = (options?.query || '').trim();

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
  const thirtyDaysAgoUnix = Math.floor((Date.now() - 30 * 86400000) / 1000);

  const items: AITrendItem[] = [];

  // 1. GitHub Emergentes: repos nuevos de IA creados en los últimos 45 días ordenados por estrellas
  if (category === 'all' || category === 'rising') {
    try {
      const q = rawQuery
        ? `${rawQuery} created:>${risingSince} stars:>20`
        : `topic:ai created:>${risingSince} stars:>30`;

      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=6`,
        { signal: AbortSignal.timeout(6500), headers: ghHeaders }
      );
      if (res.ok) {
        const data = await res.json();
        const repos = Array.isArray(data.items) ? data.items : [];
        for (const r of repos.slice(0, 5)) {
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
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=6`,
        { signal: AbortSignal.timeout(6500), headers: ghHeaders }
      );
      if (res.ok) {
        const data = await res.json();
        const repos = Array.isArray(data.items) ? data.items : [];
        for (const r of repos.slice(0, 5)) {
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
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(hnQuery)}&tags=story&numericFilters=${encodeURIComponent(numericFilters)}&hitsPerPage=8`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (hnRes.ok) {
        const hnData = await hnRes.json();
        const hits = Array.isArray(hnData.hits) ? hnData.hits : [];
        const sortedHits = hits
          .filter((h: any) => Boolean(h.title))
          .sort((a: any, b: any) => (b.points || 0) - (a.points || 0));

        for (const h of sortedHits.slice(0, 5)) {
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

  // Si hay GEMINI_API_KEY y una búsqueda libre del usuario, enriquecer con una ficha directa en español
  const ai = getGeminiClient();
  if (ai && rawQuery) {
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

  const uniqueById = Array.from(new Map(items.map((i) => [i.id, i])).values());

  return {
    items: uniqueById,
    liveSourcesCount: uniqueById.length,
    searchedAt: new Date().toISOString(),
  };
}

export async function generateTrendStudyBundle(trend: AITrendItem): Promise<StudyBundle> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Eres un tutor de tecnologías emergentes de IA. Genera una guía de estudio y bibliografía completa para NotebookLM sobre esta tendencia:
TÍTULO: ${trend.title}
CATEGORÍA: ${trend.categoryLabel}
RESUMEN: ${trend.summary}
FUENTES BASE: ${JSON.stringify(trend.sources)}

Devuelve ÚNICAMENTE JSON válido:
{
  "overview": "explicación clara y práctica de esta tecnología IA",
  "learningPath": ["Paso 1...", "Paso 2...", "Paso 3...", "Paso 4..."],
  "keyConcepts": [{"term": "...", "explanation": "..."}],
  "bibliography": [{"title": "...", "type": "official_docs|concept_guide|architecture", "url": "https://...", "reason": "...", "summary": "..."}]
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
        const bibliography = parsed.bibliography || [];
        return {
          projectId: trend.id,
          projectName: trend.title,
          repoRef: trend.categoryLabel,
          generatedAt: new Date().toISOString(),
          overview,
          learningPath,
          keyConcepts,
          bibliography,
          notebookLmText: formatNotebookLmStudyText(
            trend.title,
            trend.categoryLabel,
            overview,
            learningPath,
            keyConcepts,
            bibliography
          ),
        };
      }
    } catch {
      // fallback estructurado
    }
  }

  const overview = `${trend.summary} ${trend.whyItMatters}`;
  const learningPath = [
    `1. Comprender qué problema resuelve ${trend.title} y cuándo conviene usarlo.`,
    `2. Revisar las fuentes oficiales y arquitectura recomendada de ${trend.categoryLabel}.`,
    `3. Probar una implementación mínima en uno de tus proyectos personales: ${trend.howToApply}`,
    `4. Completar la prueba interactiva para confirmar que dominas los conceptos clave.`,
  ];
  const keyConcepts = [
    { term: trend.categoryLabel, explanation: trend.summary },
    { term: 'Valor práctico', explanation: trend.whyItMatters },
    { term: 'Aplicación en tus proyectos', explanation: trend.howToApply },
  ];
  const bibliography: StudyBundle['bibliography'] = trend.sources.map((s) => ({
    title: s.title,
    type: 'official_docs',
    url: s.url,
    reason: `Fuente recomendada para profundizar en ${trend.title}.`,
    summary: trend.summary,
  }));

  return {
    projectId: trend.id,
    projectName: trend.title,
    repoRef: trend.categoryLabel,
    generatedAt: new Date().toISOString(),
    overview,
    learningPath,
    keyConcepts,
    bibliography,
    notebookLmText: formatNotebookLmStudyText(
      trend.title,
      trend.categoryLabel,
      overview,
      learningPath,
      keyConcepts,
      bibliography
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

async function extractRealSourceContext(trend: AITrendItem): Promise<string> {
  const primaryUrl = trend.sources?.[0]?.url || '';
  const chunks: string[] = [];

  // 1. Si es un repositorio de GitHub, leer su README real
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
        const cleaned = raw
          .replace(/!\[.*?\]\(.*?\)/g, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 1800);
        if (cleaned.length > 40) chunks.push(cleaned);
      }
    } catch {
      // ignore
    }
  }

  // 2. Si es una noticia de Hacker News, consultar el texto/primer comentario en Algolia
  if (trend.id.startsWith('hn-trend-')) {
    const objectId = trend.id.replace('hn-trend-', '');
    try {
      const itemRes = await fetch(`https://hn.algolia.com/api/v1/items/${objectId}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (itemRes.ok) {
        const itemData = await itemRes.json();
        if (itemData.text) {
          const cleanText = String(itemData.text)
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 900);
          if (cleanText) chunks.push(cleanText);
        }
        const firstComment = itemData.children?.find((c: any) => c?.text)?.text;
        if (firstComment) {
          const cleanComment = String(firstComment)
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 700);
          if (cleanComment) chunks.push(`Comentario destacado: ${cleanComment}`);
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Intentar leer <meta description> del artículo original (si es web pública)
  if (primaryUrl && !ghMatch && primaryUrl.startsWith('http')) {
    try {
      const pageRes = await fetch(primaryUrl, {
        signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'OPERION-App-v2' },
      });
      if (pageRes.ok) {
        const html = (await pageRes.text()).slice(0, 25000);
        const metaDesc =
          html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
          html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1];
        if (metaDesc && metaDesc.trim().length > 25) {
          chunks.unshift(metaDesc.trim());
        }
      }
    } catch {
      // ignore
    }
  }

  return chunks.join('\n\n').slice(0, 2200);
}

export async function summarizeTrendInSpanish(trend: AITrendItem): Promise<{
  summaryEs: string;
  keyPointsEs: string[];
}> {
  const realContext = await extractRealSourceContext(trend);
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Eres un ingeniero senior explicando una novedad técnica de IA SIEMPRE EN ESPAÑOL CLARO Y CONCRETO.
PROHIBIDO hablar de "cuántas estrellas o votos tiene" o escribir frases genéricas vacías. Explica EXACTAMENTE qué hace esta herramienta/noticia, qué problema técnico resuelve y cómo funciona según el contenido real.

Devuelve ÚNICAMENTE JSON válido:
{
  "summaryEs": "párrafo técnico claro en español (3 a 5 líneas) explicando concretamente de qué trata este tema/proyecto",
  "keyPointsEs": ["punto técnico concreto 1 en español", "punto técnico concreto 2 en español", "punto técnico concreto 3 en español"]
}

TÍTULO: ${trend.title}
DESCRIPCIÓN: ${trend.summary}
CONTENIDO REAL EXTRAÍDO DE LA FUENTE:
${realContext || 'Sin extracto adicional; analiza técnicamente el título y la descripción.'}`;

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
      // fallback técnico
    }
  }

  // Fallback técnico real usando el contenido extraído de la fuente (sin relleno genérico de estrellas)
  if (realContext) {
    const cleanExcerpt = realContext.slice(0, 520).trim();
    return {
      summaryEs: `Extracto técnico de la fuente sobre "${trend.title}": ${cleanExcerpt}${
        realContext.length > 520 ? '…' : ''
      }`,
      keyPointsEs: [
        'Para traducir y sintetizar automáticamente este extracto completo al español, configura GEMINI_API_KEY en Vercel.',
        'Puedes abrir la fuente original directamente con el botón de abajo para leer el artículo/README completo.',
      ],
    };
  }

  return {
    summaryEs: `${trend.title}: ${trend.summary}`,
    keyPointsEs: [
      'Abre el enlace de la noticia/repositorio para ver el detalle técnico completo.',
      'Configura GEMINI_API_KEY en Vercel para que Gemini lea y resuma automáticamente cada artículo en español.',
    ],
  };
}


