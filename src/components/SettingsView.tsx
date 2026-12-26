import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Github,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  BookOpen,
} from 'lucide-react';
import type { ActivityLog, ShiftCycle, ShiftSettings } from '../types';
import type { SyncStatus } from '../utils/firebaseSync';

interface SettingsViewProps {
  shiftSettings: ShiftSettings;
  theme: 'light' | 'dark';
  onChangeTheme: (next: 'light' | 'dark') => void;
  onUpdateShiftSettings: (next: ShiftSettings) => void;
  cloudUserEmail: string | null;
  cloudUserName: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  onSignInGoogle: () => Promise<void>;
  onSignInGoogleRedirect: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onForceSync: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  shiftSettings,
  theme,
  onChangeTheme,
  onUpdateShiftSettings,
  cloudUserEmail,
  cloudUserName,
  syncStatus,
  syncError,
  lastSyncedAt,
  onSignInGoogle,
  onSignInGoogleRedirect,
  onSignOutGoogle,
  onForceSync,
  onNotify,
}) => {
  const [status, setStatus] = useState<any>(null);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingService, setTestingService] = useState<'github' | 'supabase' | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [anchorDate, setAnchorDate] = useState(shiftSettings.anchorDate);
  const [anchorCycle, setAnchorCycle] = useState<ShiftCycle>(shiftSettings.anchorCycle);
  const [workStart, setWorkStart] = useState(shiftSettings.workStart);
  const [workEnd, setWorkEnd] = useState(shiftSettings.workEnd);

  const loadSettingsData = async () => {
    setLoading(true);
    try {
      const [credRes, actRes] = await Promise.all([
        fetch('/api/v1/integrations/credentials-status').then((r) => r.json()).catch(() => null),
        fetch('/api/v1/activity').then((r) => r.json()).catch(() => null),
      ]);
      if (credRes?.success) setStatus(credRes.data);
      if (actRes?.success) setActivity((actRes.data || []).slice(0, 8));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettingsData();
  }, []);

  const handleTest = async (service: 'github' | 'supabase') => {
    setTestingService(service);
    try {
      const res = await fetch(`/api/v1/integrations/test-${service}`, { method: 'POST' });
      const data = await res.json();
      if (data.success && data.data) {
        onNotify(data.data.message);
      }
    } catch {
      onNotify(`No se pudo probar la conexión con ${service}.`);
    } finally {
      setTestingService(null);
    }
  };

  const handleSaveShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!anchorDate || workEnd <= workStart) {
      onNotify('Verifica la fecha base y el horario del turno.');
      return;
    }
    onUpdateShiftSettings({ anchorDate, anchorCycle, workStart, workEnd });
    onNotify('Configuración de turnos guardada.');
  };

  const handleGoogleLoginClick = async () => {
    setAuthBusy(true);
    try {
      await onSignInGoogle();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleRedirectClick = async () => {
    setAuthBusy(true);
    try {
      await onSignInGoogleRedirect();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogoutClick = async () => {
    setAuthBusy(true);
    try {
      await onSignOutGoogle();
    } finally {
      setAuthBusy(false);
    }
  };

  const syncBadge =
    syncStatus === 'synced'
      ? { label: 'SINCRONIZADO', cls: 'bg-[#e6f8f4] text-[#078e85]' }
      : syncStatus === 'syncing' || syncStatus === 'connecting'
      ? { label: 'SINCRONIZANDO...', cls: 'bg-[#e8f4fd] text-[#1d6fa5]' }
      : syncStatus === 'error'
      ? { label: 'ERROR REGLAS/RED', cls: 'bg-[#fdecec] text-[#b91c1c]' }
      : { label: 'SOLO LOCAL', cls: 'bg-[#f2f5f7] text-[#6f7f90]' };

  return (
    <section className="mx-auto max-w-[1230px] px-4 sm:px-10 py-6 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold tracking-[1.25px] uppercase text-[#91a0b0] mb-1">
            CONFIGURACIÓN GENERAL · OPERION
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172334] m-0">
            Ajustes e Integraciones
          </h1>
        </div>
        <button
          type="button"
          onClick={loadSettingsData}
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white px-3.5 py-2 text-xs font-bold text-[#172334] hover:bg-[#f6f8fa] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'operion-spinner' : ''}`} />
          Actualizar estado
        </button>
      </div>

      {/* Sincronización en la nube (Firebase Firestore + Google Auth) */}
      <div className="rounded-[14px] bg-white border border-[#b9e7e0] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#e6f8f4] text-[#078e85] grid place-items-center shrink-0">
              {cloudUserEmail ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5" />}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#172334] m-0">
                  Sincronización celular ↔ PC (Firebase)
                </h2>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${syncBadge.cls}`}>
                  {syncBadge.label}
                </span>
              </div>
              <p className="text-xs text-[#6f7f90] m-0 mt-0.5">
                {cloudUserEmail
                  ? `Conectado como ${cloudUserName ? `${cloudUserName} (${cloudUserEmail})` : cloudUserEmail}${
                      lastSyncedAt
                        ? ` · Última sync ${new Date(lastSyncedAt).toLocaleTimeString('es-CL', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''
                    }`
                  : 'Inicia sesión con tu cuenta de Google en el celular y en el PC para sincronizar en tiempo real turnos, notas, emojis y tarjetas guardadas/descartadas.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cloudUserEmail ? (
              <>
                <button
                  type="button"
                  disabled={authBusy || syncStatus === 'syncing'}
                  onClick={onForceSync}
                  className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#b9e7e0] bg-[#f4fdfb] hover:bg-[#e6f8f4] px-3.5 py-2 text-xs font-bold text-[#078e85] transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'operion-spinner' : ''}`} />
                  Sincronizar ahora
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleLogoutClick}
                  className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white hover:bg-[#f6f8fa] px-3.5 py-2 text-xs font-bold text-[#172334] transition cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleLoginClick}
                  className="inline-flex items-center gap-2 rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_6px_12px_rgba(19,184,166,0.22)] transition cursor-pointer"
                >
                  {authBusy ? <Loader2 className="w-4 h-4 operion-spinner" /> : <LogIn className="w-4 h-4" />}
                  Iniciar sesión con Google
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleRedirectClick}
                  className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#dce4ea] bg-white hover:bg-[#f6f8fa] disabled:opacity-60 px-3 py-2 text-xs font-bold text-[#4c5b6e] transition cursor-pointer"
                  title="Usa esta opción si la ventana emergente se cierra sin iniciar sesión"
                >
                  Entrar en esta pestaña
                </button>
              </>
            )}
          </div>
        </div>

        {syncError && (
          <div className="rounded-lg bg-[#fff5f5] border border-[#f5c2c7] px-3.5 py-2.5 text-xs text-[#9b1c1c]">
            {syncError}
          </div>
        )}
      </div>

      {/* Apariencia: Modo Claro / Modo Oscuro opcional */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#e6f8f4] text-[#078e85] grid place-items-center shrink-0">
            {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </span>
          <div>
            <h2 className="text-base font-bold text-[#172334] m-0">Apariencia de la plataforma</h2>
            <p className="text-xs text-[#6f7f90] m-0">
              Cambia entre el modo claro clásico y el modo oscuro en toda la app.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#f2f5f7] p-1 rounded-xl border border-[#e7ecf1]">
          <button
            type="button"
            onClick={() => {
              onChangeTheme('light');
              onNotify('Modo claro activado.');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              theme === 'light'
                ? 'bg-[#13b8a6] text-white shadow-xs'
                : 'text-[#6f7f90] hover:text-[#172334]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Claro
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeTheme('dark');
              onNotify('Modo oscuro activado.');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              theme === 'dark'
                ? 'bg-[#13b8a6] text-white shadow-xs'
                : 'text-[#6f7f90] hover:text-[#172334]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Oscuro
          </button>
        </div>
      </div>

      {/* Tarjetas de estado de integraciones (sin Google Cloud Enterprise) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-lg bg-[#e6f8f4] text-[#078e85] grid place-items-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
              {status?.gemini?.configured ? 'ACTIVA' : 'MODO BASE'}
            </span>
          </div>
          <h3 className="text-sm font-bold text-[#172334] m-0">Gemini API</h3>
          <p className="text-xs text-[#6f7f90] m-0">
            Modelo: {status?.gemini?.model || 'gemini-2.5-flash'}. Impulsa el Asesor IA, IA Aprendizaje y pruebas.
          </p>
        </div>

        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-lg bg-[#f2f5f7] text-[#172334] grid place-items-center">
              <Github className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
              {status?.github?.mode === 'AUTHENTICATED_READ_ONLY' ? 'CON TOKEN' : 'PÚBLICO'}
            </span>
          </div>
          <h3 className="text-sm font-bold text-[#172334] m-0">GitHub (Solo lectura)</h3>
          <p className="text-xs text-[#6f7f90] m-0">
            Usuario: @{status?.github?.username || 'sony0908'}. Permite leer repositorios bajo demanda.
          </p>
          <button
            type="button"
            disabled={testingService === 'github'}
            onClick={() => handleTest('github')}
            className="text-[11px] font-bold text-[#078e85] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            {testingService === 'github' && <Loader2 className="w-3 h-3 operion-spinner" />}
            Probar conexión
          </button>
        </div>

        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-lg bg-[#eeeafe] text-[#6b59cb] grid place-items-center">
              <Database className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f2f5f7] text-[#607083]">
              {status?.supabase?.configured ? 'CONECTADO' : 'LOCAL'}
            </span>
          </div>
          <h3 className="text-sm font-bold text-[#172334] m-0">Supabase PostgreSQL</h3>
          <p className="text-xs text-[#6f7f90] m-0">
            Persistencia remota opcional. Mientras tanto tus turnos y perfiles se guardan en este dispositivo.
          </p>
          <button
            type="button"
            disabled={testingService === 'supabase'}
            onClick={() => handleTest('supabase')}
            className="text-[11px] font-bold text-[#078e85] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            {testingService === 'supabase' && <Loader2 className="w-3 h-3 operion-spinner" />}
            Probar conexión
          </button>
        </div>

        <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-lg bg-[#fff2dd] text-[#d1861e] grid place-items-center">
              <BookOpen className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f8f4] text-[#078e85]">
              PERSONAL
            </span>
          </div>
          <h3 className="text-sm font-bold text-[#172334] m-0">NotebookLM</h3>
          <p className="text-xs text-[#6f7f90] m-0">
            Exportación directa de bibliografía e informes de capacidades para tu cuenta personal.
          </p>
        </div>
      </div>

      {/* Configuración de Turnos 2x2 */}
      <form
        onSubmit={handleSaveShift}
        className="rounded-[14px] bg-white border border-[#e7ecf1] p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#13b8a6]" />
          <h2 className="text-base font-bold text-[#172334] m-0">Ciclo de turnos 2×2 (Inicio)</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Fecha base
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm text-[#172334]"
            />
          </label>
          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Posición en fecha base
            <select
              value={anchorCycle}
              onChange={(e) => setAnchorCycle(e.target.value as ShiftCycle)}
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm text-[#172334] bg-white"
            >
              <option value="day1">Día 1</option>
              <option value="day2">Día 2</option>
              <option value="rest1">Libre 1</option>
              <option value="rest2">Libre 2</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Hora entrada
            <input
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm text-[#172334]"
            />
          </label>
          <label className="grid gap-1 text-xs font-bold text-[#607083]">
            Hora salida
            <input
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#dce4ea] px-3 text-sm text-[#172334]"
            />
          </label>
        </div>

        <button
          type="submit"
          className="rounded-[9px] bg-[#13b8a6] hover:bg-[#078e85] text-white px-4 py-2 text-xs font-bold cursor-pointer"
        >
          Guardar ciclo de turnos
        </button>
      </form>

      {/* Bitácora reciente */}
      <div className="rounded-[14px] bg-white border border-[#e7ecf1] p-5">
        <h2 className="text-base font-bold text-[#172334] mb-3 m-0">Actividad reciente del sistema</h2>
        {activity.length === 0 ? (
          <p className="text-xs text-[#8997a6] m-0">Sin eventos registrados en esta sesión.</p>
        ) : (
          <div className="divide-y divide-[#eef1f4]">
            {activity.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-[#172334]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#13b8a6]" />
                  {item.action}
                </span>
                <span className="text-[#8997a6]">
                  {new Date(item.created_at).toLocaleString('es-CL')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
