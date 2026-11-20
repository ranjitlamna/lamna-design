import type { ReactNode } from 'react';

/**
 * Tool glyphs drawn to the SketchUp Large Tool Set shapes (arrow, pencil
 * line, tape, paint bucket, push/pull, orbit, …). Original artwork — not
 * Trimble's icon files.
 */
function Glyph({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function SuSelect({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path
        fill="currentColor"
        stroke="none"
        d="M5 3.2 5 16.4 8.7 12.8 13.4 20.6 15.6 19.4 10.9 11.6 16.6 11.2 Z"
      />
    </Glyph>
  );
}

/** SketchUp Line — pencil laying down a straight stroke. */
export function SuLine({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3 19.2 12.4 9.8" />
      <path d="M12 10.2 15.2 7 18.6 10.4 15.4 13.6 Z" fill="#f5c542" stroke="currentColor" strokeWidth={1.2} />
      <path d="M15.2 7 16.7 5.5 20.1 8.9 18.6 10.4" fill="#e09b1d" stroke="currentColor" strokeWidth={1.2} />
      <path d="M12 10.2 13.2 11.4" strokeWidth={2.2} />
    </Glyph>
  );
}

/** 3-point arc — the Arc tool, with the three pick points. */
export function SuArc({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4 16.5 C4 8 20 8 20 16.5" />
      <circle cx="4" cy="16.5" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="8.2" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="20" cy="16.5" r="1.35" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

/** 2-point arc — endpoints only. */
export function SuArc2({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4 16.5 C8 7.5 16 7.5 20 16.5" />
      <circle cx="4" cy="16.5" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="20" cy="16.5" r="1.35" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function SuMove({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 5.2 V18.8 M5.2 12 H18.8" />
      <path fill="currentColor" stroke="none" d="M12 2.6 9.3 6.1 H14.7 Z" />
      <path fill="currentColor" stroke="none" d="M12 21.4 9.3 17.9 H14.7 Z" />
      <path fill="currentColor" stroke="none" d="M2.6 12 6.1 9.3 V14.7 Z" />
      <path fill="currentColor" stroke="none" d="M21.4 12 17.9 9.3 V14.7 Z" />
    </Glyph>
  );
}

export function SuRotate({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 5.2 a6.8 6.8 0 1 1 -5.9 3.4" />
      <path fill="currentColor" stroke="none" d="M4.6 3.6 4.2 8.2 8.6 6.6 Z" />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function SuScale({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="6.5" y="6.5" width="11" height="11" />
      <rect x="4.2" y="4.2" width="3.2" height="3.2" fill="currentColor" stroke="none" />
      <rect x="16.6" y="4.2" width="3.2" height="3.2" fill="currentColor" stroke="none" />
      <rect x="4.2" y="16.6" width="3.2" height="3.2" fill="currentColor" stroke="none" />
      <rect x="16.6" y="16.6" width="3.2" height="3.2" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

/** Push/Pull — box with the face arrow. */
export function SuPushPull({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 8.2 18.6 11.6 12 15 5.4 11.6 Z" />
      <path d="M5.4 11.6 V17.2 L12 20.6 V15" />
      <path d="M18.6 11.6 V17.2 L12 20.6" />
      <path d="M12 8.2 V3.4" stroke="#dc2626" />
      <path fill="#dc2626" stroke="none" d="M12 2.2 9.7 5.2 H14.3 Z" />
    </Glyph>
  );
}

export function SuTape({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="2.4" y="7.2" width="8.6" height="9.2" rx="1.6" fill="#4b5563" stroke="currentColor" strokeWidth={1.2} />
      <circle cx="6.7" cy="11.8" r="1.7" fill="#f8fafc" stroke="currentColor" strokeWidth={1.1} />
      <rect x="10.6" y="10.5" width="9.2" height="2.6" fill="#f5d76e" stroke="currentColor" strokeWidth={1.1} />
      <path d="M19.6 9.4 V14.2" strokeWidth={1.8} />
    </Glyph>
  );
}

export function SuPaint({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M7.2 11.2 H16.2 L15 19.2 H8.4 Z" fill="#e5e7eb" stroke="currentColor" strokeWidth={1.3} />
      <path d="M7.2 11.2 C7.6 7.4 15.8 7.4 16.2 11.2" />
      <path d="M14.6 8.4 18.2 4.8" />
      <path d="M10.2 19.2 c0 1.8 2.4 2.2 2.4.2" fill="#2563eb" stroke="#2563eb" strokeWidth={1.2} />
    </Glyph>
  );
}

export function SuComponent({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 3.4 20 7.8 12 12.2 4 7.8 Z" fill="currentColor" fillOpacity={0.14} />
      <path d="M12 3.4 20 7.8 12 12.2 4 7.8 Z" />
      <path d="M4 7.8 V16.2 L12 20.6 V12.2" />
      <path d="M20 7.8 V16.2 L12 20.6" />
    </Glyph>
  );
}

/** Follow Me — profile swept along a path. */
export function SuFollowMe({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.4 17.2 V8.2 H8.2" strokeWidth={2.1} />
      <path d="M8.2 8.2 C13.2 8.2 14.2 13 18.6 16.4" />
      <path fill="currentColor" stroke="none" d="M16.2 14.8 19.2 16.5 16.4 18.6 Z" />
    </Glyph>
  );
}

export function SuFreehand({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3 15.5 C5.2 15.5 6 9 9.2 9 S12.4 16 15.2 13.2 18 8 21 9.5" />
    </Glyph>
  );
}

export function SuSpline({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.5 16.5 C7 16.5 8 7.5 12 7.5 S17 16.5 20.5 10" />
      <circle cx="3.5" cy="16.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="10" r="1.2" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function SuPolyline({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.5 17 8.2 7.5 14 13.5 20.5 5.5" />
      <circle cx="3.5" cy="17" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8.2" cy="7.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="14" cy="13.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="5.5" r="1.15" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function SuSketchFace({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.5 16.5 9 6.5 H18.5 L13 16.5 Z" />
      <path d="M11 14.5 16.2 9.3" />
      <path d="M15.6 9.8 17.4 8 19.4 10 17.6 11.8 Z" fill="#f5c542" stroke="currentColor" strokeWidth={1} />
    </Glyph>
  );
}

export function SuOffset({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3.2" y="4.2" width="12.2" height="12.2" />
      <rect x="8.6" y="8.6" width="12.2" height="12.2" />
    </Glyph>
  );
}

export function SuFillet({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4 18.5 V10.5 Q4 4.5 10 4.5 H18.5" />
    </Glyph>
  );
}

export function SuTrim({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.5 18.5 20.5 5.5" />
      <path d="M3.5 7.5 9.2 12.2" />
      <path d="M14.8 16.6 20.5 21" />
    </Glyph>
  );
}

export function SuExtend({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M18.5 4.5 V19.5" />
      <path d="M3.5 15 H14" strokeDasharray="2.2 1.8" />
      <path d="M3.5 15 H18.2" />
      <path fill="currentColor" stroke="none" d="M16.2 15 13.4 13.2 V16.8 Z" />
    </Glyph>
  );
}

export function SuDoor({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M6 19 V5.5" strokeWidth={2} />
      <path d="M6 5.5 A13.5 13.5 0 0 1 19.5 19" />
      <path d="M6 19 H19.5" strokeDasharray="2 1.8" />
    </Glyph>
  );
}

export function SuWindow({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="4" y="4.5" width="16" height="15" />
      <path d="M12 4.5 V19.5 M4 12 H20" />
    </Glyph>
  );
}

export function SuLeader({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3.8 18.6 11.2 11.2" />
      <path fill="currentColor" stroke="none" d="M3.2 19.4 6.6 18.2 4.6 16.2 Z" />
      <path d="M11.2 7.2 H20.2 M11.2 10.2 H18.2 M11.2 13.2 H16.4" />
    </Glyph>
  );
}

export function SuArea({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3.5" y="5" width="17" height="14" />
      <path d="M8 15.2 10.2 8.8 H12.2 L14.4 15.2 M9 12.8 H13.4" />
    </Glyph>
  );
}

export function SuHatch({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="4.5" y="4.5" width="15" height="15" />
      <path d="M4.5 12.5 12.5 4.5 M4.5 17.5 17.5 4.5 M8.5 19.5 19.5 8.5 M13.5 19.5 19.5 13.5" />
    </Glyph>
  );
}

export function SuDimension({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4 8 V18 M20 8 V18" />
      <path d="M4 14.5 H20" />
      <path fill="currentColor" stroke="none" d="M4 14.5 7.2 12.8 V16.2 Z" />
      <path fill="currentColor" stroke="none" d="M20 14.5 16.8 12.8 V16.2 Z" />
    </Glyph>
  );
}

/** Protractor — SketchUp's angular tool. */
export function SuProtractor({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4.5 17.5 H19.5" />
      <path d="M4.5 17.5 16.2 6.5" />
      <path d="M8.2 17.5 A5.2 5.2 0 0 1 12.4 12.6" />
    </Glyph>
  );
}

/** Section plane cutting a box. */
export function SuSection({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M8 5.5 18 10 V18.5 L8 14 Z" fill="currentColor" fillOpacity={0.12} />
      <path d="M4 8.5 14 4.2 V16.5 L4 20.2 Z" />
      <path d="M8 5.5 18 10 V18.5 L8 14 Z" />
    </Glyph>
  );
}

export function SuOrbit({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 7.2 15.2 9 12 10.8 8.8 9 Z" />
      <path d="M8.8 9 V13.2 L12 15 V10.8" />
      <path d="M15.2 9 V13.2 L12 15" />
      <path d="M12 4.2 a7.6 7.6 0 0 1 6.4 3.4" />
      <path fill="currentColor" stroke="none" d="M18.2 6.2 19.6 8.6 16.6 8.2 Z" />
      <path d="M12 19.8 a7.6 7.6 0 0 1 -6.4 -3.4" />
      <path fill="currentColor" stroke="none" d="M5.8 17.8 4.4 15.4 7.4 15.8 Z" />
    </Glyph>
  );
}

export function SuPan({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M8.2 10.6 V6.4 a1.25 1.25 0 0 1 2.5 0 V10.4" />
      <path d="M10.7 10 V5.2 a1.25 1.25 0 0 1 2.5 0 V10.6" />
      <path d="M13.2 10.4 V6.6 a1.25 1.25 0 0 1 2.5 0 V12" />
      <path d="M8.2 11.2 6.6 12.8 a1.8 1.8 0 0 0 .3 2.8 L9.2 18 a5 5 0 0 0 2.6.8 h2.4 a3.6 3.6 0 0 0 3.5 -2.8 l.5 -2.6 a1.25 1.25 0 0 0 -2.4 -.5" />
    </Glyph>
  );
}

export function SuZoomExtents({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M4 9 V4.2 H8.8 M15.2 4.2 H20 V9 M20 15 V19.8 H15.2 M8.8 19.8 H4 V15" />
      <rect x="9" y="9" width="6" height="6" />
    </Glyph>
  );
}

export function SuSubtract({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3" y="6.5" width="10" height="10" />
      <rect x="11" y="8.5" width="10" height="10" />
      <path d="M14.2 13.5 H17.8" strokeWidth={2} />
    </Glyph>
  );
}

export function SuHinge({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3.5" y="4" width="6" height="16" rx="1" />
      <rect x="14.5" y="4" width="6" height="16" rx="1" />
      <circle cx="12" cy="8" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="16" r="1.35" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function SuArray({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </Glyph>
  );
}

export function SuJaali({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect x="3.5" y="3.5" width="17" height="17" />
      <path d="M3.5 9 H20.5 M3.5 15 H20.5 M9 3.5 V20.5 M15 3.5 V20.5" />
    </Glyph>
  );
}
