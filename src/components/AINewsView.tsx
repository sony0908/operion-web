import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AITrendCategory, AITrendItem, QuizSession, StudyBundle } from '../types';

interface AINewsViewProps {
  masteryByTrend: Record<string, number>;
  onUpdateTrendMastery: (trendId: string, scorePct: number) => void;
  onNotify: (msg: string) => void;
}

const CATEGORIES: Array<{ id: AITrendCategory; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'mcp', label: 'MCP' },
  { id: 'skills', label: 'Skills' },
  { id: 'agents', label: 'Agentes' },
  { id: 'connectors', label: 'Conectores' },
  { id: 'models', label: 'Modelos nuevos' },
];

export const AINewsView: React.FC<AINewsViewProps> = ({
  masteryByTrend,
  onUpdateTrendMastery,
  onNotify,
}) => {
  const [category, setCategory] = useState<AITrendCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [trends, setTrends] = useState<AITrendItem[]>([]);
  const [liveCount, setLiveCount] = useState(0);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [searchStage, setSearchStage] = useState('');

  const [selectedTrend, setSelectedTrend] = useState<AITrendItem | null>(null);
  const [summariesByTrend, setSummariesByTrend] = useState<
    Record<string, { summaryEs: string; keyPointsEs: string[] }>
  >({});
  const [loadingSummary, setLoadingSummary] = useState(false);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const [studyBundle, setStudyBundle] = useState<StudyBundle | null>(null);
  const [loadingStudy, setLoadingStudy] = useState(false);

  const [quiz, setQuiz] = useState<QuizSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [evaluatingQuiz, setEvaluatingQuiz] = useState(false);

  const fetchSpanishSummary = async (trend: AITrendItem) => {
    if (summariesByTrend[trend.id]) return;
    setLoadingSummary(true);
    try {
      const res = await fetch('/api/v1/ai-trends/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trend }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setSummariesByTrend((prev) => ({ ...prev, [trend.id]: data.data }));
      }
    } catch {
      // mantiene resumen base
    } finally {
      setLoadingSummary(false);
    }
  };

  const runTrendSearch = async (cat: AITrendCategory = category, query: string = searchQuery) => {
    setLoadingTrends(true);
    setSearchStage('Buscando tendencias de IA en GitHub y comunidad técnica...');
    const timer = setTimeout(() => {
      setSearchStage('Organizando novedades en MCP, Skills, Agentes, Conectores y Modelos...');
    }, 800);

    try {
      const res = await fetch('/api/v1/ai-trends/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: cat, query: query.trim() }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const items: AITrendItem[] = data.data.items || [];
        setTrends(items);
        setLiveCount(data.data.liveSourcesCount || 0);
        if (items.length > 0) {
          const nextSelected =
            selectedTrend && items.some((i) => i.id === selectedTrend.id)
              ? selectedTrend
              : items[0];
          setSelectedTrend(nextSelected);
          fetchSpanishSummary(nextSelected);
        }
      } else {
        onNotify(data.error || 'No se pudieron cargar las tendencias de IA.');
      }
    } catch {
      onNotify('Error de red al buscar tendencias de IA.');
    } finally {
      clearTimeout(timer);
      setLoadingTrends(false);
    }
  };

  useEffect(() => {
    runTrendSearch('all', '');
  }, []);

  const handleSelectTrend = (trend: AITrendItem) => {
    setSelectedTrend(trend);
    setStudyBundle(null);
    setQuiz(null);
    setAnswers({});
    fetchSpanishSummary(trend);
    setTimeout(() => {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleGenerateStudy = async () => {
    if (!selectedTrend) return;
    setLoadingStudy(true);
    try {
      const res = await fetch('/api/v1/ai-trends/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trend: selectedTrend }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setStudyBundle(data.data);
        onNotify(`Guía y bibliografía listas para "${selectedTrend.title}".`);
      }
    } catch {
      onNotify('No se pudo preparar la guía de estudio.');
    } finally {
      setLoadingStudy(false);
    }
  };

  const handleDownloadNotebookLM = () => {
    if (!studyBundle) return;
    const blob = new Blob([studyBundle.notebookLmText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebooklm-ia-novedad-${studyBundle.projectId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Paquete descargado para NotebookLM.');
  };

  const handleCopyNotebookLM = async () => {
    if (!studyBundle) return;
    try {
      await navigator.clipboard.writeText(studyBundle.notebookLmText);
      onNotify('Guía copiada al portapapeles.');
    } catch {
      onNotify('No se pudo copiar automáticamente.');
    }
  };

  const handleGenerateQuiz = async () => {
    if (!selectedTrend) return;
    setLoadingQuiz(true);
    setAnswers({});
    try {
      const res = await fetch('/api/v1/ai-trends/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trend: selectedTrend,
          study_bundle: studyBundle,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setQuiz(data.data);
        onNotify('Prueba generada sobre esta tendencia de IA.');
      }
    } catch {
      onNotify('No se pudo generar la prueba.');
    } finally {
      setLoadingQuiz(false);
    }
  };

  const handleEvaluateQuiz = async () => {
    if (!selectedTrend || !quiz) return;
    setEvaluatingQuiz(true);
    try {
      const res = await fetch(`/api/v1/study/${selectedTrend.id}/quiz/evaluate`, {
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
        onUpdateTrendMastery(selectedTrend.id, data.data.scorePct);
        onNotify(`Evaluación completada: ${data.data.scorePct}% de dominio.`);
      }
    } catch {
      onNotify('Error al evaluar la prueba.');
    } finally {
      setEvaluatingQuiz(false);
    }
  };

  const answeredCount = quiz ? Object.keys(answers).length : 0;
  const currentMastery = selectedTrend ? masteryByTrend[selectedTrend.id] ?? 0 : 0;

  return (
    <section className="mx-auto max-w-[1230px] px-3.5 sm:px-10 py-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            PORTAL DE TENDENCIAS · MCP, SKILLS, AGENTES Y MODELOS
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0 flex items-center gap-2.5">
            <Compass className="w-7 h-7 text-[#13b8a6]" />
            IA Novedades
          </h1>
        </div>

        <button
          type="button"
          disabled={loadingTrends}
          onClick={() => runTrendSearch(category, searchQuery)}
          className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.22)] transition cursor-pointer"
        >
          {loadingTrends ? (
            <Loader2 className="w-4 h-4 operion-spinner" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          {loadingTrends ? 'Buscando tendencias...' : 'Actualizar tendencias'}
        </button>
      </div>

      {/* Buscador y filtros por categoría */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runTrendSearch(category, searchQuery);
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#8997a6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tendencia IA (ej. MCP server, skills, agentes, Gemini)..."
              className="w-full min-h-[40px] rounded-xl border border-[#dce4ea] bg-[#fafcfd] pl-9 pr-3 text-xs sm:text-sm text-[#172334] outline-[#13b8a6]"
            />
          </div>
          <button
            type="submit"
            disabled={loadingTrends}
            className="rounded-xl bg-[#101d2d] hover:bg-[#1b2f47] border border-[#243b55] px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Buscar
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    runTrendSearch(c.id, searchQuery);
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer border ${
                    active
                      ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                      : 'bg-[#f6f8fa] text-[#4c5b6e] border-[#e7ecf1] hover:border-[#b9e7e0]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          {liveCount > 0 && (
            <span className="text-[11px] font-semibold text-[#078e85]">
              {liveCount} hallazgos en vivo
            </span>
          )}
        </div>
      </div>

      {/* Loader de búsqueda */}
      {loadingTrends && (
        <div className="rounded-[14px] bg-[#f4fdfb] border border-[#b9e7e0] p-4 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
          <div>
            <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">{searchStage}</p>
            <p className="text-[11px] text-[#607083] m-0">
              Extrayendo novedades reales para que puedas estudiarlas y practicarlas.
            </p>
          </div>
        </div>
      )}

      {/* Lista de tendencias */}
      {!loadingTrends && trends.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trends.map((item) => {
            const isSelected = selectedTrend?.id === item.id;
            const mastery = masteryByTrend[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTrend(item)}
                className={`text-left rounded-[14px] p-4 border transition cursor-pointer flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'bg-[#f4fdfb] border-[#13b8a6] shadow-sm'
                    : 'bg-white border-[#e7ecf1] hover:border-[#b9e7e0]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#101d2d] text-[#55dacd]">
                      {item.categoryLabel}
                    </span>
                    <span className="text-[10px] font-bold text-[#8997a6]">
                      {typeof mastery === 'number' ? `Dominio ${mastery}%` : item.difficulty}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-[#172334] leading-snug m-0">
                    {item.title}
                  </h2>
                  <p className="text-xs text-[#607083] m-0 line-clamp-3">{item.summary}</p>
                </div>

                <div className="pt-2 border-t border-[#eef1f4] flex items-center justify-between text-[11px] font-bold text-[#078e85]">
                  <span>Estudiar y practicar</span>
                  <span>{item.sources.length} fuentes →</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Espacio de estudio de la tendencia seleccionada (estilo Aprendizaje) */}
      {selectedTrend && (
        <div ref={detailRef} className="space-y-5 scroll-mt-20">
          {/* Detalle + Resumen en español + Guía para NotebookLM */}
          <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
                  {selectedTrend.categoryLabel} · Tu dominio: {currentMastery}%
                </span>
                <h2 className="text-lg sm:text-xl font-bold text-[#172334] m-0">
                  {selectedTrend.title}
                </h2>
              </div>

              <button
                type="button"
                disabled={loadingStudy}
                onClick={handleGenerateStudy}
                className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
              >
                {loadingStudy ? (
                  <Loader2 className="w-4 h-4 operion-spinner" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {loadingStudy ? 'Preparando guía...' : 'Preparar guía para NotebookLM'}
              </button>
            </div>

            {/* Resumen en español al hacer clic en la tarjeta */}
            <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#078e85] m-0">
                  RESUMEN EN ESPAÑOL
                </p>
                {loadingSummary && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#078e85]">
                    <Loader2 className="w-3.5 h-3.5 operion-spinner" />
                    Resumiendo...
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm text-[#172334] leading-relaxed m-0">
                {summariesByTrend[selectedTrend.id]?.summaryEs || selectedTrend.summary}
              </p>

              {summariesByTrend[selectedTrend.id]?.keyPointsEs &&
                summariesByTrend[selectedTrend.id].keyPointsEs.length > 0 && (
                  <ul className="m-0 pl-4 space-y-1 text-xs text-[#3b4d61] pt-1">
                    {summariesByTrend[selectedTrend.id].keyPointsEs.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1 m-0">
                  POR QUÉ IMPORTA
                </p>
                <p className="text-xs text-[#3b4d61] m-0">{selectedTrend.whyItMatters}</p>
              </div>
              <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1 m-0">
                  CÓMO APLICARLO EN TUS PROYECTOS
                </p>
                <p className="text-xs text-[#3b4d61] m-0">{selectedTrend.howToApply}</p>
              </div>
            </div>

            {selectedTrend.sources.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedTrend.sources.map((src, idx) => (
                  <a
                    key={idx}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] px-3 py-1.5 text-xs font-bold text-[#078e85] no-underline hover:bg-[#e3f7f3]"
                  >
                    {src.title}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}

            {studyBundle && !loadingStudy && (
              <div className="pt-3 border-t border-[#eef1f4] space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadNotebookLM}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#101d2d] hover:bg-[#1b2f47] border border-[#243b55] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#55dacd]" />
                    Descargar paquete (.txt) para NotebookLM
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyNotebookLM}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] text-[#078e85] px-3.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar guía
                  </button>
                  <a
                    href="https://notebooklm.google.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4ea] bg-white text-[#172334] px-3.5 py-2 text-xs font-bold no-underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#13b8a6]" />
                    Abrir NotebookLM
                  </a>
                </div>

                <div className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-4 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                    RUTA DE ESTUDIO
                  </p>
                  <ul className="m-0 pl-4 space-y-1 text-xs text-[#3b4d61]">
                    {studyBundle.learningPath.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* Prueba interactiva sobre la tendencia */}
          <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#91a0b0] m-0">
                  EVALUACIÓN DE COMPRENSIÓN
                </p>
                <h2 className="text-lg font-bold text-[#172334] mt-0.5 m-0">
                  Prueba sobre {selectedTrend.categoryLabel}
                </h2>
              </div>

              <button
                type="button"
                disabled={loadingQuiz}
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

            {loadingQuiz && (
              <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
                <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">
                  Creando preguntas sobre {selectedTrend.title}...
                </p>
              </div>
            )}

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

                          let style =
                            'bg-white border-[#dce4ea] text-[#3b4d61] hover:border-[#13b8a6]';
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
                              {isRight && (
                                <CheckCircle2 className="w-4 h-4 text-[#13b8a6] shrink-0" />
                              )}
                              {isWrongSelected && (
                                <XCircle className="w-4 h-4 text-[#f43f5e] shrink-0" />
                              )}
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
                      {evaluatingQuiz ? 'Evaluando...' : 'Evaluar mis respuestas'}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4 space-y-1.5">
                    <strong className="text-sm text-[#078e85] block">
                      Resultado: {quiz.evaluation.correctCount}/{quiz.evaluation.totalQuestions} (
                      {quiz.evaluation.scorePct}%)
                    </strong>
                    <p className="text-xs text-[#3b4d61] m-0">{quiz.evaluation.feedback}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
