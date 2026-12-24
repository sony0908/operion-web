import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { Project, QuizSession, StudyBundle } from '../types';

interface UserStudyViewProps {
  projects: Project[];
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
  masteryByProject: Record<string, number>;
  onUpdateMastery: (projectId: string, scorePct: number) => void;
  onNotify: (msg: string) => void;
}

export const UserStudyView: React.FC<UserStudyViewProps> = ({
  projects,
  selectedProjectId,
  onSelectProject,
  masteryByProject,
  onUpdateMastery,
  onNotify,
}) => {
  const [studyBundle, setStudyBundle] = useState<StudyBundle | null>(null);
  const [loadingBib, setLoadingBib] = useState(false);
  const [bibStage, setBibStage] = useState('');

  const [quiz, setQuiz] = useState<QuizSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [evaluatingQuiz, setEvaluatingQuiz] = useState(false);

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const currentMastery = activeProject ? masteryByProject[activeProject.id] ?? 0 : 0;

  const handleGenerateBibliography = async () => {
    if (!activeProject) return;
    setLoadingBib(true);
    setBibStage('Leyendo estructura y archivos del repositorio en GitHub...');
    const timer = setTimeout(() => {
      setBibStage('Recopilando bibliografía oficial y preparando paquete para NotebookLM...');
    }, 900);

    try {
      const res = await fetch(`/api/v1/study/${activeProject.id}/bibliography`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_ref: activeProject.repo_ref || `sony0908/${activeProject.slug}`,
          project_name: activeProject.name,
          project_purpose: activeProject.purpose,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setStudyBundle(data.data);
        onNotify(`Bibliografía completa lista para ${activeProject.name}.`);
      } else {
        onNotify(data.error || 'No se pudo generar la bibliografía.');
      }
    } catch {
      onNotify('Error de red al preparar la bibliografía.');
    } finally {
      clearTimeout(timer);
      setLoadingBib(false);
    }
  };

  const handleDownloadForNotebookLM = () => {
    if (!studyBundle) return;
    const blob = new Blob([studyBundle.notebookLmText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebooklm-bibliografia-${studyBundle.projectName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Paquete bibliográfico descargado para subir a NotebookLM.');
  };

  const handleCopyForNotebookLM = async () => {
    if (!studyBundle) return;
    try {
      await navigator.clipboard.writeText(studyBundle.notebookLmText);
      onNotify('Bibliografía copiada al portapapeles para pegar en NotebookLM.');
    } catch {
      onNotify('No se pudo copiar automáticamente.');
    }
  };

  const handleGenerateQuiz = async () => {
    if (!activeProject) return;
    setLoadingQuiz(true);
    setAnswers({});
    try {
      const res = await fetch(`/api/v1/study/${activeProject.id}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_name: activeProject.name,
          project_purpose: activeProject.purpose,
          study_bundle: studyBundle?.projectId === activeProject.id ? studyBundle : null,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setQuiz(data.data);
        onNotify('Prueba de comprensión generada.');
      }
    } catch {
      onNotify('No se pudo generar la prueba.');
    } finally {
      setLoadingQuiz(false);
    }
  };

  const handleEvaluateQuiz = async () => {
    if (!activeProject || !quiz) return;
    setEvaluatingQuiz(true);
    try {
      const res = await fetch(`/api/v1/study/${activeProject.id}/quiz/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: quiz.questions,
          answers,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setQuiz((prev) => (prev ? { ...prev, evaluation: data.data } : null));
        onUpdateMastery(activeProject.id, data.data.scorePct);
        onNotify(`Evaluación completada: ${data.data.scorePct}% de dominio.`);
      }
    } catch {
      onNotify('Error al evaluar la prueba.');
    } finally {
      setEvaluatingQuiz(false);
    }
  };

  const answeredCount = quiz ? Object.keys(answers).length : 0;

  return (
    <section className="mx-auto max-w-[1230px] px-5 sm:px-10 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            TU DOMINIO DE PROYECTOS · NOTEBOOKLM
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0 flex items-center gap-2.5">
            <BookOpen className="w-7 h-7 text-[#13b8a6]" />
            Aprendizaje
          </h1>
        </div>

        <a
          href="https://notebooklm.google.com/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white hover:bg-[#f6f8fa] px-3.5 py-2 text-xs font-bold text-[#172334] no-underline"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#13b8a6]" />
          Abrir NotebookLM
        </a>
      </div>

      {/* Selector de proyecto + barra de dominio personal */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6]">
            ELIGE EL REPOSITORIO O PROYECTO A ESTUDIAR
          </span>
          {activeProject && (
            <span className="text-xs font-bold text-[#078e85]">
              Tu dominio actual: {currentMastery}%
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {projects.map((p) => {
            const active = activeProject?.id === p.id;
            const score = masteryByProject[p.id];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectProject(p.id);
                  setStudyBundle(null);
                  setQuiz(null);
                  setAnswers({});
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer border inline-flex items-center gap-2 ${
                  active
                    ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                    : 'bg-[#f6f8fa] text-[#4c5b6e] border-[#e7ecf1] hover:border-[#b9e7e0]'
                }`}
              >
                <span>{p.name}</span>
                {typeof score === 'number' && (
                  <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px]">
                    {score}%
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="h-2 rounded-full bg-[#ebeff3] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#15c5b3] to-[#078e85] transition-all duration-500"
            style={{ width: `${currentMastery}%` }}
          />
        </div>
      </div>

      {/* Bloque 1: Bibliografía para NotebookLM */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#91a0b0] m-0">
              BIBLIOGRAFÍA COMPLETA DEL REPOSITORIO
            </p>
            <h2 className="text-lg font-bold text-[#172334] mt-0.5 m-0">
              Fuentes para estudiar {activeProject?.name || 'tu proyecto'} en NotebookLM
            </h2>
          </div>

          <button
            type="button"
            disabled={!activeProject || loadingBib}
            onClick={handleGenerateBibliography}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.22)] transition cursor-pointer"
          >
            {loadingBib ? (
              <Loader2 className="w-4 h-4 operion-spinner" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {loadingBib ? 'Preparando bibliografía...' : 'Generar bibliografía para NotebookLM'}
          </button>
        </div>

        {/* Loader con spinner */}
        {loadingBib && (
          <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">{bibStage}</p>
              <p className="text-[11px] text-[#607083] m-0">
                Analizando dependencias, arquitectura y documentación oficial recomendada.
              </p>
            </div>
          </div>
        )}

        {studyBundle && !loadingBib && (
          <div className="space-y-5">
            <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-4 space-y-2">
              <p className="text-xs text-[#3b4d61] m-0">{studyBundle.overview}</p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadForNotebookLM}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#101d2d] hover:bg-[#1b2f47] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#55dacd]" />
                  Descargar paquete (.txt) para NotebookLM
                </button>
                <button
                  type="button"
                  onClick={handleCopyForNotebookLM}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] text-[#078e85] hover:bg-[#e3f7f3] px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar texto de fuentes
                </button>
              </div>
            </div>

            {/* Ruta de estudio + Conceptos */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#e7ecf1] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-2 m-0">
                  RUTA RECOMENDADA
                </p>
                <ul className="m-0 pl-4 space-y-1.5 text-xs text-[#3b4d61]">
                  {studyBundle.learningPath.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#e7ecf1] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-2 m-0">
                  CONCEPTOS CLAVE
                </p>
                <div className="space-y-2">
                  {studyBundle.keyConcepts.map((c, i) => (
                    <div key={i} className="text-xs">
                      <strong className="text-[#172334]">{c.term}:</strong>{' '}
                      <span className="text-[#607083]">{c.explanation}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Lista de bibliografía */}
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                FUENTES Y BIBLIOGRAFÍA ({studyBundle.bibliography.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {studyBundle.bibliography.map((src, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#172334] m-0">{src.title}</h3>
                      <span className="shrink-0 text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
                        {src.type === 'repo_file' ? 'Repo' : 'Docs'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#607083] m-0">{src.reason}</p>
                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#078e85] hover:underline"
                      >
                        Abrir fuente <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bloque 2: Pruebas interactivas de tu aprendizaje */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#91a0b0] m-0">
              EVALUACIÓN DE COMPRENSIÓN
            </p>
            <h2 className="text-lg font-bold text-[#172334] mt-0.5 m-0">
              Pruebas sobre {activeProject?.name || 'el proyecto'}
            </h2>
          </div>

          <button
            type="button"
            disabled={!activeProject || loadingQuiz}
            onClick={handleGenerateQuiz}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[#101d2d] hover:bg-[#1b2f47] border border-[#243b55] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
          >
            {loadingQuiz ? (
              <Loader2 className="w-4 h-4 operion-spinner text-[#55dacd]" />
            ) : (
              <ClipboardCheck className="w-4 h-4 text-[#55dacd]" />
            )}
            {loadingQuiz ? 'Generando prueba...' : quiz ? 'Nueva prueba' : 'Generar prueba'}
          </button>
        </div>

        {/* Loader generando prueba */}
        {loadingQuiz && (
          <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
            <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">
              Creando preguntas técnicas personalizadas sobre {activeProject?.name}...
            </p>
          </div>
        )}

        {/* Preguntas */}
        {quiz && !loadingQuiz && (
          <div className="space-y-4">
            {quiz.questions.map((q, qIdx) => {
              const evalItem = quiz.evaluation?.results.find((r) => r.questionId === q.id);
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-4 space-y-3"
                >
                  <div className="flex flex-col items-start gap-2">
                    <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
                      {q.relatedTopic}
                    </span>
                    <p className="w-full text-sm sm:text-[15px] font-bold leading-snug text-[#172334] m-0">
                      {qIdx + 1}. {q.question}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {q.options.map((opt, optIdx) => {
                      const selected = answers[q.id] === optIdx;
                      const isRight = evalItem && optIdx === q.correctIndex;
                      const isWrongSelected = evalItem && selected && !evalItem.isCorrect;

                      let style = 'bg-white border-[#dce4ea] text-[#3b4d61] hover:border-[#13b8a6]';
                      if (isRight) {
                        style = 'bg-[#e6f8f4] border-[#13b8a6] text-[#07685f] font-bold';
                      } else if (isWrongSelected) {
                        style = 'bg-[#fff1f2] border-[#f43f5e] text-[#9f1239] font-bold';
                      } else if (selected) {
                        style = 'bg-[#f4fdfb] border-[#13b8a6] text-[#078e85] font-bold';
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={Boolean(quiz.evaluation)}
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          className={`text-left rounded-lg border px-3.5 py-2.5 text-xs transition cursor-pointer flex items-center justify-between gap-2 ${style}`}
                        >
                          <span>{opt}</span>
                          {isRight && <CheckCircle2 className="w-4 h-4 text-[#13b8a6] shrink-0" />}
                          {isWrongSelected && <XCircle className="w-4 h-4 text-[#f43f5e] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {evalItem && (
                    <p className="text-xs text-[#435468] bg-white border border-[#e7ecf1] rounded-lg p-3 m-0">
                      <strong>Explicación:</strong> {evalItem.explanation}
                    </p>
                  )}
                </div>
              );
            })}

            {!quiz.evaluation ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-[#7e8b9d]">
                  Respondidas: <strong>{answeredCount}</strong> de {quiz.questions.length}
                </span>
                <button
                  type="button"
                  disabled={evaluatingQuiz || answeredCount < quiz.questions.length}
                  onClick={handleEvaluateQuiz}
                  className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-50 px-5 py-2.5 text-xs sm:text-sm font-bold text-white cursor-pointer"
                >
                  {evaluatingQuiz ? (
                    <Loader2 className="w-4 h-4 operion-spinner" />
                  ) : (
                    <Award className="w-4 h-4" />
                  )}
                  {evaluatingQuiz ? 'Evaluando tus respuestas...' : 'Evaluar mis respuestas'}
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#078e85]">
                    Resultado: {quiz.evaluation.correctCount}/{quiz.evaluation.totalQuestions} (
                    {quiz.evaluation.scorePct}%)
                  </strong>
                  <span className="text-xs font-bold text-[#078e85]">Dominio actualizado</span>
                </div>
                <p className="text-xs text-[#3b4d61] m-0">{quiz.evaluation.feedback}</p>
                {quiz.evaluation.topicsToReview.length > 0 && (
                  <p className="text-xs text-[#607083] m-0">
                    <strong>Temas a repasar en NotebookLM:</strong>{' '}
                    {quiz.evaluation.topicsToReview.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
