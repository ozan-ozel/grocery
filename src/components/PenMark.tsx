// Pencil scribbles in a training day's colour ("Antrenman defteri"). The colours
// are the --pen-* tokens in index.css; a day takes the one of its place in the
// order. Decorative: the day's name always stands beside them.
const PEN_COUNT = 7;

export const penColor = (index: number) => `var(--pen-${(index % PEN_COUNT) + 1})`;

// Back-and-forth strokes, drawn in a 100-wide box and stretched to the list.
const STROKES = [
  "M1 7.5 C9 3 13 2 17 2.5 C15 5 12 7 13 8.5 C22 6 28 1.5 35 2 C33 5 29 7 31 8.5 C41 6 47 2 54 2 C52 5 48 7.5 50 8.5 C60 6 66 1.5 73 2 C71 5 67 7 69 8.5 C79 6 86 2 93 2.5 C91 5 90 6.5 99 5.5",
  "M2 3 C24 1.5 60 2.5 97 2 C99 3.5 70 4 36 4.8 C14 5.3 2 5 3 6.2 C28 6.8 66 5.6 98 6.4 C94 8.4 58 7.6 22 8.8",
  "M1 5 C6 1.5 9 1.5 10 4 C10.5 8 13 9 18 5.5 C23 1.5 27 1.5 28 4.5 C29 8.5 33 9 38 5.5 C43 1.5 47 1.5 48 4.5 C49 8.5 53 9 58 5.5 C63 1.5 67 1.5 68 4.5 C69 8.5 73 9 78 5.5 C83 1.5 88 1.5 89 4.5 C90 7.5 94 8 99 5",
];

// Along the top of a day's list.
export function PenStroke({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mb-1 h-2.5 w-full shrink-0"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ stroke: penColor(index) }}>
      <path d={STROKES[index % STROKES.length]} strokeWidth="2.25" vectorEffect="non-scaling-stroke" />
      <path
        d="M2 6.5 C30 4.5 62 6 98 4"
        strokeWidth="1.25"
        opacity="0.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const DOTS = [
  "M2 6 C4 2.5 6.5 1.5 7 2.5 C6.5 5 2.5 8.5 3.5 9.5 C5.5 9 9 3.5 10.5 4 C10.5 6 6.5 10 7.5 11 C9 10.5 10.5 8.5 11.5 7.5",
  "M3 3 C6 1.5 10 2 10.5 4 C9 5 3 4.5 2.5 6 C4 7.5 10 5.5 11 7.5 C9.5 9 4 8 3.5 9.5 C5 11 8 10.5 10 10.5",
  "M6.5 6.5 C5.5 5 8 4.5 8.5 6.5 C8.5 9 4 9.5 3.5 6.5 C3.5 2.5 9.5 2 10.8 5.5 C11.5 9.5 7 11.8 4 10.5",
];

// Beside a day's name on the closed card.
export function PenDot({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 13 13"
      aria-hidden="true"
      className="size-3.5"
      fill="none"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ stroke: penColor(index) }}>
      <path d={DOTS[index % DOTS.length]} />
    </svg>
  );
}
