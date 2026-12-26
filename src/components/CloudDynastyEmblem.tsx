interface CloudDynastyEmblemProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Original sovereign geometric emblem for Cloud Dynasty:
 * Outer celestial ring, orbital meridian arc, stepped sovereign spire,
 * and zenith infinity star in Dynasty Gold & Royal Platinum.
 */
export function CloudDynastyEmblem({
  size = 28,
  className = '',
  animated = true,
}: CloudDynastyEmblemProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cdEmblemGold" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E4CB95" />
          <stop offset="55%" stopColor="#C8A96B" />
          <stop offset="100%" stopColor="#8F6B29" />
        </linearGradient>
        <linearGradient id="cdEmblemPlatinum" x1="8" y1="32" x2="56" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#AAB7C8" stopOpacity="0.25" />
          <stop offset="50%" stopColor="#F4F3EF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#AAB7C8" stopOpacity="0.25" />
        </linearGradient>
      </defs>

      {/* Outer celestial boundary ring */}
      <circle
        cx="32"
        cy="32"
        r="27"
        stroke="url(#cdEmblemPlatinum)"
        strokeWidth="1"
        strokeOpacity="0.55"
      />

      {/* Slowly orbiting meridian dashed arc */}
      <circle
        cx="32"
        cy="32"
        r="23"
        stroke="#C8A96B"
        strokeWidth="0.75"
        strokeOpacity="0.35"
        strokeDasharray="3 7"
        className={animated ? 'cd-orbit' : undefined}
      />

      {/* Sovereign cloud horizon arcs */}
      <path
        d="M13 38C18.5 34.5 25 32.8 32 32.8C39 32.8 45.5 34.5 51 38"
        stroke="url(#cdEmblemPlatinum)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M17 43C21.8 40.4 26.8 39.2 32 39.2C37.2 39.2 42.2 40.4 47 43"
        stroke="url(#cdEmblemGold)"
        strokeWidth="1"
        strokeOpacity="0.7"
        strokeLinecap="round"
      />

      {/* Original Dynasty sovereign spire / diamond */}
      <path
        d="M32 13L43 29.5L32 47L21 29.5L32 13Z"
        stroke="url(#cdEmblemGold)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 19L37.5 29.5L32 39L26.5 29.5L32 19Z"
        fill="url(#cdEmblemGold)"
        fillOpacity="0.16"
        stroke="url(#cdEmblemPlatinum)"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />

      {/* Zenith infinity star */}
      <circle cx="32" cy="9" r="1.8" fill="#F4F3EF" />
      <circle cx="32" cy="29.5" r="1.7" fill="url(#cdEmblemGold)" />
    </svg>
  );
}
