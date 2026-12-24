// Іконки інтерфейсу (лінійні, 24×24, stroke = currentColor), як на макетах.
const P = {
  home: ['M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z'],
  practice: ['M4 20l4-1 11-11-3-3L5 16z', 'M14 7l3 3'],
  pen: ['M4 20l4-1 11-11-3-3L5 16z', 'M14 7l3 3'],
  progress: ['M5 20V11M12 20V5M19 20v-6'],
  cards: ['M3 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M7 3h12a2 2 0 0 1 2 2v10'],
  options: ['M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1', 'M13 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  lesson: ['M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0', 'M4 21a8 8 0 0 1 16 0'],
  check: ['M5 12l5 5 9-10'],
  cross: ['M6 6l12 12M18 6L6 18'],
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M8.5 13a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0'],
  print: ['M7 9V3h10v6', 'M5 9h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z', 'M7 14h10v7H7z'],
  send: ['M4 12l16-8-6 16-3-7z'],
  back: ['M15 6l-6 6 6 6'],
  clock: ['M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0', 'M12 7v5l3 2'],
  trash: ['M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'],
  translate: ['M4 5h9M8 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5'],
  chev: ['M9 6l6 6-6 6'],
  plus: ['M12 5v14M5 12h14'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l2 2H4z', 'M10 20a2 2 0 0 0 4 0'],
  sync: ['M20 11a8 8 0 0 0-14.5-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.5 4.5L20 16', 'M20 20v-4h-4'],
  warn: ['M12 4l9 16H3z', 'M12 10v4M12 17v.5'],
  flame: ['M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 2 1.2 3 2.5 3-1-3 0-6 0-8z'],
  alert: ['M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0', 'M12 7.5v5M12 16v.5'],
  book: ['M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z', 'M12 6.5v13'],
  shift: ['M12 4l8 8h-4v7H8v-7H4z'],
  medal: ['M8 3l4 7 4-7', 'M7.5 15.5a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0'],
  timer: ['M5 13a7 7 0 1 0 14 0 7 7 0 1 0-14 0', 'M12 13V9.5M10 3h4'],
  free: ['M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0'],
  expand: ['M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'],
  doc: ['M7 3h7l4 4v14H7z', 'M14 3v4h4', 'M10 13h5M10 17h5'],
  star: ['M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z'],
  approve: ['M9 11l3 3 8-8', 'M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11'],
  down: ['M6 9l6 6 6-6'],
  up: ['M6 15l6-6 6 6'],
};

export function Icon({ name, size = 20, label, width = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
      {P[name].map((d) => <path d={d} />)}
    </svg>
  );
}

// Логотип з макетів: темний квадрат, три крапки, що ростуть угору праворуч.
export function Logo({ size = 44 }) {
  const r = Math.round(size * 0.27);
  return (
    <span class="logo" role="img" aria-label="Γράφω" style={{ width: `${size}px`, height: `${size}px`, borderRadius: `${r}px` }}>
      <svg width={Math.round(size * 0.64)} height={Math.round(size * 0.43)} viewBox="0 0 34 22" aria-hidden="true">
        <circle cx="4" cy="17" r="3" fill="#6B7478" />
        <circle cx="13" cy="12" r="4" fill="#C9D0D2" />
        <circle cx="26" cy="8" r="7" fill="#1BB5A5" />
      </svg>
    </span>
  );
}
