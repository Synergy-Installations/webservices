import type { PvMount } from "@com.synergy/frontend-backend-dashboard/pvPlan";

/** Small drawings for the kinds of areas: modules in blue, building in grey. */
const building = {
  fill: "none",
  stroke: "#3C3C3B",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const modules = {
  fill: "#23B9D6",
  stroke: "#fff",
  strokeWidth: 1.5,
  strokeLinejoin: "round",
} as const;

const DRAWINGS: Record<PvMount, JSX.Element> = {
  pitched: (
    <>
      <path d="M8 24 L32 6 L56 24 M13 21 V42 H51 V21" {...building} />
      <path d="M35 5.5 L55 20.5 L51.5 25 L31.5 10 Z" {...modules} />
      <path d="M41.5 10.5 L38.2 15 M48.2 15.5 L45 20" {...modules} />
    </>
  ),
  flat: (
    <>
      <path d="M10 20 H54 V42 H10 Z" {...building} />
      <path d="M14 18 L27 10 L29 13.5 L18 20 Z" {...modules} />
      <path d="M34 18 L47 10 L49 13.5 L38 20 Z" {...modules} />
    </>
  ),
  facade: (
    <>
      <path d="M14 6 H50 V42 H14 Z" {...building} />
      <path d="M20 12 H32 V24 H20 Z M32 12 H44 V24 H32 Z" {...modules} />
      <path d="M20 24 H32 V36 H20 Z M32 24 H44 V36 H32 Z" {...modules} />
    </>
  ),
  ground: (
    <>
      <path d="M6 42 H58 M20 34 V42 M44 18 V42" {...building} />
      <path d="M10 35 L48 10 L52 16 L14 41 Z" {...modules} />
      <path d="M22.5 27 L26.5 33 M35.5 18.5 L39.5 24.5" {...modules} />
    </>
  ),
  balcony: (
    <>
      <path d="M8 6 V42 H56 M8 18 H56 V42" {...building} />
      <path d="M14 22 H32 V36 H14 Z M32 22 H50 V36 H32 Z" {...modules} />
    </>
  ),
};

export const MountPicture = ({ mount }: { mount: PvMount }) => (
  <svg viewBox="0 0 64 46" aria-hidden="true" className="-ml-2 h-11 w-16">
    {DRAWINGS[mount]}
  </svg>
);

/** The slope of an area, as seen from the side. */
export const TiltPicture = ({ tilt }: { tilt: number }) => {
  const angle = (tilt * Math.PI) / 180;
  const end = { x: 8 + Math.cos(angle) * 44, y: 50 - Math.sin(angle) * 44 };
  const arc = { x: 8 + Math.cos(angle) * 18, y: 50 - Math.sin(angle) * 18 };
  return (
    <svg viewBox="0 0 60 56" aria-hidden="true" className="h-14 w-16 shrink-0">
      <path d="M4 50 H56" {...building} stroke="#B2B2B2" />
      {tilt > 4 && (
        <path
          d={`M26 50 A18 18 0 0 0 ${arc.x} ${arc.y}`}
          {...building}
          strokeWidth={1.5}
        />
      )}
      <path
        d={`M8 50 L${end.x} ${end.y}`}
        stroke="#23B9D6"
        strokeWidth={5}
        strokeLinecap="round"
      />
    </svg>
  );
};
