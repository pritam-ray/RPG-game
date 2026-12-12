import React from 'react';

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
};

export function BrandDieIcon({ size = 22 }) {
  return (
    <svg {...iconProps} width={size} height={size}>
      <polygon points="12 2 21 7 21 17 12 22 3 17 3 7" />
      <polygon points="12 2 18 15 6 15" />
      <line x1="3" y1="7" x2="12" y2="2" />
      <line x1="12" y1="22" x2="18" y2="15" />
      <line x1="12" y1="22" x2="6" y2="15" />
    </svg>
  );
}

export function ThemeIcon({ themeId }) {
  switch (themeId) {
    case 'medieval-fantasy':
      return (
        <svg {...iconProps} width={22} height={22}>
          <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
          <path d="m13 19 6-6" />
          <path d="m16 16 4 4" />
          <path d="m19 21 2-2" />
        </svg>
      );
    case 'sci-fi-space':
      return (
        <svg {...iconProps} width={22} height={22}>
          <circle cx="12" cy="12" r="4" />
          <ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-30 12 12)" />
        </svg>
      );
    case 'horror-gothic':
      return (
        <svg {...iconProps} width={22} height={22}>
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
          <path d="M16 5v3" />
          <path d="M14.5 6.5h3" />
        </svg>
      );
    case 'cyberpunk':
      return (
        <svg {...iconProps} width={22} height={22}>
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'post-apocalyptic':
      return (
        <svg {...iconProps} width={22} height={22}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="2" />
          <path d="M12 7V3.5M7.7 14.5l-3 1.8M16.3 14.5l3 1.8" />
        </svg>
      );
    case 'steampunk':
      return (
        <svg {...iconProps} width={22} height={22}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
          <circle cx="12" cy="12" r="7" />
        </svg>
      );
    default:
      return <BrandDieIcon size={22} />;
  }
}

export function HeartIcon() {
  return (
    <svg {...iconProps} width={15} height={15}>
      <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />
    </svg>
  );
}

export function SparkIcon() {
  return (
    <svg {...iconProps} width={15} height={15}>
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
    </svg>
  );
}

export function TrophyIcon() {
  return (
    <svg {...iconProps} width={15} height={15}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16M10 14.7V17c0 .5-.5.9-1 1.1-.7.4-1.5 1.1-1.5 2.9h9c0-1.8-.8-2.5-1.5-2.9-.5-.2-1-.6-1-1.1v-2.3" />
      <path d="M6 4h12v5a6 6 0 0 1-12 0V4Z" />
    </svg>
  );
}

export function BagIcon() {
  return (
    <svg {...iconProps} width={15} height={15}>
      <path d="M6 7h12l1 13H5L6 7Z" />
      <path d="M9 7V5a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

export function QuillIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <path d="M20.2 3.8a5.5 5.5 0 0 0-7.8 0L4 12.2V20h7.8l8.4-8.4a5.5 5.5 0 0 0 0-7.8Z" />
      <path d="m15 5-9 9" />
    </svg>
  );
}

export function ChevronIcon({ open }) {
  return (
    <svg
      {...iconProps}
      width={16}
      height={16}
      style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function UsersIcon() {
  return (
    <svg {...iconProps} width={15} height={15}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
