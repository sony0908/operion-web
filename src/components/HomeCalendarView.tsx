import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DayEntry,
  DayEntryType,
  PersonalArea,
  PersonalReminder,
  PersonalTask,
  ShiftCycle,
  ShiftOverrideEntry,
  ShiftOverrideType,
  ShiftPeriod,
  ShiftSettings,
} from '../types';
import {
  dateKeyFromDateTime,
  formatChileDate,
  isWorkShift,
  parseLocalDate,
  shiftForDate,
  todayISO,
  toISO,
} from '../utils/shifts';

interface HomeCalendarViewProps {
  shiftSettings: ShiftSettings;
  tasks: PersonalTask[];
  reminders: PersonalReminder[];
  dayEntries: DayEntry[];
  shiftOverrides: Record<string, ShiftOverrideEntry>;
  onSetShiftOverride: (date: string, override: ShiftOverrideEntry | null, linkPartner?: boolean) => void;
  onUpdateShiftSettings: (next: ShiftSettings) => void;
  onAddDayEntry: (entry: {
    date: string;
    type: DayEntryType;
    text: string;
    emoji?: string;
    time?: string;
    area?: PersonalArea;
  }) => void;
  onToggleDayEntry: (id: number) => void;
  onDeleteDayEntry: (id: number) => void;
  onToggleLegacyTask: (id: number) => void;
  onDeleteLegacyTask: (id: number) => void;
  onDeleteLegacyReminder: (id: number) => void;
  onNotify: (msg: string) => void;
}

const QUICK_EMOJIS = ['📝', '🔔', '⏰', '✅', '🏥', '💊', '🛒', '🎂', '🎉', '🚗', '💪', '📚', '💡', '❤️', '✈️', '☕'];

const ENTRY_TYPE_META: Record<
  DayEntryType,
  { label: string; badgeClass: string; chipClass: string; icon: React.ComponentType<any>; defaultEmoji: string }
> = {
  note: {
    label: 'Nota',
    badgeClass: 'bg-[#eef2ff] text-[#4338ca]',
    chipClass: 'bg-white/90 text-[#1e293b]',
    icon: StickyNote,
    defaultEmoji: '📝',
  },
  reminder: {
    label: 'Recordatorio',
    badgeClass: 'bg-[#ffeff7] text-[#9d174d]',
    chipClass: 'bg-[#ffeff7]/90 text-[#802143]',
    icon: Bell,
    defaultEmoji: '🔔',
  },
  alarm: {
    label: 'Alarma',
    badgeClass: 'bg-[#fff3db] text-[#b45309]',
    chipClass: 'bg-[#fff3db]/95 text-[#92400e]',
    icon: AlarmClock,
    defaultEmoji: '⏰',
  },
  task: {
    label: 'Tarea',
    badgeClass: 'bg-[#e6f8f4] text-[#07685f]',
    chipClass: 'bg-[#e8fffb]/92 text-[#07685f]',
    icon: CheckCircle2,
    defaultEmoji: '✅',
  },
};

