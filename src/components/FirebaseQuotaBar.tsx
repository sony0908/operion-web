import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ExternalLink,
  Flame,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  computeQuotaMetrics,
  FIREBASE_QUOTA_LIMITS,
  getFirebaseQuotaState,
  resetFirebaseQuota,
  subscribeFirebaseQuota,
  type FirebaseQuotaState,
} from '../utils/firebaseQuota';

interface FirebaseQuotaBarProps {
  onNotify?: (msg: string) => void;
}

export const FirebaseQuotaBar: React.FC<FirebaseQuotaBarProps> = ({ onNotify }) => {
  const [state, setState] = useState<FirebaseQuotaState>(() => getFirebaseQuotaState());
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setState(getFirebaseQuotaState());
    return subscribeFirebaseQuota((next) => setState(next));
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const { metrics, highestUsedPct, overallRemainingPct } = useMemo(
    () => computeQuotaMetrics(state),
    [state]
  );

  const tone =
    highestUsedPct >= 85
      ? {
          bar: 'bg-rose-500',
          badge: 'bg-rose-50 text-rose-700 border-rose-200',
          dot: 'bg-rose-500',
          label: 'Cerca del límite',
        }
      : highestUsedPct >= 60
        ? {
            bar: 'bg-amber-500',
            badge: 'bg-amber-50 text-amber-800 border-amber-200',
            dot: 'bg-amber-500',
            label: 'Uso moderado',
          }
        : {
            bar: 'bg-[#13b8a6]',
            badge: 'bg-[#edf9f7] text-[#07766f] border-[#c4ede8]',
            dot: 'bg-[#13b8a6]',
            label: 'Dentro de capa gratis',
          };

  const remainingLabel =
    overallRemainingPct >= 99.95
      ? '99.9%'
      : overallRemainingPct >= 10
        ? `${overallRemainingPct.toFixed(1)}%`
        : `${overallRemainingPct.toFixed(2)}%`;

  const handleReset = () => {
    resetFirebaseQuota();
    onNotify?.('Contador local de capa gratuita reiniciado.');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Ver consumo restante de la capa gratuita de Firebase"
        className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl border text-[11px] sm:text-xs font-medium transition cursor-pointer hover:brightness-[0.98] ${tone.badge}`}
      >
        <Flame className="w-3.5 h-3.5 shrink-0" />
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="hidden md:inline font-semibold">Firebase gratis:</span>
          <div
            className="hidden sm:block w-16 md:w-24 h-2 rounded-full bg-white/80 overflow-hidden border border-black/5"
            title={`Te queda aprox. ${remainingLabel} de la capa gratuita`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
              style={{ width: `${Math.max(2, Math.min(100, overallRemainingPct))}%` }}
            />
          </div>
          <span className="font-bold tabular-nums whitespace-nowrap">
            {remainingLabel}
            <span className="hidden sm:inline"> libre</span>
          </span>
        </div>
        <ChevronDown
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[calc(100vw-24px)] max-w-[360px] rounded-2xl border border-[#e7ecf1] bg-white shadow-2xl p-4 z-50 text-[#172334]">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#eef2f6]">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#172334]">
                <Flame className="w-4 h-4 text-[#efaa3c]" />
                <span>Capa gratuita Firebase Blaze</span>
              </div>
              <p className="text-[11px] text-[#7e8b9d] mt-0.5 m-0">
                Estimación en tiempo real ({state.monthKey}) · {tone.label}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#edf9f7] text-[#07766f] border border-[#c4ede8]">
              <ShieldCheck className="w-3 h-3" />
              maxInstances: {FIREBASE_QUOTA_LIMITS.maxInstances}
            </span>
          </div>

          <div className="py-3 space-y-3">
            {metrics.map((m) => {
              const barColor =
                m.usedPct >= 85
                  ? 'bg-rose-500'
                  : m.usedPct >= 60
                    ? 'bg-amber-500'
                    : 'bg-[#13b8a6]';

              return (
                <div key={m.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#172334]">{m.label}</span>
                    <span className="text-[#7e8b9d] font-medium">{m.periodLabel}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#eef2f6] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(m.usedPct > 0 ? 1.5 : 0, m.usedPct))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#5e6e82] tabular-nums">
                    <span>
                      Usado: <strong className="text-[#172334]">{m.usedFormatted}</strong> / {m.limitFormatted}
                    </span>
                    <span className="font-semibold text-[#078e85]">
                      Quedan {m.remainingFormatted}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#eef2f6] space-y-2.5">
            <p className="text-[10.5px] leading-relaxed text-[#7e8b9d] m-0">
              Este medidor estima el consumo desde tu navegador para ayudarte a no salir de la cuota gratis. Para el consumo oficial facturable, revisa Firebase Console.
            </p>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#e7ecf1] bg-[#f6f8fa] hover:bg-[#eaf3f7] text-[11px] font-semibold text-[#172334] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar contador
              </button>
              <a
                href="https://console.firebase.google.com/project/operion-48959/usage"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#101d2d] hover:bg-[#1a2e45] text-[11px] font-semibold text-white no-underline transition"
              >
                Firebase Console
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
