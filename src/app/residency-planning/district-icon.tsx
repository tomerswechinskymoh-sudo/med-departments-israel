import type { District } from "./planning";

// Small line illustrations for the district buttons, drawn on the same baseline.
const scenes = {
  north: (
    <>
      <circle cx="58" cy="17" r="6" />
      <path d="M1 43 27 14l14 16 6-5 22 18M19 23l8-2 4 4 3-3M22 43q33-15 56-5M7 48h37m4 0h13" />
      <path d="M12 43v-8m-5 2 5-11 5 11zM70 43V29m-6 4 6-15 6 15Z" fill="var(--scene)" />
    </>
  ),
  haifa: (
    <>
      <path d="M3 43h69M12 48h36m4 0h10M10 42l6-5h40l6 5M21 37v-5h30v5M26 32V20h20v12m-15 0v-8m5 8v-8m5 8v-8M24 20h24M36 7V3" />
      <path d="M28 20v-3q0-7 8-10 8 3 8 10v3M9 38v-9m-3 0q0-4 3-10 3 6 3 10a3 3 0 1 1-6 0zm54 9v-9m-3 0q0-4 3-10 3 6 3 10a3 3 0 1 1-6 0z" fill="var(--scene)" />
      <path d="M55 10q4-1 6 3 2-4 6-3" />
    </>
  ),
  center: (
    <>
      <circle cx="16" cy="20" r="6" />
      <path d="M5 43h68M12 48h41m5 0h8M24 43V27h10v16m-5-12v1m0 4v1M33 27V12l13-5v36M38 17h3m-3 5h3m-3 5h3m-3 5h3m-3 5h3M46 20h11v23M51 25v3m0 4v3M57 31h10v12" />
      <path d="M11 43v-2c0-5 8-5 8 0v2M64 18q3-1 5 2 2-3 5-2" />
    </>
  ),
  jerusalem: (
    <>
      <path d="M4 43h72M11 48h37m5 0h13M8 43V24h5v4h6v-4h5v4h6v-4h5v19M19 43v-6q3-6 6 0v6m-13-9h3m13 0h3" />
      <path d="M35 31h34v12M40 31v-9h24v9M38 22h28M52 8V4m-7 23v1m7-1v1m7-1v1M43 36h6m6 3h6M14 24V13h10v11M12 13h14M16 13V9h6v4" />
      <path d="M41 22c0-8 5-11 11-14 6 3 11 6 11 14Z" fill="var(--scene)" />
    </>
  ),
  south: (
    <>
      <circle cx="50" cy="16" r="7" />
      <path d="M3 43h72M13 48h21m5 0h16M1 36l16-12h12l9 11m-25-7h9M5 43q34-18 68-5M41 43q17-8 35-7" />
      <path d="M60 35V24m0 6-7-6m7 5 7-5M48 24q0-5 7-5c1-6 12-6 13-1 5-1 8 3 8 6Z" fill="var(--scene)" />
    </>
  ),
};

export function DistrictIcon({ district }: { district: District }) {
  return (
    <svg viewBox="0 0 80 52" aria-hidden="true" stroke="currentColor" fill="none"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {scenes[district]}
    </svg>
  );
}
