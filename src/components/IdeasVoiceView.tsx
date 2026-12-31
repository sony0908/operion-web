import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderPlus,
  Headphones,
  Lightbulb,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { DayEntryType, IdeaMessage, IdeaStatus, VoiceIdeaItem } from '../types';
import { todayISO } from '../utils/shifts';

interface IdeasVoiceViewProps {
  ideas: VoiceIdeaItem[];
  voiceInboxKey: string;
  autoStartMic?: boolean;
  onConsumeAutoStartMic?: () => void;
  onCreateIdea: (
    rawText: string,
    source: VoiceIdeaItem['source'],
    autoOrganize?: boolean
  ) => Promise<void>;
  onOrganizeIdea: (ideaId: string) => Promise<void>;
  onRefineIdea: (ideaId: string, message: string) => Promise<void>;
  onUpdateIdeaStatus: (ideaId: string, status: IdeaStatus) => void;
  onDeleteIdea: (ideaId: string) => void;
  onSendToCalendar: (idea: VoiceIdeaItem, dateISO: string, type: DayEntryType) => void;
  onSendToSetupProjects: (idea: VoiceIdeaItem) => void;
  onNotify: (msg: string) => void;
}

const KIND_META: Record<
  string,
  { label: string; emoji: string; badgeClass: string }
> = {
  idea: { label: 'Idea', emoji: '💡', badgeClass: 'bg-[#e6f8f4] text-[#078e85]' },
  reminder: { label: 'Recordatorio', emoji: '⏰', badgeClass: 'bg-[#fff4e5] text-[#b45309]' },
  calendar: { label: 'Calendario', emoji: '📅', badgeClass: 'bg-[#e8f4fd] text-[#1d6fa5]' },
  chat_import: { label: 'Chat Gemini', emoji: '💬', badgeClass: 'bg-[#f3e8ff] text-[#6d28d9]' },
};

const SOURCE_LABELS: Record<VoiceIdeaItem['source'], string> = {
  voice_mic: '🎙️ Micrófono',
  macrodroid: '🎧 P40i · MacroDroid',
  gemini_paste: '📋 Chat pegado',
  manual: '✍️ Nota',
};

