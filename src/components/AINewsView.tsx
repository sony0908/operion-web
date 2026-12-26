import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  BookmarkCheck,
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
  X,
  XCircle,
} from 'lucide-react';
import type {
  AITrendCategory,
  AITrendItem,
  QuizSession,
  StudyBundle,
  UserSetupProfile,
} from '../types';

interface AINewsViewProps {
  savedTrends: AITrendItem[];
  dismissedIds: string[];
  userSetup: UserSetupProfile;
  onOpenSettings: () => void;
  onToggleSaveTrend: (trend: AITrendItem) => void;
  onDismissTrend: (trend: AITrendItem) => void;
  masteryByTrend: Record<string, number>;
  onUpdateTrendMastery: (trendId: string, scorePct: number) => void;
  onNotify: (msg: string) => void;
}

export const AINewsView: React.FC<AINewsViewProps> = ({
  savedTrends,
  dismissedIds,
  userSetup,
  onOpenSettings,
  onToggleSaveTrend,
  onDismissTrend,
  masteryByTrend,
  onUpdateTrendMastery,
  onNotify,
}) => {
  const [category, setCategory] = useState<AITrendCategory>('all');
  const [setupFocus, setSetupFocus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [trends, setTrends] = useState<AITrendItem[]>([]);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [searchStage, setSearchStage] = useState('');
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const [selectedTrend, setSelectedTrend] = useState<AITrendItem | null>(null);
  const [summariesByTrend, setSummariesByTrend] = useState<
    Record<string, { summaryEs: string; keyPointsEs: string[] }>
  >({});
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [studyBundle, setStudyBundle] = useState<StudyBundle | null>(null);
  const [loadingStudy, setLoadingStudy] = useState(false);

  const [quiz, setQuiz] = useState<QuizSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [evaluatingQuiz, setEvaluatingQuiz] = useState(false);

  const isTrendSaved = (id: string) => savedTrends.some((t) => t.id === id);

  const handleToggleSave = (trend: AITrendItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    onToggleSaveTrend(trend);
  };

  const handleDismissTrend = (trend: AITrendItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    onDismissTrend(trend);
    setTrends((prev) => prev.filter((t) => t.id !== trend.id));
    if (selectedTrend?.id === trend.id) {
      setSelectedTrend(null);
    }
  };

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

  const runTrendSearch = useCallback(
    async (
      cat: AITrendCategory = category,
      query: string = searchQuery,
      targetPage = 1,
      append = false,
      focusOverride?: string
    ) => {
      if (cat === 'saved') {
        return;
      }

      const activeFocus = focusOverride ?? setupFocus;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingTrends(true);
        setPage(1);
        setHasMore(true);
        setSearchStage(
          cat === 'recommended'
            ? 'Buscando plugins, skills y mejoras para tu PC, plataformas y proyectos...'
            : 'Buscando repositorios emergentes y más votados de IA en GitHub...'
        );
      }

      const timer = append
        ? null
        : setTimeout(() => {
            setSearchStage(
              cat === 'recommended'
                ? 'Cruzando novedades con tu hardware, suscripciones y proyectos activos...'
                : 'Filtrando tendencias reales de los últimos 30 días en Hacker News (>50 votos)...'
            );
          }, 800);

      try {
        const res = await fetch('/api/v1/ai-trends/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: cat,
            query: query.trim(),
            page: targetPage,
            ...(cat === 'recommended' ? { userSetup, setupFocus: activeFocus } : {}),
          }),
        });
        const data = await res.json();
        if (data.success && data.data) {
          const incoming: AITrendItem[] = data.data.items || [];
          setPage(targetPage);
          setHasMore(Boolean(data.data.hasMore) && incoming.length > 0);
          if (append) {
            setTrends((prev) => {
              const seen = new Set(prev.map((i) => i.id));
              const fresh = incoming.filter((i) => !seen.has(i.id));
              return [...prev, ...fresh];
            });
          } else {
            setTrends(incoming);
          }
        } else {
          if (!append) onNotify(data.error || 'No se pudieron cargar las tendencias de IA.');
          setHasMore(false);
        }
      } catch {
        if (!append) onNotify('Error de red al buscar tendencias de IA.');
      } finally {
        if (timer) clearTimeout(timer);
        setLoadingTrends(false);
        setLoadingMore(false);
      }
    },
    [category, searchQuery, userSetup, setupFocus, onNotify]
  );

  useEffect(() => {
    runTrendSearch('all', '', 1, false);
  }, []);

  const handleSelectTrend = (trend: AITrendItem) => {
    setSelectedTrend(trend);
    setStudyBundle(null);
    setQuiz(null);
    setAnswers({});
    fetchSpanishSummary(trend);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

  const displayedTrends =
    category === 'saved'
      ? savedTrends
      : trends.filter((t) => !isTrendSaved(t.id) && !dismissedIds.includes(t.id));

  // Scroll infinito: al bajar por novedades, cargar automáticamente la siguiente página
  useEffect(() => {
    if (category === 'saved' || selectedTrend || !hasMore || loadingTrends || loadingMore) {
      return;
    }
    const target = loadMoreRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          runTrendSearch(category, searchQuery, page + 1, true);
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [category, selectedTrend, hasMore, loadingTrends, loadingMore, page, searchQuery, runTrendSearch]);

  const answeredCount = quiz ? Object.keys(answers).length : 0;
  const currentMastery = selectedTrend ? masteryByTrend[selectedTrend.id] ?? 0 : 0;

  const filterTabs: Array<{ id: AITrendCategory; label: string }> = [
    { id: 'all', label: 'Todas' },
    { id: 'recommended', label: '✨ Para mí' },
    { id: 'rising', label: 'Emergentes' },
    { id: 'github', label: 'GitHub Top' },
    { id: 'community', label: 'Comunidad HN' },
    { id: 'saved', label: `Guardadas (${savedTrends.length})` },
  ];

  // Vista dedicada al abrir una tarjeta (como una pestaña limpia sin mandar al final)
  if (selectedTrend) {
    return (
      <section className="mx-auto max-w-[1000px] px-3.5 sm:px-8 py-5 sm:py-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedTrend(null)}
            className="inline-flex items-center gap-2 rounded-[9px] border border-[#dce4ea] bg-white hover:bg-[#f6f8fa] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#172334] transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#13b8a6]" />
            Volver a IA Novedades
          </button>

          <button
            type="button"
            onClick={() => handleToggleSave(selectedTrend)}
            className={`inline-flex items-center gap-1.5 rounded-[9px] border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              isTrendSaved(selectedTrend.id)
                ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                : 'bg-white text-[#172334] border-[#dce4ea] hover:border-[#13b8a6]'
            }`}
          >
            {isTrendSaved(selectedTrend.id) ? (
              <BookmarkCheck className="w-4 h-4" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
            {isTrendSaved(selectedTrend.id) ? 'Guardada' : 'Guardar'}
          </button>
        </div>

        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
                  {selectedTrend.categoryLabel} · {selectedTrend.signalLabel}
                </span>
                {currentMastery > 0 && (
                  <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#101d2d] text-[#55dacd]">
                    Tu dominio: {currentMastery}%
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#172334] m-0">
                {selectedTrend.title}
              </h1>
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

          {/* Resumen en español */}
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

            <p className="text-xs sm:text-sm text-[#172334] leading-relaxed m-0 whitespace-pre-line">
              {summariesByTrend[selectedTrend.id]?.summaryEs || selectedTrend.summary}
            </p>

            {summariesByTrend[selectedTrend.id]?.keyPointsEs &&
              summariesByTrend[selectedTrend.id].keyPointsEs.length > 0 && (
                <ul className="m-0 pl-5 list-disc space-y-1.5 text-xs text-[#3b4d61] pt-1.5 leading-relaxed">
                  {summariesByTrend[selectedTrend.id].keyPointsEs.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1 m-0">
                POR QUÉ ES TENDENCIA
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
                <ul className="m-0 pl-4 list-disc space-y-1 text-xs text-[#3b4d61]">
                  {studyBundle.learningPath.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>

              {studyBundle.bibliography.length > 0 && (
                <div className="rounded-xl border border-[#e7ecf1] bg-[#fafcfd] p-4 space-y-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                    BIBLIOGRAFÍA INCLUIDA PARA NOTEBOOKLM ({studyBundle.bibliography.length} FUENTES)
                  </p>
                  <div className="space-y-2">
                    {studyBundle.bibliography.map((item, idx) => (
                      <div
                        key={`${item.url || item.title}-${idx}`}
                        className="rounded-lg border border-[#e7ecf1] bg-white p-3 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-[#172334] m-0 leading-snug">
                            {item.title}
                          </p>
                          {item.url && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#078e85] hover:underline shrink-0 no-underline"
                            >
                              Abrir
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-[11px] text-[#556577] m-0 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Prueba interactiva sobre la tendencia */}
        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#91a0b0] m-0">
                EVALUACIÓN DE COMPRENSIÓN
              </p>
              <h2 className="text-lg font-bold text-[#172334] mt-0.5 m-0">
                Prueba sobre esta tendencia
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
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1230px] px-3.5 sm:px-10 py-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            RADAR DE TENDENCIAS REALES EN IA Y HERRAMIENTAS
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0 flex items-center gap-2.5">
            <Compass className="w-7 h-7 text-[#13b8a6]" />
            IA Novedades
          </h1>
        </div>

        <button
          type="button"
          disabled={loadingTrends}
          onClick={() => {
            const targetCat = category === 'saved' ? 'all' : category;
            if (category === 'saved') setCategory('all');
            runTrendSearch(targetCat, searchQuery);
          }}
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

      {/* Buscador libre + filtros reales (sin palabras clave fijas sesgadas) */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const targetCat = category === 'saved' ? 'all' : category;
            if (category === 'saved') setCategory('all');
            runTrendSearch(targetCat, searchQuery);
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#8997a6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar un tema puntual de IA (o déjalo vacío para ver tendencias generales)..."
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

        <div className="flex flex-wrap gap-1.5">
          {filterTabs.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategory(c.id);
                  if (c.id !== 'saved') {
                    runTrendSearch(c.id, searchQuery);
                  }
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

        {category === 'recommended' && (
          <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[#078e85] m-0 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Enfocar búsqueda en un proyecto, plataforma o tu PC
                </p>
                <p className="text-[11px] text-[#4c5b6e] m-0">
                  {userSetup.pc.gpu || userSetup.pc.cpu
                    ? `PC: ${[userSetup.pc.cpu, userSetup.pc.gpu, userSetup.pc.ram].filter(Boolean).join(' · ')} · `
                    : 'PC sin completar · '}
                  {userSetup.platforms.length} plataformas · {userSetup.projects.length} proyectos
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg border border-[#b9e7e0] bg-white hover:bg-[#e6f8f4] px-3 py-1.5 text-[11px] font-bold text-[#078e85] transition cursor-pointer"
              >
                Editar mi PC y plataformas
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#d6f1ec]">
              <button
                type="button"
                onClick={() => {
                  setSetupFocus('all');
                  runTrendSearch('recommended', searchQuery, 1, false, 'all');
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                  setupFocus === 'all'
                    ? 'bg-[#13b8a6] text-white border-[#13b8a6]'
                    : 'bg-white text-[#4c5b6e] border-[#dce4ea] hover:border-[#13b8a6]'
                }`}
              >
                Todo mi setup
              </button>

              {(userSetup.pc.gpu || userSetup.pc.cpu || userSetup.pc.ram) && (
                <button
                  type="button"
                  onClick={() => {
                    setSetupFocus('pc');
                    runTrendSearch('recommended', searchQuery, 1, false, 'pc');
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                    setupFocus === 'pc'
                      ? 'bg-[#13b8a6] text-white border-[#13b8a6]'
                      : 'bg-white text-[#4c5b6e] border-[#dce4ea] hover:border-[#13b8a6]'
                  }`}
                >
                  💻 Mi PC
                </button>
              )}

              {userSetup.projects.map((proj) => {
                const key = `project:${proj.id}`;
                const active = setupFocus === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSetupFocus(key);
                      runTrendSearch('recommended', searchQuery, 1, false, key);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-[#13b8a6] text-white border-[#13b8a6]'
                        : 'bg-white text-[#4c5b6e] border-[#dce4ea] hover:border-[#13b8a6]'
                    }`}
                  >
                    📁 {proj.name}
                  </button>
                );
              })}

              {userSetup.platforms.map((plat) => {
                const key = `platform:${plat}`;
                const active = setupFocus === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSetupFocus(key);
                      runTrendSearch('recommended', searchQuery, 1, false, key);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-[#13b8a6] text-white border-[#13b8a6]'
                        : 'bg-white text-[#4c5b6e] border-[#dce4ea] hover:border-[#13b8a6]'
                    }`}
                  >
                    ⚡ {plat}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Loader de búsqueda */}
      {loadingTrends && (
        <div className="rounded-[14px] bg-[#f4fdfb] border border-[#b9e7e0] p-4 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#13b8a6] operion-spinner shrink-0" />
          <div>
            <p className="text-xs sm:text-sm font-bold text-[#078e85] m-0">{searchStage}</p>
            <p className="text-[11px] text-[#607083] m-0">
              Ordenando por tracción real (estrellas recientes en GitHub y votos en Hacker News).
            </p>
          </div>
        </div>
      )}

      {/* Estado vacío en Guardadas o sin resultados */}
      {!loadingTrends && displayedTrends.length === 0 && (
        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-8 text-center space-y-2">
          <p className="text-sm font-bold text-[#172334] m-0">
            {category === 'saved'
              ? 'Todavía no has guardado ninguna tarjeta.'
              : 'No se encontraron tendencias con ese filtro.'}
          </p>
          <p className="text-xs text-[#6f7f90] m-0">
            {category === 'saved'
              ? 'Toca el botón de marcador en cualquier tarjeta para guardarla e investigarla después.'
              : 'Prueba actualizar tendencias o limpiar el buscador.'}
          </p>
        </div>
      )}

      {/* Lista de tarjetas de tendencia */}
      {!loadingTrends && displayedTrends.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedTrends.map((item) => {
            const saved = isTrendSaved(item.id);
            const mastery = masteryByTrend[item.id];
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectTrend(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleSelectTrend(item);
                }}
                className="text-left rounded-[14px] p-4 border bg-white border-[#e7ecf1] hover:border-[#13b8a6] transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#101d2d] text-[#55dacd]">
                        {item.categoryLabel}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85] truncate">
                        {item.signalLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleToggleSave(item, e)}
                        aria-label={saved ? 'Quitar de guardadas' : 'Guardar tarjeta'}
                        title={saved ? 'Guardada' : 'Guardar para investigar'}
                        className={`w-8 h-8 rounded-lg grid place-items-center border transition cursor-pointer ${
                          saved
                            ? 'bg-[#13b8a6] text-white border-[#13b8a6]'
                            : 'bg-[#f6f8fa] text-[#607083] border-[#e7ecf1] hover:border-[#13b8a6]'
                        }`}
                      >
                        {saved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>

                      {category !== 'saved' && (
                        <button
                          type="button"
                          onClick={(e) => handleDismissTrend(item, e)}
                          aria-label="Descartar tarjeta"
                          title="No me interesa (sacar de novedades)"
                          className="w-8 h-8 rounded-lg grid place-items-center border bg-[#f6f8fa] text-[#8997a6] border-[#e7ecf1] hover:border-[#e57373] hover:text-[#d94848] hover:bg-[#fff5f5] transition cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h2 className="text-sm font-bold text-[#172334] leading-snug m-0">
                    {item.title}
                  </h2>
                  <p className="text-xs text-[#607083] m-0 line-clamp-3">{item.summary}</p>
                </div>

                <div className="pt-2 border-t border-[#eef1f4] flex items-center justify-between gap-2 text-[11px] font-bold text-[#078e85]">
                  <span>{typeof mastery === 'number' ? `Dominio ${mastery}%` : 'Abrir ficha en español'}</span>
                  {item.sources[0]?.url ? (
                    <a
                      href={item.sources[0].url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-md bg-[#e6f8f4] hover:bg-[#d2f3eb] px-2 py-0.5 text-[11px] font-bold text-[#078e85] no-underline"
                    >
                      Ver fuente
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span>{item.sources.length} fuentes →</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Centinela de scroll infinito + loader para cargar más novedades al bajar */}
      {category !== 'saved' && !loadingTrends && (hasMore || loadingMore) && (
        <div ref={loadMoreRef} className="py-4 flex flex-col items-center justify-center gap-2">
          {loadingMore ? (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f4fdfb] border border-[#b9e7e0] px-4 py-2 text-xs font-bold text-[#078e85]">
              <Loader2 className="w-4 h-4 operion-spinner" />
              Cargando más novedades...
            </div>
          ) : (
            <button
              type="button"
              onClick={() => runTrendSearch(category, searchQuery, page + 1, true)}
              className="inline-flex items-center gap-2 rounded-full border border-[#dce4ea] bg-white hover:border-[#13b8a6] px-4 py-2 text-xs font-bold text-[#172334] transition cursor-pointer"
            >
              Cargar más novedades
            </button>
          )}
        </div>
      )}
    </section>
  );
};
