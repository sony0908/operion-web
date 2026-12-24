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
// IA NOVEDADES: BÚSQUEDA DE TENDENCIAS EN VIVO + BIBLIOGRAFÍA + PRUEBAS
// ============================================================================

const TREND_CATEGORY_LABELS: Record<Exclude<AITrendCategory, 'all'>, string> = {
  mcp: 'MCP',
  skills: 'Skills',
  agents: 'Agentes',
  connectors: 'Conectores',
  models: 'Modelos nuevos',
};

const CURATED_BASE_TRENDS: AITrendItem[] = [
  {
    id: 'trend-mcp-protocol',
    title: 'Model Context Protocol (MCP) — Conectores universales para agentes IA',
    category: 'mcp',
    categoryLabel: 'MCP',
    summary:
      'Estándar abierto para conectar modelos y agentes IA con bases de datos, GitHub, calendarios y herramientas locales sin escribir integraciones repetidas.',
    whyItMatters:
      'Permite reutilizar el mismo servidor de herramientas entre distintos clientes IA (Antigravity, Gemini CLI, IDEs) con permisos controlados.',
    howToApply:
      'Crea un servidor MCP liviano para exponer tus proyectos o notas estructuradas en JSON y ahorrar tokens en cada consulta.',
    difficulty: 'Intermedio',
    publishedAt: new Date().toISOString(),
    sources: [
      { title: 'Documentación oficial de MCP', url: 'https://modelcontextprotocol.io/introduction' },
      { title: 'Servidores MCP de referencia (GitHub)', url: 'https://github.com/modelcontextprotocol/servers' },
    ],
  },
  {
    id: 'trend-agent-skills',
    title: 'Agent Skills (SKILL.md) — Conocimiento modular bajo demanda',
    category: 'skills',
    categoryLabel: 'Skills',
    summary:
      'Patrón de empaquetar procedimientos, reglas de estilo, sanitización o flujos técnicos en archivos SKILL.md que el agente solo carga cuando la tarea lo requiere.',
    whyItMatters:
      'Reduce drásticamente el consumo de tokens frente a prompts gigantes fijos y garantiza resultados consistentes entre proyectos.',
    howToApply:
      'Usa tu sección IA Aprendizaje para generar skills personalizadas por área (Frontend, Sanitización, Despliegue) y cargarlas solo cuando correspondan.',
    difficulty: 'Básico',
    publishedAt: new Date().toISOString(),
    sources: [
      { title: 'Especificación abierta de Agent Skills', url: 'https://agentskills.io/' },
    ],
  },
  {
    id: 'trend-multi-agent-workflows',
    title: 'Orquestación de Agentes y Subagentes especializados',
    category: 'agents',
    categoryLabel: 'Agentes',
    summary:
      'Arquitectura donde un coordinador delega investigación, edición de código, pruebas y verificación en navegador a subagentes con contextos aislados.',
    whyItMatters:
      'Evita contaminar la ventana de contexto principal y permite resolver tareas complejas en paralelo con mayor precisión.',
    howToApply:
      'Divide tareas grandes de tus repositorios en subtareas claras: un subagente investiga archivos y otro implementa cambios puntuales.',
    difficulty: 'Intermedio',
    publishedAt: new Date().toISOString(),
    sources: [
      { title: 'Google ADK — Agent Development Kit', url: 'https://google.github.io/adk-docs/' },
      { title: 'Gemini API — Function Calling & Agents', url: 'https://ai.google.dev/gemini-api/docs/function-calling' },
    ],
  },
  {
    id: 'trend-connectors-tool-calling',
    title: 'Conectores OAuth, Function Calling y Structured Outputs (JSON)',
    category: 'connectors',
    categoryLabel: 'Conectores',
    summary:
      'Uso de esquemas JSON estrictos y llamadas a herramientas (Function Calling) para que la IA ejecute acciones reales en APIs como GitHub, Firebase o Google Workspace.',
    whyItMatters:
      'Convierte a la IA de un simple chat de texto en un centro operativo capaz de leer repos, crear tareas y validar datos con respuestas predecibles.',
    howToApply:
      'Exige siempre responseMimeType: application/json en tus endpoints de Operion y separa lecturas rápidas de acciones de escritura.',
    difficulty: 'Intermedio',
    publishedAt: new Date().toISOString(),
    sources: [
      { title: 'Gemini Structured Outputs', url: 'https://ai.google.dev/gemini-api/docs/structured-output' },
    ],
  },
  {
    id: 'trend-new-models-context-caching',
    title: 'Modelos Flash / Reasoning y Context Caching para ahorrar tokens',
    category: 'models',
    categoryLabel: 'Modelos nuevos',
    summary:
      'Combinación de modelos rápidos (Flash) para tareas frecuentes con modelos de razonamiento profundo solo para arquitectura, más caché de contexto para repos grandes.',
    whyItMatters:
      'Permite mantener costos bajos y respuestas rápidas sin sacrificar calidad cuando se analiza un repositorio completo.',
    howToApply:
      'Usa modelos Flash + contexto JSON compacto para el día a día y activa lectura profunda o modelos Pro solo en refactors grandes.',
    difficulty: 'Básico',
    publishedAt: new Date().toISOString(),
    sources: [
      { title: 'Modelos Gemini y capacidades', url: 'https://ai.google.dev/gemini-api/docs/models' },
      { title: 'Context Caching en Gemini API', url: 'https://ai.google.dev/gemini-api/docs/caching' },
    ],
  },
];