export const IdeasVoiceView: React.FC<IdeasVoiceViewProps> = ({
  ideas,
  voiceInboxKey,
  autoStartMic,
  onConsumeAutoStartMic,
  onCreateIdea,
  onOrganizeIdea,
  onRefineIdea,
  onUpdateIdeaStatus,
  onDeleteIdea,
  onSendToCalendar,
  onSendToSetupProjects,
  onNotify,
}) => {
  const [draftText, setDraftText] = useState('');
  const [draftSource, setDraftSource] = useState<VoiceIdeaItem['source']>('manual');
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [organizingId, setOrganizingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'inbox' | 'ready' | 'archived'>('all');

  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChatId, setSendingChatId] = useState<string | null>(null);

  const [calendarPickerId, setCalendarPickerId] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState(todayISO());
  const [calendarType, setCalendarType] = useState<DayEntryType>('reminder');

  const [showMacroDroidGuide, setShowMacroDroidGuide] = useState(false);
  const [expandedRawIds, setExpandedRawIds] = useState<Record<string, boolean>>({});

  const recognitionRef = useRef<any>(null);

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsRecording(false);
    setInterimTranscript('');
  };

  const startRecording = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify('Tu navegador no soporta dictado directo. Usa Chrome en celular/PC o MacroDroid.');
      return;
    }

    stopRecording();
    const recognition = new SpeechRec();
    recognition.lang = 'es-CL';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsRecording(true);
      setDraftSource('voice_mic');
      onNotify('Escuchando... habla por tus Soundcore P40i o micrófono.');
    };

    recognition.onresult = (event: any) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += `${res[0].transcript.trim()} `;
        } else {
          interimChunk += res[0].transcript;
        }
      }
      if (finalChunk) {
        setDraftText((prev) => `${prev ? `${prev.trim()} ` : ''}${finalChunk.trim()}`);
      }
      setInterimTranscript(interimChunk);
    };

    recognition.onerror = (event: any) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        onNotify(`Error de micrófono: ${event.error}`);
      }
      setIsRecording(false);
      setInterimTranscript('');
    };

    recognition.onend = () => {
      setIsRecording(false);
      setInterimTranscript('');
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsRecording(false);
    }
  };

  useEffect(() => {
    if (autoStartMic) {
      startRecording();
      onConsumeAutoStartMic?.();
    }
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [autoStartMic]);

  const handleSaveDraft = async (autoOrganize: boolean) => {
    const clean = `${draftText} ${interimTranscript}`.trim();
    if (!clean) {
      onNotify('Dicta o pega primero una idea, recordatorio o chat de Gemini.');
      return;
    }
    stopRecording();
    setSubmitting(true);
    try {
      const inferredSource: VoiceIdeaItem['source'] =
        draftSource === 'voice_mic'
          ? 'voice_mic'
          : clean.length > 350 || /\n.*\n/.test(clean)
          ? 'gemini_paste'
          : 'manual';
      await onCreateIdea(clean, inferredSource, autoOrganize);
      setDraftText('');
      setDraftSource('manual');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunOrganize = async (id: string) => {
    setOrganizingId(id);
    try {
      await onOrganizeIdea(id);
    } finally {
      setOrganizingId(null);
    }
  };

  const handleSendRefine = async (ideaId: string, e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg) return;
    setChatInput('');
    setSendingChatId(ideaId);
    try {
      await onRefineIdea(ideaId, msg);
    } finally {
      setSendingChatId(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copiado al portapapeles.`);
    } catch {
      onNotify('No se pudo copiar automáticamente.');
    }
  };

  const macroDroidUrl = `https://firestore.googleapis.com/v1/projects/operion-48959/databases/(default)/documents/voice_inbox/${voiceInboxKey}/ideas`;
  const macroDroidJson = `{"fields":{"text":{"stringValue":"{v_idea}"}}}`;
  const firestoreVoiceRule = `match /voice_inbox/${voiceInboxKey}/ideas/{ideaId} {\n  allow create, read, delete: if true;\n}`;

  const filteredIdeas = ideas.filter((item) => {
    if (activeTab === 'all') return item.status !== 'archived';
    return item.status === activeTab;
  });

  const inboxCount = ideas.filter((i) => i.status === 'inbox').length;
  const readyCount = ideas.filter((i) => i.status === 'ready').length;
  const archivedCount = ideas.filter((i) => i.status === 'archived').length;

  return (
    <section className="mx-auto max-w-[1100px] px-3.5 sm:px-8 py-6 sm:py-9 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            BUZÓN HÍBRIDO · VOZ P40I + CHATS DE GEMINI + CALENDARIO
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0 flex items-center gap-2.5">
            <Lightbulb className="w-7 h-7 text-[#13b8a6]" />
            Ideas y Voz
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowMacroDroidGuide((v) => !v)}
          className="inline-flex items-center gap-2 rounded-[9px] border border-[#b9e7e0] bg-[#f4fdfb] hover:bg-[#e6f8f4] px-3.5 py-2 text-xs font-bold text-[#078e85] transition cursor-pointer"
        >
          <Headphones className="w-4 h-4" />
          Conectar P40i + MacroDroid
          {showMacroDroidGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Guía plegable para conectar Soundcore P40i + MacroDroid manos libres */}
      {showMacroDroidGuide && (
        <div className="rounded-[14px] bg-[#f4fdfb] border border-[#b9e7e0] p-4 sm:p-5 space-y-3 text-xs text-[#172334]">
          <div className="space-y-1">
            <p className="font-bold text-sm text-[#078e85] m-0 flex items-center gap-2">
              <Headphones className="w-4 h-4" />
              Envía ideas manos libres desde tus Soundcore P40i con MacroDroid
            </p>
            <p className="text-[#4c5b6e] m-0">
              Al tocar el audífono y elegir <strong>MacroDroid</strong>, tu voz se transcribe y llega directo aquí (celular y PC sincronizados en tiempo real):
            </p>
          </div>

          <ol className="m-0 pl-5 list-decimal space-y-1.5 text-[#3b4d61]">
            <li>
              <strong>Disparador en MacroDroid:</strong> <em>Interacción del usuario → Solicitud de asistente (Assist Request)</em>.
            </li>
            <li>
              <strong>Acción 1:</strong> <em>Entrada de voz / Reconocimiento de voz</em> → guarda el resultado en una variable llamada <code>v_idea</code>.
            </li>
            <li>
              <strong>Acción 2:</strong> <em>Web / Solicitud HTTP (POST)</em> → tipo <code>application/json</code> a esta URL y cuerpo:
            </li>
          </ol>

          <div className="space-y-2">
            <div className="rounded-lg bg-white border border-[#dce4ea] p-2.5 flex items-center justify-between gap-2">
              <code className="text-[11px] break-all text-[#172334]">{macroDroidUrl}</code>
              <button
                type="button"
                onClick={() => copyText(macroDroidUrl, 'URL de MacroDroid')}
                className="inline-flex items-center gap-1 rounded-md bg-[#101d2d] text-[#55dacd] px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                URL
              </button>
            </div>

            <div className="rounded-lg bg-white border border-[#dce4ea] p-2.5 flex items-center justify-between gap-2">
              <code className="text-[11px] break-all text-[#172334]">{macroDroidJson}</code>
              <button
                type="button"
                onClick={() => copyText(macroDroidJson, 'JSON de MacroDroid')}
                className="inline-flex items-center gap-1 rounded-md bg-[#101d2d] text-[#55dacd] px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                JSON
              </button>
            </div>

            <div className="rounded-lg bg-white border border-[#dce4ea] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#6f7f90]">
                  Regla extra para pegar en Firebase Console → Firestore → Reglas (dentro de <code>match /databases/...</code>):
                </span>
                <button
                  type="button"
                  onClick={() => copyText(firestoreVoiceRule, 'Regla de Firestore')}
                  className="inline-flex items-center gap-1 rounded-md border border-[#b9e7e0] bg-[#f4fdfb] text-[#078e85] px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Copiar regla
                </button>
              </div>
              <pre className="m-0 text-[11px] text-[#172334] overflow-x-auto">{firestoreVoiceRule}</pre>
            </div>
          </div>
        </div>
      )}

      {/* Capturador híbrido: Micrófono en vivo + Pegar chat de Gemini / Recordatorio */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#172334] m-0">
            Dicta una idea/recordatorio o pega una conversación de Gemini Live
          </p>
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
              isRecording
                ? 'bg-[#dc2626] text-white shadow-[0_0_0_4px_rgba(220,38,38,0.2)]'
                : 'bg-[#101d2d] text-[#55dacd] hover:bg-[#1b2f47]'
            }`}
          >
            {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {isRecording ? 'Detener dictado' : 'Dictar por voz (P40i / Mic)'}
          </button>
        </div>

        <textarea
          value={draftText + (interimTranscript ? ` ${interimTranscript}` : '')}
          onChange={(e) => {
            setDraftText(e.target.value);
            setInterimTranscript('');
          }}
          rows={4}
          placeholder="Ej: 'Recuérdame mañana pagar el internet', una idea rápida que se te ocurrió, o pega un chat largo de Gemini para que Operion extraiga Resumen + Decisiones + Plan de acción..."
          className="w-full rounded-xl border border-[#dce4ea] bg-[#fafcfd] p-3 text-xs sm:text-sm text-[#172334] outline-[#13b8a6] resize-y"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#6f7f90]">
            {isRecording
              ? '🎙️ Escuchando en español (es-CL)...'
              : 'Se sincroniza automáticamente entre celular y PC.'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting || (!draftText.trim() && !interimTranscript.trim())}
              onClick={() => handleSaveDraft(false)}
              className="rounded-[9px] border border-[#dce4ea] bg-white hover:bg-[#f6f8fa] disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-[#172334] transition cursor-pointer"
            >
              Guardar en bandeja
            </button>
            <button
              type="button"
              disabled={submitting || (!draftText.trim() && !interimTranscript.trim())}
              onClick={() => handleSaveDraft(true)}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.22)] transition cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 operion-spinner" /> : <Sparkles className="w-4 h-4" />}
              {submitting ? 'Ordenando...' : 'Guardar y ordenar con IA'}
            </button>
          </div>
        </div>
      </div>

      {/* Filtros de bandeja */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'all', label: `Activas (${inboxCount + readyCount})` },
          { id: 'inbox', label: `Sin ordenar (${inboxCount})` },
          { id: 'ready', label: `Ordenadas (${readyCount})` },
          { id: 'archived', label: `Archivadas (${archivedCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                : 'bg-white text-[#4c5b6e] border-[#e7ecf1] hover:border-[#13b8a6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Estado vacío */}
      {filteredIdeas.length === 0 && (
        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-8 text-center space-y-1.5">
          <p className="text-sm font-bold text-[#172334] m-0">
            No hay elementos en esta vista todavía.
          </p>
          <p className="text-xs text-[#6f7f90] m-0">
            Dicta una nota con tus Soundcore P40i o pega una charla de Gemini arriba para ordenarla en segundos.
          </p>
        </div>
      )}

      {/* Tarjetas de ideas / recordatorios / chats ordenados */}
      <div className="space-y-4">
        {filteredIdeas.map((item) => {
          const kindInfo = KIND_META[item.structured?.kind || 'idea'] || KIND_META.idea;
          const isOrg = organizingId === item.id;
          const isChatOpen = openChatId === item.id;
          const isCalOpen = calendarPickerId === item.id;
          const showRaw = Boolean(expandedRawIds[item.id]);

          return (
            <article
              key={item.id}
              className="rounded-[14px] bg-white border border-[#e7ecf1] p-4 sm:p-5 space-y-3.5"
            >
              {/* Encabezado de tarjeta */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${kindInfo.badgeClass}`}>
                      {kindInfo.emoji} {kindInfo.label}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f2f5f7] text-[#607083]">
                      {SOURCE_LABELS[item.source]}
                    </span>
                    {item.structured?.suggestedDate && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f4fd] text-[#1d6fa5]">
                        📅 {item.structured.suggestedDate}
                      </span>
                    )}
                    {item.sentToCalendarDate && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        En calendario ({item.sentToCalendarDate})
                      </span>
                    )}
                    {item.sentToProjectName && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#101d2d] text-[#55dacd]">
                        📁 En proyectos
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-[#172334] m-0 leading-snug">
                    {item.structured?.title || item.rawText.slice(0, 80)}
                  </h2>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateIdeaStatus(
                        item.id,
                        item.status === 'archived' ? 'ready' : 'archived'
                      )
                    }
                    title={item.status === 'archived' ? 'Restaurar' : 'Archivar'}
                    className="w-8 h-8 rounded-lg grid place-items-center border border-[#e7ecf1] bg-[#f6f8fa] text-[#607083] hover:border-[#13b8a6] cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteIdea(item.id)}
                    title="Eliminar"
                    className="w-8 h-8 rounded-lg grid place-items-center border border-[#e7ecf1] bg-[#f6f8fa] text-[#8997a6] hover:text-[#d94848] hover:border-[#e57373] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Contenido estructurado (Resumen + Decisiones + Plan de acción) */}
              {item.structured ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#f4fdfb] border border-[#b9e7e0] p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#078e85] mb-1 m-0">
                      RESUMEN DE LO HABLADO
                    </p>
                    <p className="text-xs sm:text-sm text-[#172334] leading-relaxed m-0">
                      {item.structured.summary}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {item.structured.decisions.length > 0 && (
                      <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#6f7f90] m-0">
                          QUÉ SE DECIDIÓ
                        </p>
                        <ul className="m-0 pl-4 list-disc space-y-1 text-xs text-[#3b4d61]">
                          {item.structured.decisions.map((d, idx) => (
                            <li key={idx}>{d}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.structured.actionPlan.length > 0 && (
                      <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#6f7f90] m-0">
                          PLAN DE ACCIÓN
                        </p>
                        <ol className="m-0 pl-4 list-decimal space-y-1 text-xs text-[#3b4d61]">
                          {item.structured.actionPlan.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRawIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                    className="text-[11px] font-bold text-[#6f7f90] hover:text-[#13b8a6] bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {showRaw ? 'Ocultar texto original ▲' : 'Ver texto/audio original ▼'}
                  </button>
                  {showRaw && (
                    <pre className="m-0 rounded-lg bg-[#f6f8fa] border border-[#e7ecf1] p-3 text-[11px] text-[#4c5b6e] whitespace-pre-wrap font-sans">
                      {item.rawText}
                    </pre>
                  )}
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-[#3b4d61] whitespace-pre-wrap m-0 bg-[#fafcfd] border border-[#e7ecf1] rounded-xl p-3">
                  {item.rawText}
                </p>
              )}

              {/* Acciones rápidas de la tarjeta */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#eef1f4]">
                <button
                  type="button"
                  disabled={isOrg}
                  onClick={() => handleRunOrganize(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-white transition cursor-pointer"
                >
                  {isOrg ? <Loader2 className="w-3.5 h-3.5 operion-spinner" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {isOrg ? 'Resumiendo...' : item.structured ? 'Actualizar resumen' : 'Ordenar con IA'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenChatId(isChatOpen ? null : item.id);
                    setChatInput('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4ea] bg-white hover:border-[#13b8a6] px-3 py-1.5 text-xs font-bold text-[#172334] transition cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#13b8a6]" />
                  Afinar con IA {item.chat && item.chat.length > 0 ? `(${item.chat.length})` : ''}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isCalOpen) {
                      setCalendarPickerId(null);
                    } else {
                      setCalendarPickerId(item.id);
                      setCalendarDate(item.structured?.suggestedDate || todayISO());
                      setCalendarType(
                        item.structured?.kind === 'reminder' ? 'reminder' : 'note'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9e7e0] bg-[#f4fdfb] hover:bg-[#e6f8f4] px-3 py-1.5 text-xs font-bold text-[#078e85] transition cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Enviar al calendario
                </button>

                <button
                  type="button"
                  onClick={() => onSendToSetupProjects(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4ea] bg-white hover:border-[#13b8a6] px-3 py-1.5 text-xs font-bold text-[#172334] transition cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[#13b8a6]" />
                  Sumar a Proyectos (Para mí)
                </button>
              </div>

              {/* Selector rápido para enviar al calendario */}
              {isCalOpen && (
                <div className="rounded-xl bg-[#fafcfd] border border-[#b9e7e0] p-3 flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={calendarDate}
                    onChange={(e) => setCalendarDate(e.target.value)}
                    className="rounded-lg border border-[#dce4ea] bg-white px-2.5 py-1.5 text-xs text-[#172334]"
                  />
                  <select
                    value={calendarType}
                    onChange={(e) => setCalendarType(e.target.value as DayEntryType)}
                    className="rounded-lg border border-[#dce4ea] bg-white px-2.5 py-1.5 text-xs text-[#172334]"
                  >
                    <option value="reminder">Recordatorio</option>
                    <option value="note">Nota</option>
                    <option value="alarm">Alarma</option>
                    <option value="task">Tarea</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      onSendToCalendar(item, calendarDate, calendarType);
                      setCalendarPickerId(null);
                    }}
                    className="rounded-lg bg-[#13b8a6] hover:bg-[#078e85] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Confirmar en calendario
                  </button>
                </div>
              )}

              {/* Mini-chat para afinar viabilidad y detalles de la idea */}
              {isChatOpen && (
                <div className="rounded-xl bg-[#fafcfd] border border-[#e7ecf1] p-3.5 space-y-3">
                  <p className="text-[11px] font-bold text-[#078e85] m-0">
                    Afina esta idea con IA (luego pulsa &quot;Actualizar resumen&quot; para consolidar lo decidido)
                  </p>

                  {item.chat && item.chat.length > 0 && (
                    <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                      {item.chat.map((m: IdeaMessage, idx: number) => (
                        <div
                          key={idx}
                          className={`rounded-lg p-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                            m.role === 'user'
                              ? 'bg-[#101d2d] text-white ml-6'
                              : 'bg-white border border-[#e7ecf1] text-[#172334] mr-6'
                          }`}
                        >
                          {m.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={(e) => handleSendRefine(item.id, e)} className="flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ej: ¿Es viable hacerlo gratis? ¿Qué primer paso recomiendas?"
                      className="flex-1 rounded-lg border border-[#dce4ea] bg-white px-3 py-2 text-xs text-[#172334] outline-[#13b8a6]"
                    />
                    <button
                      type="submit"
                      disabled={sendingChatId === item.id || !chatInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#101d2d] hover:bg-[#1b2f47] disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      {sendingChatId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 operion-spinner" />
                      ) : (
                        <Send className="w-3.5 h-3.5 text-[#55dacd]" />
                      )}
                      Enviar
                    </button>
                  </form>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
