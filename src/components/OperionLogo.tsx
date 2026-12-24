import React from 'react';

interface OperionLogoProps {
  className?: string;
  variant?: 'light' | 'dark';
}

/**
 * Emblema vectorial de Operion (anillo orbital + 3 capas isométricas)
 * recreado desde public/operion-logo.png con la paleta oficial navy + teal.
 */
export const OperionLogo: React.FC<OperionLogoProps> = ({
  className = 'w-8 h-8',
  variant = 'light',
}) => {
  const ringStart = variant === 'dark' ? '#55dacd' : '#16c5b2';
  const ringEnd = variant === 'dark' ? '#0d9488' : '#101d2d';
  const orbitStart = variant === 'dark' ? '#99f6e4' : '#13b8a6';
  const orbitEnd = variant === 'dark' ? '#14b8a6' : '#078e85';
  const layerTop = variant === 'dark' ? '#e6fffa' : '#13b8a6';
  const layerMid = variant === 'dark' ? '#5eead4' : '#0d9488';
  const layerBot = variant === 'dark' ? '#14b8a6' : '#172334';

  const uid = variant === 'dark' ? 'dark' : 'light';

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`op-ring-${uid}`} x1="18" y1="16" x2="82" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={ringStart} />
          <stop offset="100%" stopColor={ringEnd} />
        </linearGradient>
        <linearGradient id={`op-orbit-${uid}`} x1="10" y1="78" x2="92" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={orbitEnd} />
          <stop offset="55%" stopColor={orbitStart} />
          <stop offset="100%" stopColor={orbitEnd} />
        </linearGradient>
      </defs>

      {/* Parte trasera de la órbita */}
      <path
        d="M 17 69 C 8 61, 14 45, 31 33"
        stroke={`url(#op-orbit-${uid})`}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Anillo principal "O" */}
      <circle
        cx="50"
        cy="50"
        r="29"
        stroke={`url(#op-ring-${uid})`}
        strokeWidth="10.5"
      />

      {/* 3 capas isométricas centrales */}
      <path
        d="M 50 56 L 64 63 L 50 70 L 36 63 Z"
        fill={layerBot}
        opacity="0.72"
      />
      <path
        d="M 50 47 L 65 54.5 L 50 62 L 35 54.5 Z"
        fill={layerMid}
        opacity="0.9"
      />
      <path
        d="M 50 35 L 66 43.5 L 50 52 L 34 43.5 Z"
        fill={layerTop}
      />

      {/* Trazo frontal dinámico de la órbita */}
      <path
        d="M 15 71 C 28 77, 66 59, 86 32 C 93 22, 87 13, 72 17"
        stroke={`url(#op-orbit-${uid})`}
        strokeWidth="4.6"
        strokeLinecap="round"
      />
    </svg>
  );
};
