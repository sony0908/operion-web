import type {
  DayEntry,
  PersonalArea,
  PersonalReminder,
  PersonalTask,
  ShiftCycle,
  ShiftOverrideEntry,
  ShiftOverrideType,
  ShiftSettings,
} from '../types';

export const SHIFT_STORE_KEY = 'operion-dashboard-v1';

export function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function plusDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/**
 * Construye fecha local a las 12:00 para evitar desfases por cambio de horario en Chile.
 */
export function parseLocalDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

export function dateKeyFromDateTime(dateTime: string): string {
  return toISO(new Date(dateTime));
}

export function formatChileDate(date: Date, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('es-CL', opts).format(date);
}

export function cycleIndex(cycle: ShiftCycle): number {
  return { day1: 0, day2: 1, rest1: 2, rest2: 3 }[cycle] ?? 0;
}

export function cycleLabel(cycle: ShiftCycle): string {
  return { day1: 'Día 1', day2: 'Día 2', rest1: 'Libre 1', rest2: 'Libre 2' }[cycle] ?? 'Día 1';
}

export function shiftForDate(dateString: string, settings: ShiftSettings): string {
  const anchor = parseLocalDate(settings.anchorDate);
  const target = parseLocalDate(dateString);
  const diff = Math.round((target.getTime() - anchor.getTime()) / 86400000);
  const slot = (((diff + cycleIndex(settings.anchorCycle)) % 4) + 4) % 4;
  return ['Día 1', 'Día 2', 'Libre 1', 'Libre 2'][slot];
}

export function isWorkShift(dateString: string, settings: ShiftSettings): boolean {
  const s = shiftForDate(dateString, settings);
  return s === 'Día 1' || s === 'Día 2';
}

export function areaLabel(area: PersonalArea): string {
  return { work: 'Trabajo', personal: 'Personal', university: 'Universidad', health: 'Salud' }[area] || 'Personal';
}

export interface LocalCalendarState {
  tasks: PersonalTask[];
  reminders: PersonalReminder[];
  dayEntries: DayEntry[];
  shiftOverrides: Record<string, ShiftOverrideEntry>;
  shiftSettings: ShiftSettings;
}

const LEGACY_SEED_TASK_TITLES = new Set([
  'Preparar colación para el turno',
  'Revisar pendientes de proyectos',
  'Preparar comida y agua para el turno',
  'Revisar pendientes críticos antes de salir',
  'Procesar capturas del Inbox',
  'Avanzar una tarea de Ciberseguridad',
  'Registrar energía y ánimo del día',
]);

const LEGACY_SEED_REMINDER_TITLES = new Set([
  'Revisar relevo de turno',
  'Control niño sano',
  'Revisar parte del trabajo',
  'Aniversario',
]);

export function getDefaultCalendarState(): LocalCalendarState {
  return {
    tasks: [],
    reminders: [],
    dayEntries: [],
    shiftOverrides: {},
    shiftSettings: {
      anchorDate: todayISO(),
      anchorCycle: 'day1',
      workStart: '08:00',
      workEnd: '20:00',
    },
  };
}

function normalizeOverrides(raw: any): Record<string, ShiftOverrideEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, ShiftOverrideEntry> = {};
  for (const [dateKey, val] of Object.entries(raw)) {
    if (typeof val === 'string' && (val === 'off' || val === 'swap' || val === 'extra')) {
      result[dateKey] = { type: val as ShiftOverrideType };
    } else if (val && typeof val === 'object' && 'type' in val) {
      const entry = val as ShiftOverrideEntry;
      if (entry.type === 'off' || entry.type === 'swap' || entry.type === 'extra') {
        result[dateKey] = entry;
      }
    }
  }
  return result;
}

export function loadCalendarState(): LocalCalendarState {
  const defaults = getDefaultCalendarState();
  try {
    const raw = localStorage.getItem(SHIFT_STORE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    const cleanedTasks = Array.isArray(saved.tasks)
      ? saved.tasks.filter(
          (t: any) => !(typeof t?.id === 'number' && t.id <= 20 && LEGACY_SEED_TASK_TITLES.has(t.title))
        )
      : [];
    const cleanedReminders = Array.isArray(saved.reminders)
      ? saved.reminders.filter(
          (r: any) => !(typeof r?.id === 'number' && r.id <= 20 && LEGACY_SEED_REMINDER_TITLES.has(r.title))
        )
      : [];

    return {
      tasks: cleanedTasks,
      reminders: cleanedReminders,
      dayEntries: Array.isArray(saved.dayEntries) ? saved.dayEntries : [],
      shiftOverrides: normalizeOverrides(saved.shiftOverrides),
      shiftSettings: {
        ...defaults.shiftSettings,
        ...(saved.shiftSettings || {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveCalendarState(state: LocalCalendarState): void {
  try {
    localStorage.setItem(SHIFT_STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
