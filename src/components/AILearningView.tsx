import React, { useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { AILearningProfile, GeneratedSkillDraft, LearningArea } from '../types';

interface AILearningViewProps {
  profile: AILearningProfile | null;
  analyzing: boolean;
  analyzeStage: string;
  onRunAnalysis: () => Promise<void>;
  onTogglePattern: (areaId: string, patternId: string) => void;
  onSkillGenerated: (areaId: string, draft: GeneratedSkillDraft) => void;
  onNotify: (msg: string) => void;
}

export const AILearningView: React.FC<AILearningViewProps> = ({
  profile,
  analyzing,
  analyzeStage,
  onRunAnalysis,
  onTogglePattern,
  onSkillGenerated,
  onNotify,
}) => {
  const [generatingAreaId, setGeneratingAreaId] = useState<string | null>(null);
  const [activeSkillModal, setActiveSkillModal] = useState<GeneratedSkillDraft | null>(null);

  const handleGenerateSkill = async (area: LearningArea) => {
    if (!profile) return;
    setGeneratingAreaId(area.id);
    try {
      const res = await fetch('/api/v1/ai-learning/generate-skill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ area, profile }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        onSkillGenerated(area.id, data.data);
        setActiveSkillModal(data.data);
        onNotify(`Skill e informe de capacidades generados para "${area.name}".`);
      } else {
        onNotify(data.error || 'No se pudo generar la skill.');
      }
    } catch {
      onNotify('Error de conexión al generar la skill personalizada.');
    } finally {
      setGeneratingAreaId(null);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copiado al portapapeles.`);
    } catch {
      onNotify('No se pudo copiar automáticamente.');
    }
  };

  const handleDownloadNotebookReport = (draft: GeneratedSkillDraft) => {
    const blob = new Blob([draft.notebookLmReport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `informe-capacidades-${draft.name}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Informe descargado listo para subir a NotebookLM.');
  };

  const autonomy = profile?.overallAutonomyPct ?? 0;
  const readyAreasCount = profile ? profile.areas.filter((a) => a.readyForSkill).length : 0;
  const circumference = 2 * Math.PI * 44;
  const strokeOffset = circumference - (autonomy / 100) * circumference;

  return (
    <section className="mx-auto max-w-[1230px] px-5 sm:px-10 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            AUTONOMÍA Y CREACIÓN DE SKILLS PERSONALIZADAS
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0">
            IA Aprendizaje
          </h1>
        </div>

        <button
          type="button"
          disabled={analyzing}
          onClick={onRunAnalysis}
          className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.25)] transition cursor-pointer"
        >
          {analyzing ? (
            <Loader2 className="w-4 h-4 operion-spinner" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          {analyzing ? 'Analizando patrones...' : 'Analizar mi forma de trabajar'}
        </button>
      </div>

      {/* Loader visual por etapas */}
      {analyzing && (
        <div className="rounded-[14px] bg-[#f4fdfb] border border-[#b9e7e0] p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-white border-2 border-[#13b8a6]/30 grid place-items-center shrink-0">
            <Loader2 className="w-6 h-6 text-[#13b8a6] operion-spinner" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-[#078e85] m-0">{analyzeStage}</p>
            <div className="mt-2 h-2 w-full rounded-full bg-[#dff5f0] overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#15c5b3] to-[#078e85] animate-pulse" />
            </div>
          </div>
        </div>
      )}

      {/* Resumen superior: Autonomía global + Gráfico de lo que más usas */}
      {profile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Anillo de autonomía */}
          <div className="lg:col-span-5 rounded-[14px] bg-white border border-[#e7ecf1] p-6 flex items-center gap-6">
            <div className="relative w-28 h-28 shrink-0">
              <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="#ebeff3"
                  strokeWidth="10"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="#13b8a6"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <strong className="font-display text-2xl font-bold text-[#172334] block leading-none">
                    {autonomy}%
                  </strong>
                  <span className="text-[10px] font-bold text-[#8997a6] uppercase">Global</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                CAPACIDAD PARA ACTUAR SOLA
              </p>
              <h2 className="text-lg font-bold text-[#172334] m-0">
                {readyAreasCount} de {profile.areas.length} áreas listas para crear Skill
              </h2>
              <p className="text-xs text-[#6f7f90] m-0">
                Repos escaneados: <strong>{profile.reposScanned}</strong> · Notas analizadas:{' '}
                <strong>{profile.notesAnalyzed}</strong>. Confirma o ajusta reglas abajo para mejorar la precisión.
              </p>
            </div>
          </div>

          {/* Gráfico de barras: Herramientas y tecnologías más usadas */}
          <div className="lg:col-span-7 rounded-[14px] bg-white border border-[#e7ecf1] p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                  LO QUE MÁS USAS
                </p>
                <h2 className="text-base font-bold text-[#172334] m-0">
                  Tecnologías y dominios detectados en tus repositorios
                </h2>
              </div>
              <Brain className="w-5 h-5 text-[#13b8a6]" />
            </div>

            <div className="space-y-3">
              {profile.topTools.map((tool) => (
                <div key={tool.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#172334]">
                      {tool.name}{' '}
                      <span className="font-normal text-[#8997a6]">· {tool.category}</span>
                    </span>
                    <span className="font-bold text-[#078e85]">{tool.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#ebeff3] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#15c5b3] to-[#0ea796] transition-all duration-500"
                      style={{ width: `${tool.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Barras y detalle por área */}
      {profile && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {profile.areas.map((area) => {
            const isGenerating = generatingAreaId === area.id;
            return (
              <article
                key={area.id}
                className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[#172334] m-0">{area.name}</h3>
                      <p className="text-xs text-[#6f7f90] mt-0.5 m-0">{area.description}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        area.readyForSkill
                          ? 'bg-[#e6f8f4] text-[#078e85]'
                          : 'bg-[#fff2dd] text-[#d1861e]'
                      }`}
                    >
                      {area.readyForSkill ? 'Lista para Skill' : `Falta ${area.remainingPct}%`}
                    </span>
                  </div>

                  {/* Barra de progreso Aprendido vs Restante */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#078e85]">
                        Aprendido: {area.learnedPct}%
                      </span>
                      <span className="text-[#8997a6]">
                        Falta para autonomía total: {area.remainingPct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#ebeff3] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#15c5b3] to-[#078e85] transition-all duration-500"
                        style={{ width: `${area.learnedPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Reglas aprendidas (confirmables por el usuario) */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                      PATRONES APRENDIDOS (CLIC PARA CONFIRMAR)
                    </p>
                    {area.patterns.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onTogglePattern(area.id, p.id)}
                        className={`w-full text-left rounded-lg px-2.5 py-2 text-xs flex items-start gap-2 border transition cursor-pointer ${
                          p.confirmed
                            ? 'bg-[#f4fdfb] border-[#b9e7e0] text-[#172334]'
                            : 'bg-[#fafcfd] border-[#e7ecf1] text-[#7e8b9d]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                            p.confirmed ? 'text-[#13b8a6]' : 'text-[#c3cdd7]'
                          }`}
                        />
                        <span>{p.rule}</span>
                      </button>
                    ))}
                  </div>

                  {/* Brechas pendientes */}
                  {area.gaps.length > 0 && (
                    <div className="rounded-lg bg-[#f6f8fa] p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1 m-0">
                        QUÉ LE FALTA APRENDER EN ESTA ÁREA
                      </p>
                      <ul className="m-0 pl-4 text-xs text-[#607083] space-y-0.5">
                        {area.gaps.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Acciones de generación de Skill / Informe NotebookLM */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#eef1f4]">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleGenerateSkill(area)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#101d2d] hover:bg-[#1b2f47] disabled:opacity-60 text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
                  >
                    {isGenerating ? (
                      <Loader2 className="w-3.5 h-3.5 operion-spinner" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-[#55dacd]" />
                    )}
                    {isGenerating ? 'Generando skill e informe...' : 'Generar Skill e Informe'}
                  </button>

                  {area.skillDraft && (
                    <button
                      type="button"
                      onClick={() => setActiveSkillModal(area.skillDraft!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] px-3 py-2 text-xs font-bold text-[#078e85] hover:bg-[#e3f7f3] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Ver informe generado
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal con el Informe de Capacidades + Skill + Exportar a NotebookLM */}
      {activeSkillModal && (
        <div className="fixed inset-0 z-50 bg-[#101d2d]/55 backdrop-blur-[1px] grid place-items-center p-4">
          <div className="w-full max-w-[740px] max-h-[88vh] overflow-y-auto rounded-[16px] bg-white p-6 shadow-2xl border border-[#e7ecf1] space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#078e85] m-0">
                  SKILL PERSONALIZADA · INFORME DE CAPACIDADES
                </p>
                <h2 className="text-xl font-bold text-[#172334] mt-1 m-0">
                  {activeSkillModal.areaName} ({activeSkillModal.name})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveSkillModal(null)}
                className="rounded-lg bg-[#f2f5f7] px-3 py-1.5 text-xs font-bold text-[#607083] hover:bg-[#e5eaee] cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#078e85] mb-1 m-0">
                DE QUÉ ES CAPAZ LA IA EN ESTA ÁREA
              </p>
              <p className="text-xs sm:text-sm text-[#172334] m-0">
                {activeSkillModal.capabilitiesSummary}
              </p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] mb-1.5 m-0">
                SKILL GENERADA (LISTA PARA USAR EN TUS PROYECTOS)
              </p>
              <pre className="rounded-xl bg-[#101d2d] text-[#d8e5ec] p-4 text-xs overflow-x-auto whitespace-pre-wrap m-0">
                {activeSkillModal.skillContent}
              </pre>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleCopyText(activeSkillModal.skillContent, 'Skill personalizada')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#13b8a6] hover:bg-[#078e85] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar Skill
              </button>

              <button
                type="button"
                onClick={() => handleDownloadNotebookReport(activeSkillModal)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] text-[#078e85] hover:bg-[#e3f7f3] px-3.5 py-2 text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar informe para NotebookLM
              </button>

              <a
                href="https://notebooklm.google.com/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4ea] bg-white text-[#172334] hover:bg-[#f6f8fa] px-3.5 py-2 text-xs font-bold no-underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir NotebookLM
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
