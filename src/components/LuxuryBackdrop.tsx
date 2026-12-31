import React from 'react';

/** Subtle fixed geometric pharmaceutical shapes & molecular vector watermarks across the app canvas */
export const LuxuryBackdrop: React.FC = () => {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 no-print"
      aria-hidden="true"
    >
      {/* Top-right architectural orbital rings & molecular hexagon cluster */}
      <svg
        viewBox="0 0 420 420"
        className="absolute -top-24 -right-24 w-[360px] h-[360px] sm:w-[460px] sm:h-[460px] text-teal-700/[0.06] dark:text-teal-300/[0.06]"
        fill="none"
      >
        <circle cx="290" cy="130" r="145" stroke="currentColor" strokeWidth="1" />
        <circle cx="290" cy="130" r="195" stroke="#c29b4d" strokeOpacity="0.28" strokeWidth="0.9" strokeDasharray="4 6" />
        <circle cx="290" cy="130" r="95" stroke="currentColor" strokeWidth="0.9" />
        {/* Molecular hex lattice */}
        <path
          d="M210 115l28-16 28 16v32l-28 16-28-16v-32z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M266 147l28-16 28 16v32l-28 16-28-16v-32z"
          stroke="#c29b4d"
          strokeOpacity="0.4"
          strokeWidth="1.1"
        />
        <path
          d="M210 179l28-16 28 16v32l-28 16-28-16v-32z"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle cx="210" cy="115" r="3" fill="#c29b4d" fillOpacity="0.45" />
        <circle cx="266" cy="147" r="3" fill="currentColor" />
        <circle cx="322" cy="147" r="2.5" fill="#c29b4d" fillOpacity="0.45" />
        <circle cx="266" cy="211" r="2.5" fill="currentColor" />
      </svg>

      {/* Bottom-left delicate medical crest / diamond watermark */}
      <svg
        viewBox="0 0 380 380"
        className="absolute -bottom-24 -left-24 w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] text-teal-800/[0.045] dark:text-teal-300/[0.045]"
        fill="none"
      >
        <path
          d="M190 36L344 190L190 344L36 190L190 36Z"
          stroke="currentColor"
          strokeWidth="1"
        />
        <path
          d="M190 78L302 190L190 302L78 190L190 78Z"
          stroke="#c29b4d"
          strokeOpacity="0.32"
          strokeWidth="0.9"
          strokeDasharray="3 5"
        />
        <path
          d="M190 120c38.66 0 70 31.34 70 70s-31.34 70-70 70-70-31.34-70-70 31.34-70 70-70z"
          stroke="currentColor"
          strokeWidth="1.1"
        />
        {/* Minimalist clinical cross emblem */}
        <path
          d="M178 164h24v14h14v24h-14v14h-24v-14h-14v-24h14v-14z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>

      {/* Subtle fine hexagonal tiling along outer edges */}
      <svg className="absolute inset-0 w-full h-full opacity-[0.025] dark:opacity-[0.03]" aria-hidden="true">
        <defs>
          <pattern
            id="pharma-hex-watermark"
            width="64"
            height="56"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M16 0l16 9.2v18.4L16 36.8 0 27.6V9.2L16 0zm32 28l16 9.2v18.4L48 64.8 32 55.6V37.2L48 28z"
              fill="none"
              stroke="#0f766e"
              strokeWidth="0.8"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#pharma-hex-watermark)" />
      </svg>
    </div>
  );
};

/** Small decorative molecular watermark SVG tucked cleanly inside luxury cards/headers */
export const CardMolecularWatermark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 180 120"
    className={`pointer-events-none select-none ${className}`}
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M108 18l22 12.7v25.4L108 68.8 86 56.1V30.7L108 18z"
      stroke="currentColor"
      strokeWidth="1.1"
    />
    <path
      d="M152 43.4l22 12.7v25.4l-22 12.7-22-12.7V56.1l22-12.7z"
      stroke="#c29b4d"
      strokeOpacity="0.65"
      strokeWidth="1.05"
    />
    <path
      d="M64 43.4l22 12.7v25.4L64 94.2 42 81.5V56.1L64 43.4z"
      stroke="currentColor"
      strokeWidth="0.95"
    />
    <path d="M130 56.1l-22-12.7" stroke="currentColor" strokeWidth="0.8" strokeOpacity="0.55" />
    <circle cx="108" cy="18" r="2.6" fill="#c29b4d" fillOpacity="0.7" />
    <circle cx="130" cy="30.7" r="2.2" fill="currentColor" />
    <circle cx="86" cy="56.1" r="2.5" fill="#c29b4d" fillOpacity="0.7" />
    <circle cx="152" cy="43.4" r="2.2" fill="currentColor" />
    <circle cx="42" cy="81.5" r="2" fill="currentColor" />
  </svg>
);