function inferTrendCategory(text: string, fallback: Exclude<AITrendCategory, 'all'>): Exclude<AITrendCategory, 'all'> {
  const lower = text.toLowerCase();
  if (lower.includes('mcp') || lower.includes('model context protocol')) return 'mcp';
  if (lower.includes('skill') || lower.includes('prompt')) return 'skills';
  if (lower.includes('connector') || lower.includes('tool') || lower.includes('oauth') || lower.includes('plugin')) return 'connectors';
  if (lower.includes('gemini') || lower.includes('claude') || lower.includes('gpt') || lower.includes('llm') || lower.includes('model')) return 'models';
  if (lower.includes('agent') || lower.includes('agente') || lower.includes('swarm')) return 'agents';
  return fallback;
}

export async function searchAITrends(options?: {
  category?: AITrendCategory;
  query?: string;
}): Promise<{ items: AITrendItem[]; liveSourcesCount: number; searchedAt: string }> {
  const category = options?.category || 'all';
  const rawQuery = (options?.query || '').trim();

  const categorySearchTerms: Record<AITrendCategory, string> = {
    all: 'mcp OR "ai agent" OR "agent skills" OR llm',
    mcp: '"model context protocol" OR mcp-server',
    skills: '"agent skills" OR "SKILL.md" OR "claude skills"',
    agents: '"ai agents" OR "multi-agent" OR "coding agent"',
    connectors: '"ai connector" OR "function calling" OR "tool use" llm',
    models: 'gemini OR llm OR "reasoning model" OR "context caching"',
  };

  const ghQuery = rawQuery
    ? `${rawQuery} ai OR llm OR agent`
    : categorySearchTerms[category];
  const hnQuery = rawQuery || (category === 'all' ? 'MCP AI agents LLM' : category);

  const liveItems: AITrendItem[] = [];

  // 1. Búsqueda en vivo en GitHub (repositorios tendencia)
  try {
    const ghHeaders: Record<string, string> = {
      'User-Agent': 'OPERION-App-v2',
      Accept: 'application/vnd.github+json',
    };
    const token = process.env.GITHUB_TOKEN;
    if (token && !token.includes('tu_token')) {
      ghHeaders['Authorization'] = `Bearer ${token}`;
    }

    const ghRes = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(ghQuery)}&sort=updated&order=desc&per_page=6`,
      { signal: AbortSignal.timeout(6000), headers: ghHeaders }
    );
    if (ghRes.ok) {
      const ghData = await ghRes.json();
      const repos = Array.isArray(ghData.items) ? ghData.items : [];
      for (const r of repos.slice(0, 4)) {
        const cat = inferTrendCategory(
          `${r.name} ${r.description || ''}`,
          category === 'all' ? 'agents' : category
        );
        liveItems.push({
          id: `gh-trend-${r.id}`,
          title: `${r.name} — Tendencia GitHub`,
          category: cat,
          categoryLabel: TREND_CATEGORY_LABELS[cat],
          summary:
            r.description ||
            `Repositorio activo en tendencia relacionado con ${TREND_CATEGORY_LABELS[cat]} (${r.language || 'Open Source'}).`,
          whyItMatters: `Proyecto activo en GitHub con ${r.stargazers_count || 0} estrellas y actualizaciones recientes en el ecosistema IA.`,
          howToApply: `Explora su arquitectura y ejemplos para evaluar si puedes integrarlo como conector, skill o patrón en tus proyectos.`,
          difficulty: 'Intermedio',
          stars: r.stargazers_count || 0,
          publishedAt: r.updated_at || new Date().toISOString(),
          sources: [
            { title: `GitHub: ${r.full_name}`, url: r.html_url },
            ...(r.homepage ? [{ title: 'Sitio / Docs oficiales', url: r.homepage }] : []),
          ],
        });
      }
    }
  } catch {
    // fallback silencioso si GitHub limita tasa
  }

  // 2. Búsqueda en vivo en Hacker News (novedades recientes de la comunidad IA)
  try {
    const hnRes = await fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(hnQuery)}&tags=story&hitsPerPage=4`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (hnRes.ok) {
      const hnData = await hnRes.json();
      const hits = Array.isArray(hnData.hits) ? hnData.hits : [];
      for (const h of hits.slice(0, 3)) {
        if (!h.title) continue;
        const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
        const cat = inferTrendCategory(h.title, category === 'all' ? 'models' : category);
        liveItems.push({
          id: `hn-trend-${h.objectID}`,
          title: h.title,
          category: cat,
          categoryLabel: TREND_CATEGORY_LABELS[cat],
          summary: `Discusión y novedad destacada en la comunidad técnica sobre ${TREND_CATEGORY_LABELS[cat]} (${h.points || 0} votos).`,
          whyItMatters: 'Refleja herramientas y enfoques que desarrolladores están probando ahora mismo en producción.',
          howToApply: 'Genera la bibliografía para NotebookLM y valida si aplica a tu flujo de trabajo actual.',
          difficulty: 'Intermedio',
          publishedAt: h.created_at || new Date().toISOString(),
          sources: [
            { title: 'Artículo / Fuente original', url },
            {
              title: 'Debate técnico en Hacker News',
              url: `https://news.ycombinator.com/item?id=${h.objectID}`,
            },
          ],
        });
      }
    }
  } catch {
    // fallback silencioso
  }

  // Combinar guías base filtradas + tendencias en vivo
  const baseFiltered = CURATED_BASE_TRENDS.filter((item) => {
    const matchesCat = category === 'all' || item.category === category;
    const matchesQuery =
      !rawQuery ||
      `${item.title} ${item.summary} ${item.categoryLabel}`
        .toLowerCase()
        .includes(rawQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const combined = [...liveItems, ...baseFiltered];
  const uniqueById = Array.from(new Map(combined.map((i) => [i.id, i])).values());

  // Si hay GEMINI_API_KEY y una búsqueda personalizada, pedir a Gemini enriquecer una ficha exacta del tema
  const ai = getGeminiClient();
  if (ai && rawQuery) {
    try {
      const prompt = `Eres un curador experto en tendencias de IA. El usuario busca aprender sobre: "${rawQuery}".
Devuelve ÚNICAMENTE JSON válido con:
{
  "title": "título claro en español",
  "category": "mcp|skills|agents|connectors|models",
  "summary": "explicación clara en 2 frases",
  "whyItMatters": "por qué es tendencia y qué problema resuelve",
  "howToApply": "cómo aplicarlo de forma práctica en proyectos web o flujos con agentes",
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
        const cat: Exclude<AITrendCategory, 'all'> =
          parsed.category && parsed.category in TREND_CATEGORY_LABELS ? parsed.category : 'agents';
        uniqueById.unshift({
          id: `gemini-trend-${Date.now()}`,
          title: parsed.title || rawQuery,
          category: cat,
          categoryLabel: TREND_CATEGORY_LABELS[cat],
          summary: parsed.summary || `Guía curada por IA sobre ${rawQuery}.`,
          whyItMatters: parsed.whyItMatters || 'Tecnología relevante en el ecosistema actual de IA.',
          howToApply: parsed.howToApply || 'Intégralo paso a paso mediante pruebas en un proyecto piloto.',
          difficulty:
            parsed.difficulty === 'Básico' || parsed.difficulty === 'Avanzado'
              ? parsed.difficulty
              : 'Intermedio',
          publishedAt: new Date().toISOString(),
          sources: Array.isArray(parsed.sources) ? parsed.sources : [],
        });
      }
    } catch {
      // continuar con resultados obtenidos
    }
  }

  return {
    items: uniqueById.length > 0 ? uniqueById : CURATED_BASE_TRENDS,
    liveSourcesCount: liveItems.length,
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

export async function summarizeTrendInSpanish(trend: AITrendItem): Promise<{
  summaryEs: string;
  keyPointsEs: string[];
}> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `Resume y explica SIEMPRE EN ESPAÑOL CLARO (aunque el título o descripción original esté en inglés) esta novedad o herramienta de IA para alguien que quiere entender rápido qué es y si le sirve.
Devuelve ÚNICAMENTE JSON válido:
{
  "summaryEs": "párrafo claro en español (3 a 4 líneas) explicando qué es esta tecnología/tendencia en palabras simples",
  "keyPointsEs": ["punto clave 1 en español", "punto clave 2 en español", "punto clave 3 en español"]
}

TÍTULO: ${trend.title}
CATEGORÍA: ${trend.categoryLabel}
DESCRIPCIÓN ORIGINAL: ${trend.summary}
POR QUÉ IMPORTA: ${trend.whyItMatters}
CÓMO APLICARLO: ${trend.howToApply}`;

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
      // fallback en español
    }
  }

  // Fallback estructurado completamente en español
  const isGitHub = trend.id.startsWith('gh-trend-');
  const isHN = trend.id.startsWith('hn-trend-');

  const summaryEs = isGitHub
    ? `Este proyecto destacado en GitHub forma parte de la tendencia actual en ${trend.categoryLabel}. Sirve como referencia práctica para ver cómo se implementan herramientas reales de IA en código abierto (${trend.stars || 0} estrellas).`
    : isHN
    ? `Esta publicación en tendencia de la comunidad técnica aborda avances recientes en ${trend.categoryLabel}. Permite entender qué están adoptando y debatiendo hoy los equipos que construyen con IA.`
    : trend.summary;

  return {
    summaryEs,
    keyPointsEs: [
      `Categoría: ${trend.categoryLabel} (nivel ${trend.difficulty}).`,
      trend.whyItMatters,
      trend.howToApply,
    ],
  };
}