export const HomeCalendarView: React.FC<HomeCalendarViewProps> = ({
  shiftSettings,
  tasks,
  reminders,
  dayEntries,
  shiftOverrides,
  onSetShiftOverride,
  onUpdateShiftSettings,
  onAddDayEntry,
  onToggleDayEntry,
  onDeleteDayEntry,
  onToggleLegacyTask,
  onDeleteLegacyTask,
  onDeleteLegacyReminder,
  onNotify,
}) => {
  const [displayedMonth, setDisplayedMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Día seleccionado al hacer clic en cualquier celda del calendario
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayText, setDayText] = useState('');
  const [dayEntryType, setDayEntryType] = useState<DayEntryType>('note');
  const [dayEntryTime, setDayEntryTime] = useState('');
  const [dayEmoji, setDayEmoji] = useState('📝');

  // Prompt de cambio de turno (¿por cuál turno cambiaste?)
  const [swapPromptOpen, setSwapPromptOpen] = useState(false);
  const [swapWithDate, setSwapWithDate] = useState('');
  const [swapNote, setSwapNote] = useState('');
  const [linkSwapPartner, setLinkSwapPartner] = useState(true);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [swapPickerMonth, setSwapPickerMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Modal Configurar Ciclo 2x2
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [anchorDate, setAnchorDate] = useState(shiftSettings.anchorDate);
  const [anchorCycle, setAnchorCycle] = useState<ShiftCycle>(shiftSettings.anchorCycle);
  const [workStart, setWorkStart] = useState(shiftSettings.workStart);
  const [workEnd, setWorkEnd] = useState(shiftSettings.workEnd);

  const today = todayISO();

  const buildMonthCells = (monthDate: Date) => {
    const startOffset = (monthDate.getDay() + 6) % 7;
    const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1 - startOffset);

    return Array.from({ length: 42 }, (_, idx) => {
      const date = new Date(start);
      date.setDate(start.getDate() + idx);
      const iso = toISO(date);
      const inMonth = date.getMonth() === monthDate.getMonth();
      const shift = shiftForDate(iso, shiftSettings);
      const working = isWorkShift(iso, shiftSettings);
      const override = shiftOverrides[iso] || null;

      const matchedEntries = dayEntries.filter((e) => e.date === iso && !e.done);
      const matchedReminders = reminders.filter((r) => dateKeyFromDateTime(r.when) === iso);
      const matchedTasks = tasks.filter((t) => !t.done && t.due === iso);

      const previewItems = [
        ...matchedEntries.map((e) => ({
          id: `de-${e.id}`,
          type: e.type,
          emoji: e.emoji || ENTRY_TYPE_META[e.type].defaultEmoji,
          title: e.time ? `${e.time} ${e.text}` : e.text,
        })),
        ...matchedReminders.map((r) => ({
          id: `r-${r.id}`,
          type: 'reminder' as DayEntryType,
          emoji: '🔔',
          title: r.title,
        })),
        ...matchedTasks.map((t) => ({
          id: `t-${t.id}`,
          type: 'task' as DayEntryType,
          emoji: '✅',
          title: t.title,
        })),
      ];

      return {
        iso,
        dayNumber: date.getDate(),
        inMonth,
        shift,
        working,
        override,
        isToday: iso === today,
        events: previewItems,
      };
    });
  };

  const calendarDays = useMemo(
    () => buildMonthCells(displayedMonth),
    [displayedMonth, shiftSettings, shiftOverrides, tasks, reminders, dayEntries, today]
  );

  const swapPickerDays = useMemo(
    () => buildMonthCells(swapPickerMonth),
    [swapPickerMonth, shiftSettings, shiftOverrides, tasks, reminders, dayEntries, today]
  );

  const openDayPanel = (iso: string, defaultType: DayEntryType = 'note') => {
    setSelectedDate(iso);
    setDayEntryType(defaultType);
    setDayEmoji(ENTRY_TYPE_META[defaultType].defaultEmoji);
    setDayText('');
    setDayEntryTime('');
    setSwapPromptOpen(false);
    setSwapPickerOpen(false);
    const existing = shiftOverrides[iso];
    setSwapWithDate(existing?.swapWithDate || '');
    setSwapNote(existing?.swapNote || '');
    setLinkSwapPartner(true);
    const baseD = parseLocalDate(iso);
    setSwapPickerMonth(new Date(baseD.getFullYear(), baseD.getMonth(), 1));
  };

  const handleSubmitSwap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    if (!swapWithDate) {
      onNotify('Elige la fecha del turno por el cual cambiaste.');
      return;
    }
    if (swapWithDate === selectedDate) {
      onNotify('La fecha de cambio debe ser distinta al día actual.');
      return;
    }
    onSetShiftOverride(
      selectedDate,
      {
        type: 'swap',
        swapWithDate,
        swapNote: swapNote.trim() || undefined,
      },
      linkSwapPartner
    );
    setSwapPromptOpen(false);
  };

  const handleOpenCycleModal = () => {
    setAnchorDate(shiftSettings.anchorDate);
    setAnchorCycle(shiftSettings.anchorCycle);
    setWorkStart(shiftSettings.workStart);
    setWorkEnd(shiftSettings.workEnd);
    setCycleModalOpen(true);
  };

  const handleSubmitDayEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !dayText.trim()) return;
    onAddDayEntry({
      date: selectedDate,
      type: dayEntryType,
      text: dayText.trim(),
      emoji: dayEmoji.trim() || ENTRY_TYPE_META[dayEntryType].defaultEmoji,
      time: dayEntryTime || undefined,
    });
    setDayText('');
    setDayEntryTime('');
  };

  const handleSubmitCycle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!anchorDate || !workStart || !workEnd || workEnd <= workStart) {
      onNotify('Revisa la fecha base y que la hora de salida sea mayor a la de entrada.');
      return;
    }
    onUpdateShiftSettings({ anchorDate, anchorCycle, workStart, workEnd });
    setCycleModalOpen(false);
    onNotify('Ciclo de turnos 2×2 actualizado.');
  };

  const monthTitle = formatChileDate(displayedMonth, { month: 'long', year: 'numeric' });

  // Datos del día actualmente desplegado
  const selectedDayInfo = useMemo(() => {
    if (!selectedDate) return null;
    const d = parseLocalDate(selectedDate);
    const fullLabel = formatChileDate(d, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const shift = shiftForDate(selectedDate, shiftSettings);
    const working = isWorkShift(selectedDate, shiftSettings);
    const override = shiftOverrides[selectedDate] || null;

    const entries = dayEntries.filter((e) => e.date === selectedDate);
    const dayTasks = tasks.filter((t) => t.due === selectedDate);
    const dayReminders = reminders.filter((r) => dateKeyFromDateTime(r.when) === selectedDate);

    return { fullLabel, shift, working, override, entries, dayTasks, dayReminders };
  }, [selectedDate, shiftSettings, shiftOverrides, dayEntries, tasks, reminders]);

  return (
    <section className="w-full flex flex-col">
      {/* Barra superior compacta a ancho completo: sin tarjeta, botón Añadir en verde */}
      <div className="w-full px-3 sm:px-6 py-2.5 bg-[#f6f8fa] flex items-center justify-between gap-2 border-b border-[#e7ecf1]">
        <h1 className="text-base sm:text-xl font-bold tracking-tight text-[#172334] m-0">
          Calendario
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenCycleModal}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#b9e7e0] bg-white px-2.5 sm:px-3 py-2 text-xs font-bold text-[#078e85] hover:bg-[#e5faf6] transition cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Ciclo</span>
          </button>

          <button
            type="button"
            onClick={() => openDayPanel(selectedDate || today, 'note')}
            className="inline-flex items-center gap-1 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_4px_12px_rgba(19,184,166,0.28)] transition cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            Añadir
          </button>
        </div>
      </div>

      {/* Calendario a ancho completo (sin tarjeta ni márgenes laterales) */}
      <div className="operion-calendar-full">
        <div className="px-2 sm:px-6 py-2.5 sm:py-3 bg-[#101d2d] text-[#f7fbff] flex items-center justify-between gap-2 border-b border-[#1f3147]">
          <button
            type="button"
            onClick={() =>
              setDisplayedMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
            }
            aria-label="Mes anterior"
            className="w-9 h-9 rounded-lg hover:bg-[#1b2b3d] grid place-items-center text-[#eaf3f7] transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <strong className="text-center font-display text-base sm:text-2xl font-semibold uppercase tracking-wide">
            {monthTitle}
          </strong>

          <button
            type="button"
            onClick={() =>
              setDisplayedMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
            }
            aria-label="Mes siguiente"
            className="w-9 h-9 rounded-lg hover:bg-[#1b2b3d] grid place-items-center text-[#eaf3f7] transition cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 bg-[#152436]">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
            <span
              key={day}
              className="text-center uppercase py-2 text-[10px] sm:text-[11px] font-bold tracking-wider text-[#9dacbd]"
            >
              {day}
            </span>
          ))}
        </div>

        <div className="operion-calendar-grid">
          {calendarDays.map((day) => {
            const isSelected = selectedDate === day.iso;
            const overrideType = day.override?.type || null;
            const period = day.override?.period || 'full';
            const baseClass = day.working ? 'work-day' : 'rest-day';

            const overrideClass =
              overrideType && (overrideType === 'off' || overrideType === 'extra') && period !== 'full'
                ? `${baseClass} override-${overrideType}-${period}`
                : overrideType
                ? `override-${overrideType}`
                : baseClass;

            const overrideTag =
              overrideType === 'extra'
                ? period === 'morning'
                  ? 'EXT AM'
                  : period === 'afternoon'
                  ? 'EXT PM'
                  : 'EXTRA'
                : overrideType === 'swap'
                ? day.override?.swapWithDate
                  ? `⇄ ${formatChileDate(parseLocalDate(day.override.swapWithDate), {
                      day: 'numeric',
                      month: 'short',
                    }).replace('.', '')}`
                  : 'CAMBIO'
                : overrideType === 'off'
                ? period === 'morning'
                  ? 'ADM AM'
                  : period === 'afternoon'
                  ? 'ADM PM'
                  : 'SACADO'
                : null;

            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => openDayPanel(day.iso)}
                className={`operion-calendar-day ${day.inMonth ? '' : 'muted-day'} ${overrideClass} ${
                  day.isToday ? 'today' : ''
                } ${isSelected ? 'selected-day' : ''}`}
              >
                <div className="w-full flex items-center justify-between gap-0.5 relative z-10">
                  {overrideTag && day.inMonth ? (
                    <span className="truncate rounded px-1 py-0.5 text-[7px] sm:text-[9px] font-extrabold uppercase tracking-tight bg-black/10">
                      {overrideTag}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full grid place-items-center text-[11px] sm:text-sm font-bold shrink-0 ${
                      day.isToday ? 'bg-[#0d9e91] text-white' : ''
                    }`}
                  >
                    {day.dayNumber}
                  </span>
                </div>

                {/* Solo emojis limpios en la celda del calendario (sin texto sobrecargado) */}
                {day.events.length > 0 && (
                  <div className="relative z-10 mt-1.5 w-full flex flex-wrap items-center justify-center sm:justify-start gap-1">
                    {day.events.slice(0, 6).map((ev) => (
                      <span
                        key={ev.id}
                        title={ev.title}
                        className="text-sm sm:text-lg leading-none select-none"
                      >
                        {ev.emoji}
                      </span>
                    ))}
                    {day.events.length > 6 && (
                      <span className="text-[9px] font-bold opacity-75">
                        +{day.events.length - 6}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* PANEL DESPLEGABLE DEL DÍA (Bottom Sheet en celular / Modal limpio en escritorio) */}
      {selectedDate && selectedDayInfo && (
        <div
          onClick={() => setSelectedDate(null)}
          className="fixed inset-0 z-50 bg-[#101d2d]/55 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[500px] max-h-[88vh] overflow-y-auto rounded-t-[20px] sm:rounded-[18px] bg-white shadow-2xl border-t sm:border border-[#e7ecf1] flex flex-col"
          >
            {/* Indicador visual de bottom sheet en móvil */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
              <span className="w-10 h-1 rounded-full bg-[#dce4ea]" />
            </div>

            {/* Cabecera del día */}
            <div className="px-5 pt-3 sm:pt-5 pb-3.5 border-b border-[#eef1f4] flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#91a0b0] m-0">
                  DETALLE DEL DÍA
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-[#172334] capitalize mt-0.5 m-0">
                  {selectedDayInfo.fullLabel}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {selectedDayInfo.override?.type === 'extra' && (
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#fef3c7] text-[#92400e]">
                      {selectedDayInfo.override.period === 'morning'
                        ? 'Turno extra · Medio día mañana'
                        : selectedDayInfo.override.period === 'afternoon'
                        ? 'Turno extra · Medio día tarde'
                        : 'Turno extra (Día completo)'}
                    </span>
                  )}
                  {selectedDayInfo.override?.type === 'swap' && (
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#ede9fe] text-[#5b21b6]">
                      Cambio de turno
                      {selectedDayInfo.override.swapWithDate
                        ? ` ⇄ ${formatChileDate(parseLocalDate(selectedDayInfo.override.swapWithDate), {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                          })}`
                        : ''}
                      {selectedDayInfo.override.swapNote
                        ? ` · ${selectedDayInfo.override.swapNote}`
                        : ''}
                    </span>
                  )}
                  {selectedDayInfo.override?.type === 'off' && (
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#f1f5f9] text-[#475569]">
                      {selectedDayInfo.override.period === 'morning'
                        ? 'Administrativo · Medio día mañana'
                        : selectedDayInfo.override.period === 'afternoon'
                        ? 'Administrativo · Medio día tarde'
                        : 'Turno sacado (Día completo)'}
                    </span>
                  )}
                  {!selectedDayInfo.override && selectedDayInfo.working && (
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#def6f2] text-[#0b5d56]">
                      {selectedDayInfo.shift}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Cerrar día"
                className="w-9 h-9 rounded-full bg-[#f1f4f6] text-[#657484] hover:bg-[#e5eaee] grid place-items-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Selector rápido de estado del turno para este día */}
            <div className="px-5 py-3.5 border-b border-[#eef1f4] space-y-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                EDITAR TURNO DE ESTE DÍA
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  {
                    id: null as ShiftOverrideType | null,
                    label: 'Normal (2×2)',
                    activeClass: 'bg-[#13b8a6] text-white border-[#13b8a6]',
                  },
                  {
                    id: 'off' as ShiftOverrideType,
                    label: 'Sacar / Admin.',
                    activeClass: 'bg-[#475569] text-white border-[#475569]',
                  },
                  {
                    id: 'swap' as ShiftOverrideType,
                    label: 'Cambio turno',
                    activeClass: 'bg-[#7c3aed] text-white border-[#7c3aed]',
                  },
                  {
                    id: 'extra' as ShiftOverrideType,
                    label: 'Turno extra',
                    activeClass: 'bg-[#d97706] text-white border-[#d97706]',
                  },
                ].map((opt) => {
                  const active = (selectedDayInfo.override?.type || null) === opt.id;
                  return (
                    <button
                      key={opt.id || 'normal'}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'swap') {
                          setSwapWithDate(selectedDayInfo.override?.swapWithDate || '');
                          setSwapNote(selectedDayInfo.override?.swapNote || '');
                          setSwapPromptOpen(true);
                        } else {
                          setSwapPromptOpen(false);
                          const keepPeriod =
                            selectedDayInfo.override?.type === opt.id
                              ? selectedDayInfo.override?.period || 'full'
                              : 'full';
                          onSetShiftOverride(
                            selectedDate,
                            opt.id ? { type: opt.id, period: keepPeriod } : null
                          );
                        }
                      }}
                      className={`rounded-lg px-2.5 py-2 text-[11px] font-bold border transition cursor-pointer text-center ${
                        active
                          ? opt.activeClass
                          : 'bg-[#f6f8fa] text-[#4b5c6e] border-[#dce4ea] hover:border-[#13b8a6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Selector de jornada (Día completo / Medio día mañana arriba / Medio día tarde abajo) */}
              {(selectedDayInfo.override?.type === 'off' ||
                selectedDayInfo.override?.type === 'extra') && (
                <div className="rounded-xl border border-[#dce4ea] bg-[#f6f8fa] p-2.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#607083] m-0">
                    {selectedDayInfo.override.type === 'off'
                      ? '¿DÍA COMPLETO O MEDIO DÍA ADMINISTRATIVO?'
                      : '¿TURNO EXTRA COMPLETO O MEDIO DÍA?'}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'full' as ShiftPeriod, label: 'Día completo' },
                      { id: 'morning' as ShiftPeriod, label: 'Mañana (arriba)' },
                      { id: 'afternoon' as ShiftPeriod, label: 'Tarde (abajo)' },
                    ].map((p) => {
                      const currentPeriod = selectedDayInfo.override?.period || 'full';
                      const isActive = currentPeriod === p.id;
                      const activeTone =
                        selectedDayInfo.override?.type === 'extra'
                          ? 'bg-[#d97706] text-white border-[#d97706]'
                          : 'bg-[#475569] text-white border-[#475569]';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onSetShiftOverride(selectedDate, {
                              ...selectedDayInfo.override!,
                              period: p.id,
                            })
                          }
                          className={`rounded-lg px-2 py-1.5 text-[11px] font-bold border transition cursor-pointer text-center ${
                            isActive
                              ? activeTone
                              : 'bg-white text-[#4b5c6e] border-[#dce4ea] hover:border-[#13b8a6]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pregunta: ¿Por cuál turno cambiaste? */}
              {swapPromptOpen && (
                <form
                  onSubmit={handleSubmitSwap}
                  className="mt-2 rounded-xl border border-[#c4b5fd] bg-[#f5f3ff] p-3.5 space-y-2.5"
                >
                  <p className="text-xs font-bold text-[#5b21b6] m-0">
                    ¿Por cuál turno / fecha hiciste el cambio?
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="grid gap-1 text-[11px] font-bold text-[#5b21b6]">
                      <span>Fecha del otro turno</span>
                      <button
                        type="button"
                        onClick={() => {
                          const base = parseLocalDate(swapWithDate || selectedDate);
                          setSwapPickerMonth(new Date(base.getFullYear(), base.getMonth(), 1));
                          setSwapPickerOpen(true);
                        }}
                        className="min-h-[38px] rounded-lg border border-[#c4b5fd] bg-white px-2.5 text-xs font-semibold text-[#172334] hover:border-[#7c3aed] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate capitalize">
                          {swapWithDate
                            ? formatChileDate(parseLocalDate(swapWithDate), {
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Abrir calendario de turnos...'}
                        </span>
                        <CalendarDays className="w-4 h-4 text-[#7c3aed] shrink-0" />
                      </button>
                    </div>

                    <label className="grid gap-1 text-[11px] font-bold text-[#5b21b6]">
                      Con quién / detalle (opcional)
                      <input
                        type="text"
                        maxLength={60}
                        value={swapNote}
                        onChange={(e) => setSwapNote(e.target.value)}
                        placeholder="Ej. Con Juan / turno día"
                        className="min-h-[38px] rounded-lg border border-[#c4b5fd] bg-white px-2.5 text-xs font-medium text-[#172334] outline-[#7c3aed]"
                      />
                    </label>
                  </div>

                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#4c1d95] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={linkSwapPartner}
                      onChange={(e) => setLinkSwapPartner(e.target.checked)}
                      className="accent-[#7c3aed] w-3.5 h-3.5"
                    />
                    Marcar también esa otra fecha como cambio en el calendario
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSwapPromptOpen(false)}
                      className="rounded-lg border border-[#dce4ea] bg-white px-3 py-1.5 text-xs font-bold text-[#607083] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#7c3aed] hover:bg-[#6d28d9] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      Confirmar cambio
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Cuadro de texto inmediato para ingresar notas, recordatorios, alarmas, tareas */}
            <form onSubmit={handleSubmitDayEntry} className="p-5 border-b border-[#eef1f4] space-y-3 bg-[#fafcfd]">
              <div className="flex flex-wrap gap-1.5">
                {(['note', 'reminder', 'alarm', 'task'] as DayEntryType[]).map((t) => {
                  const meta = ENTRY_TYPE_META[t];
                  const Icon = meta.icon;
                  const active = dayEntryType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setDayEntryType(t);
                        setDayEmoji(meta.defaultEmoji);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-[#101d2d] text-[#55dacd] border-[#101d2d]'
                          : 'bg-white text-[#607083] border-[#dce4ea] hover:border-[#13b8a6]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              {/* Selector rápido de emoji para mostrar en el calendario */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6]">
                    EMOJI EN EL CALENDARIO
                  </span>
                  <input
                    type="text"
                    maxLength={4}
                    value={dayEmoji}
                    onChange={(e) => setDayEmoji(e.target.value)}
                    aria-label="Emoji personalizado"
                    className="w-12 text-center rounded-lg border border-[#dce4ea] bg-white py-0.5 text-sm outline-[#13b8a6]"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {QUICK_EMOJIS.map((em) => {
                    const active = dayEmoji === em;
                    return (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setDayEmoji(em)}
                        className={`w-8 h-8 rounded-lg text-base grid place-items-center border transition cursor-pointer ${
                          active
                            ? 'bg-[#e6f8f4] border-[#13b8a6] scale-105'
                            : 'bg-white border-[#e7ecf1] hover:border-[#13b8a6]'
                        }`}
                      >
                        {em}
                      </button>
                    );
                  })}
                </div>
              </div>

              <textarea
                rows={3}
                required
                value={dayText}
                onChange={(e) => setDayText(e.target.value)}
                placeholder={
                  dayEntryType === 'alarm'
                    ? 'Ej. Alarma para tomar medicamento o salir al turno...'
                    : dayEntryType === 'reminder'
                    ? 'Ej. Control médico, llamada importante, pago...'
                    : dayEntryType === 'task'
                    ? 'Ej. Terminar avance o comprar colación...'
                    : 'Escribe una nota rápida para este día...'
                }
                className="w-full rounded-xl border border-[#dce4ea] bg-white p-3 text-sm text-[#172334] outline-[#13b8a6] resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#607083]">
                  Hora (opcional)
                  <input
                    type="time"
                    value={dayEntryTime}
                    onChange={(e) => setDayEntryTime(e.target.value)}
                    className="rounded-lg border border-[#dce4ea] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172334] outline-[#13b8a6]"
                  />
                </label>

                <button
                  type="submit"
                  disabled={!dayText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-50 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_4px_10px_rgba(19,184,166,0.25)] transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Guardar {ENTRY_TYPE_META[dayEntryType].label.toLowerCase()}
                </button>
              </div>
            </form>

            {/* Registros guardados para este día */}
            <div className="p-5 space-y-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8997a6] m-0">
                GUARDADO EN ESTE DÍA (
                {selectedDayInfo.entries.length +
                  selectedDayInfo.dayTasks.length +
                  selectedDayInfo.dayReminders.length}
                )
              </p>

              {selectedDayInfo.entries.length === 0 &&
              selectedDayInfo.dayTasks.length === 0 &&
              selectedDayInfo.dayReminders.length === 0 ? (
                <p className="text-xs text-[#91a0b0] py-4 text-center m-0">
                  No hay notas, alarmas ni recordatorios para este día. Usa el cuadro de arriba para añadir uno.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedDayInfo.entries.map((entry) => {
                    const meta = ENTRY_TYPE_META[entry.type];
                    const shownEmoji = entry.emoji || meta.defaultEmoji;
                    return (
                      <div
                        key={`de-${entry.id}`}
                        className="rounded-xl border border-[#e7ecf1] bg-white p-3 flex items-start justify-between gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleDayEntry(entry.id)}
                          className="flex items-start gap-2.5 text-left flex-1 min-w-0 cursor-pointer bg-transparent border-0 p-0"
                        >
                          <CheckCircle2
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              entry.done ? 'text-[#13b8a6]' : 'text-[#c3cdd7]'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                              <span className="text-sm leading-none">{shownEmoji}</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              {entry.time && (
                                <span className="text-[11px] font-bold text-[#607083]">
                                  {entry.time}
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-xs sm:text-sm font-medium m-0 break-words ${
                                entry.done ? 'line-through text-[#9aa7b5]' : 'text-[#172334]'
                              }`}
                            >
                              {entry.text}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteDayEntry(entry.id)}
                          aria-label="Eliminar registro"
                          className="p-1.5 rounded-lg text-[#9aa7b5] hover:text-[#e11d48] hover:bg-[#fff1f2] cursor-pointer bg-transparent border-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}

                  {selectedDayInfo.dayReminders.map((r) => (
                    <div
                      key={`r-${r.id}`}
                      className="rounded-xl border border-[#e7ecf1] bg-white p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ffeff7] text-[#9d174d]">
                          Recordatorio
                        </span>
                        <p className="text-xs sm:text-sm font-medium text-[#172334] mt-1 m-0">
                          {r.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteLegacyReminder(r.id)}
                        aria-label="Eliminar recordatorio"
                        className="p-1.5 rounded-lg text-[#9aa7b5] hover:text-[#e11d48] hover:bg-[#fff1f2] cursor-pointer bg-transparent border-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  {selectedDayInfo.dayTasks.map((t) => (
                    <div
                      key={`t-${t.id}`}
                      className="rounded-xl border border-[#e7ecf1] bg-white p-3 flex items-center justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleLegacyTask(t.id)}
                        className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer bg-transparent border-0 p-0"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            t.done ? 'text-[#13b8a6]' : 'text-[#c3cdd7]'
                          }`}
                        />
                        <span
                          className={`text-xs sm:text-sm font-medium ${
                            t.done ? 'line-through text-[#9aa7b5]' : 'text-[#172334]'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLegacyTask(t.id)}
                        aria-label="Eliminar tarea"
                        className="p-1.5 rounded-lg text-[#9aa7b5] hover:text-[#e11d48] hover:bg-[#fff1f2] cursor-pointer bg-transparent border-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Calendario de turnos emergente para elegir el día de cambio viendo turnos y emojis */}
      {swapPickerOpen && selectedDate && (
        <div
          onClick={() => setSwapPickerOpen(false)}
          className="fixed inset-0 z-[60] bg-[#101d2d]/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[560px] max-h-[90vh] overflow-y-auto rounded-t-[20px] sm:rounded-[18px] bg-white shadow-2xl border-t sm:border border-[#e7ecf1] flex flex-col"
          >
            <div className="px-4 py-3 border-b border-[#eef1f4] flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold tracking-[1.2px] uppercase text-[#7c3aed] m-0">
                  SELECCIONAR DÍA DE CAMBIO
                </p>
                <p className="text-xs font-semibold text-[#607083] mt-0.5 m-0">
                  Toca el día por el cual cambias (ves tus turnos y emojis).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapPickerOpen(false)}
                aria-label="Cerrar selector"
                className="w-8 h-8 rounded-full bg-[#f1f4f6] text-[#657484] hover:bg-[#e5eaee] grid place-items-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full">
              <div className="px-3 py-2 bg-[#101d2d] text-[#f7fbff] flex items-center justify-between gap-2 border-b border-[#1f3147]">
                <button
                  type="button"
                  onClick={() =>
                    setSwapPickerMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    )
                  }
                  aria-label="Mes anterior"
                  className="w-8 h-8 rounded-lg hover:bg-[#1b2b3d] grid place-items-center text-[#eaf3f7] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <strong className="font-display text-sm sm:text-base font-semibold uppercase tracking-wide">
                  {formatChileDate(swapPickerMonth, { month: 'long', year: 'numeric' })}
                </strong>

                <button
                  type="button"
                  onClick={() =>
                    setSwapPickerMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    )
                  }
                  aria-label="Mes siguiente"
                  className="w-8 h-8 rounded-lg hover:bg-[#1b2b3d] grid place-items-center text-[#eaf3f7] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 bg-[#152436]">
                {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
                  <span
                    key={day}
                    className="text-center uppercase py-1.5 text-[10px] font-bold tracking-wider text-[#9dacbd]"
                  >
                    {day}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 border-t border-[#dbe4ec] bg-[#f6f8fa]">
                {swapPickerDays.map((day) => {
                  const isOrigin = day.iso === selectedDate;
                  const isChosen = day.iso === swapWithDate;
                  const overrideType = day.override?.type || null;
                  const period = day.override?.period || 'full';
                  const baseClass = day.working ? 'work-day' : 'rest-day';
                  const overrideClass =
                    overrideType && (overrideType === 'off' || overrideType === 'extra') && period !== 'full'
                      ? `${baseClass} override-${overrideType}-${period}`
                      : overrideType
                      ? `override-${overrideType}`
                      : baseClass;

                  return (
                    <button
                      key={`sp-${day.iso}`}
                      type="button"
                      disabled={isOrigin}
                      onClick={() => {
                        setSwapWithDate(day.iso);
                        setSwapPickerOpen(false);
                      }}
                      className={`operion-calendar-day !min-h-[60px] sm:!min-h-[68px] ${
                        day.inMonth ? '' : 'muted-day'
                      } ${overrideClass} ${day.isToday ? 'today' : ''} ${
                        isChosen ? '!outline-2 !outline-[#7c3aed] !-outline-offset-2 z-10' : ''
                      } ${isOrigin ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <div className="w-full flex items-center justify-between gap-0.5 relative z-10">
                        {isOrigin ? (
                          <span className="rounded px-1 text-[7px] font-extrabold uppercase bg-[#101d2d] text-white">
                            ORIGEN
                          </span>
                        ) : (
                          <span />
                        )}
                        <span
                          className={`w-5 h-5 rounded-full grid place-items-center text-[11px] font-bold shrink-0 ${
                            isChosen
                              ? 'bg-[#7c3aed] text-white'
                              : day.isToday
                              ? 'bg-[#0d9e91] text-white'
                              : ''
                          }`}
                        >
                          {day.dayNumber}
                        </span>
                      </div>

                      {day.events.length > 0 && (
                        <div className="relative z-10 mt-1 w-full flex flex-wrap items-center justify-center gap-0.5">
                          {day.events.slice(0, 4).map((ev) => (
                            <span
                              key={`spe-${ev.id}`}
                              title={ev.title}
                              className="text-xs sm:text-sm leading-none"
                            >
                              {ev.emoji}
                            </span>
                          ))}
                          {day.events.length > 4 && (
                            <span className="text-[8px] font-bold opacity-75">
                              +{day.events.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Configurar Ciclo 2x2 */}
      {cycleModalOpen && (
        <div
          onClick={() => setCycleModalOpen(false)}
          className="fixed inset-0 z-50 bg-[#101d2d]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitCycle}
            className="w-full sm:max-w-[440px] rounded-t-[20px] sm:rounded-[15px] bg-white p-6 shadow-2xl border border-[#e7ecf1]"
          >
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] m-0">
                  CONFIGURAR TURNOS
                </p>
                <h2 className="text-xl font-semibold text-[#172334] mt-1 m-0">Ciclo 2×2</h2>
              </div>
              <button
                type="button"
                onClick={() => setCycleModalOpen(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full bg-[#f1f4f6] text-[#657484] hover:bg-[#e5eaee] grid place-items-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#6f7f90] mb-4">
              Indica una fecha cuya posición del ciclo conozcas. Desde ahí se calcula el resto del calendario.
            </p>

            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Fecha base
                  <input
                    type="date"
                    required
                    value={anchorDate}
                    onChange={(e) => setAnchorDate(e.target.value)}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] outline-[#13b8a6]"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Corresponde a
                  <select
                    value={anchorCycle}
                    onChange={(e) => setAnchorCycle(e.target.value as ShiftCycle)}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] bg-white outline-[#13b8a6]"
                  >
                    <option value="day1">Día 1</option>
                    <option value="day2">Día 2</option>
                    <option value="rest1">Libre 1</option>
                    <option value="rest2">Libre 2</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Entrada
                  <input
                    type="time"
                    required
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] outline-[#13b8a6]"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Salida
                  <input
                    type="time"
                    required
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] outline-[#13b8a6]"
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="mt-6 w-full rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] py-2.5 text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.25)] transition cursor-pointer"
            >
              Guardar configuración
            </button>
          </form>
        </div>
      )}
    </section>
  );
};
