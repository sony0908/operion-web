import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Settings2, X } from 'lucide-react';
import type { PersonalArea, PersonalReminder, PersonalTask, ShiftCycle, ShiftSettings } from '../types';
import {
  cycleLabel,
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
  onUpdateShiftSettings: (next: ShiftSettings) => void;
  onAddEntry: (entry: {
    type: 'task' | 'reminder';
    title: string;
    area: PersonalArea;
    dateTime: string;
  }) => void;
  onNotify: (msg: string) => void;
}

export const HomeCalendarView: React.FC<HomeCalendarViewProps> = ({
  shiftSettings,
  tasks,
  reminders,
  onUpdateShiftSettings,
  onAddEntry,
  onNotify,
}) => {
  const [displayedMonth, setDisplayedMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Modal Añadir
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryType, setEntryType] = useState<'task' | 'reminder'>('task');
  const [entryArea, setEntryArea] = useState<PersonalArea>('personal');
  const [entryDate, setEntryDate] = useState('');

  // Modal Configurar Ciclo 2x2
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [anchorDate, setAnchorDate] = useState(shiftSettings.anchorDate);
  const [anchorCycle, setAnchorCycle] = useState<ShiftCycle>(shiftSettings.anchorCycle);
  const [workStart, setWorkStart] = useState(shiftSettings.workStart);
  const [workEnd, setWorkEnd] = useState(shiftSettings.workEnd);

  const today = todayISO();

  const calendarDays = useMemo(() => {
    const startOffset = (displayedMonth.getDay() + 6) % 7;
    const start = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), 1 - startOffset);

    return Array.from({ length: 42 }, (_, idx) => {
      const date = new Date(start);
      date.setDate(start.getDate() + idx);
      const iso = toISO(date);
      const inMonth = date.getMonth() === displayedMonth.getMonth();
      const shift = shiftForDate(iso, shiftSettings);
      const working = isWorkShift(iso, shiftSettings);

      const dayReminders = reminders.filter((r) => dateKeyFromDateTime(r.when) === iso);
      const dayTasks = tasks.filter((t) => !t.done && t.due === iso);

      return {
        iso,
        dayNumber: date.getDate(),
        inMonth,
        shift,
        working,
        isToday: iso === today,
        events: [
          ...dayReminders.map((r) => ({ id: `r-${r.id}`, type: 'reminder' as const, title: r.title })),
          ...dayTasks.map((t) => ({ id: `t-${t.id}`, type: 'task' as const, title: t.title })),
        ],
      };
    });
  }, [displayedMonth, shiftSettings, tasks, reminders, today]);

  const handleOpenCycleModal = () => {
    setAnchorDate(shiftSettings.anchorDate);
    setAnchorCycle(shiftSettings.anchorCycle);
    setWorkStart(shiftSettings.workStart);
    setWorkEnd(shiftSettings.workEnd);
    setCycleModalOpen(true);
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryTitle.trim()) return;
    onAddEntry({
      type: entryType,
      title: entryTitle.trim(),
      area: entryArea,
      dateTime: entryDate,
    });
    setEntryTitle('');
    setEntryDate('');
    setEntryModalOpen(false);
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
  const baseStatusText = `Base ${formatChileDate(parseLocalDate(shiftSettings.anchorDate), {
    day: '2-digit',
    month: 'short',
  })} · ${cycleLabel(shiftSettings.anchorCycle)} · ${shiftSettings.workStart}–${shiftSettings.workEnd}`;

  return (
    <section className="mx-auto max-w-[1230px] px-5 sm:px-10 py-8 sm:py-11">
      {/* Encabezado minimalista: Calendario de turnos + Botón Añadir en verde */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            PLANIFICACIÓN · CICLO 2×2
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0">
            Calendario de turnos
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenCycleModal}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#b9e7e0] bg-[#f4fdfb] px-3.5 py-2.5 text-xs font-bold text-[#078e85] hover:bg-[#e5faf6] transition cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Configurar ciclo
          </button>

          <button
            type="button"
            onClick={() => setEntryModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] px-4 py-2.5 text-sm font-bold text-white shadow-[0_6px_14px_rgba(19,184,166,0.28)] transition cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            Añadir
          </button>
        </div>
      </div>

      {/* Calendario fiel a operion-app */}
      <div className="operion-calendar-card">
        <div className="min-h-[72px] px-4 sm:px-5 py-3.5 text-[#f7fbff] grid grid-cols-1 md:grid-cols-3 items-center gap-3 border-b border-[#3a4959]">
          <span className="hidden md:block text-[9px] tracking-[1.2px] font-bold text-[#aebccc]">
            TURNO · AGENDA · RECORDATORIOS
          </span>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                setDisplayedMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
              }
              aria-label="Mes anterior"
              className="w-8 h-8 rounded-[7px] hover:bg-[#3a4959] grid place-items-center text-[#f6f2e9] transition cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <strong className="min-w-[185px] text-center font-display text-lg sm:text-2xl font-semibold uppercase tracking-wide">
              {monthTitle}
            </strong>

            <button
              type="button"
              onClick={() =>
                setDisplayedMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
              }
              aria-label="Mes siguiente"
              className="w-8 h-8 rounded-[7px] hover:bg-[#3a4959] grid place-items-center text-[#f6f2e9] transition cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <span className="hidden md:block text-right text-[10px] tracking-[1px] font-bold text-[#81e1d4]">
            {baseStatusText}
          </span>
        </div>

        <div className="grid grid-cols-7 bg-[#263342]">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
            <span
              key={day}
              className="text-center uppercase py-3 text-[10px] sm:text-[11px] font-bold tracking-wider text-[#b5c0cd]"
            >
              {day}
            </span>
          ))}
        </div>

        <div className="operion-calendar-grid">
          {calendarDays.map((day) => (
            <div
              key={day.iso}
              className={`operion-calendar-day ${day.inMonth ? '' : 'muted-day'} ${
                day.working ? 'work-day' : 'rest-day'
              } ${day.isToday ? 'today' : ''}`}
            >
              <span
                className={`w-6 h-6 rounded-full grid place-items-center ml-auto text-xs sm:text-sm font-bold ${
                  day.isToday ? 'bg-[#0d9e91] text-white' : ''
                }`}
              >
                {day.dayNumber}
              </span>

              <span className="pointer-events-none absolute inset-0 grid place-items-center pt-4 font-display text-lg sm:text-2xl font-medium opacity-85">
                {day.working ? 'T' : ''}
                <small className="absolute bottom-2 left-2 font-sans text-[8px] sm:text-[9px] font-bold uppercase tracking-wider opacity-85">
                  {day.shift}
                  {day.working ? ` · ${shiftSettings.workStart}` : ''}
                </small>
              </span>

              <div className="relative z-10 mt-1 grid gap-1">
                {day.events.slice(0, 2).map((ev) => (
                  <span
                    key={ev.id}
                    className={`truncate rounded px-1.5 py-0.5 text-[9px] sm:text-[10px] font-bold shadow-xs ${
                      ev.type === 'reminder'
                        ? 'bg-[#ffeff7]/90 text-[#802143]'
                        : 'bg-[#e8fffb]/90 text-[#07685f]'
                    }`}
                  >
                    {ev.type === 'reminder' ? '♧ ' : '✓ '}
                    {ev.title}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Leyenda del calendario */}
      <div className="mt-3.5 flex flex-wrap items-center gap-4 text-xs text-[#8391a1]">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-[2px] bg-[#ed8ebc] inline-block" />
          Turno {shiftSettings.workStart}–{shiftSettings.workEnd}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-[2px] bg-[#d4e0ed] inline-block border border-[#c0cedd]" />
          Libre / descanso
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-[2px] bg-[#db6695] inline-block" />
          Recordatorio
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-[2px] bg-[#13b8a6] inline-block" />
          Tarea
        </span>
      </div>

      {/* Modal Añadir Tarea / Recordatorio */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#101d2d]/50 backdrop-blur-[1px] grid place-items-center p-4">
          <form
            onSubmit={handleSubmitEntry}
            className="w-full max-w-[440px] rounded-[15px] bg-white p-6 shadow-2xl border border-[#e7ecf1]"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] m-0">
                  {entryType === 'task' ? 'NUEVA TAREA' : 'NUEVO RECORDATORIO'}
                </p>
                <h2 className="text-xl font-semibold text-[#172334] mt-1 m-0">
                  {entryType === 'task' ? '¿Qué quieres hacer?' : '¿Qué necesitas recordar?'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full bg-[#f1f4f6] text-[#657484] hover:bg-[#e5eaee] grid place-items-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                Nombre
                <input
                  type="text"
                  maxLength={90}
                  required
                  value={entryTitle}
                  onChange={(e) => setEntryTitle(e.target.value)}
                  placeholder="Ej. Comprar comida para el turno"
                  className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] outline-[#13b8a6]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Tipo
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as 'task' | 'reminder')}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] bg-white outline-[#13b8a6]"
                  >
                    <option value="task">Tarea</option>
                    <option value="reminder">Recordatorio</option>
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                  Área
                  <select
                    value={entryArea}
                    onChange={(e) => setEntryArea(e.target.value as PersonalArea)}
                    className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] bg-white outline-[#13b8a6]"
                  >
                    <option value="personal">Personal</option>
                    <option value="work">Trabajo</option>
                    <option value="university">Universidad</option>
                    <option value="health">Salud</option>
                  </select>
                </label>
              </div>

              <label className="grid gap-1.5 text-xs font-bold text-[#607083]">
                Fecha y hora (opcional)
                <input
                  type="datetime-local"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="min-h-[41px] w-full rounded-lg border border-[#dce4ea] px-3 py-2 text-sm font-medium text-[#172334] outline-[#13b8a6]"
                />
              </label>
            </div>

            <button
              type="submit"
              className="mt-6 w-full rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] py-2.5 text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.25)] transition cursor-pointer"
            >
              Guardar en Operion
            </button>
          </form>
        </div>
      )}

      {/* Modal Configurar Ciclo 2x2 */}
      {cycleModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#101d2d]/50 backdrop-blur-[1px] grid place-items-center p-4">
          <form
            onSubmit={handleSubmitCycle}
            className="w-full max-w-[440px] rounded-[15px] bg-white p-6 shadow-2xl border border-[#e7ecf1]"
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
