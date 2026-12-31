"use client";

import { clsx } from "clsx";
import {
  Check,
  LocateFixed,
  Minus,
  Plus,
  RotateCcw,
  Undo2,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  clamp,
  type LatLng,
  PV_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  centreOf,
  edgeLengths,
  hasCrossingEdges,
  type Point,
  polygonAreaM2,
  project,
  TILE_SIZE,
  unproject,
} from "@com.synergy/frontend-backend-dashboard/pvRoofGeometry";
import {
  checkboxClass,
  inputClass,
  primaryButton,
  secondaryButton,
  usePvFormats,
  usePvTexts,
} from "./fields";

/**
 * The aerial photo for drawing a roof. basemap.at serves Austria free of
 * charge and without a key (CC BY 4.0, the source has to be named). The
 * pictures are loaded only when this component is on the page.
 */
interface Layer {
  url: (zoom: number, x: number, y: number) => string;
  maxZoom: number;
}
const BASEMAP = "https://mapsneu.wien.gv.at/basemap";
const PHOTO: Layer = {
  url: (zoom, x, y) =>
    `${BASEMAP}/bmaporthofoto30cm/normal/google3857/${zoom}/${y}/${x}.jpeg`,
  maxZoom: 20,
};
const STREETS: Layer = {
  url: (zoom, x, y) =>
    `${BASEMAP}/bmapoverlay/normal/google3857/${zoom}/${y}/${x}.png`,
  maxZoom: 19,
};

const AUSTRIA = { south: 46.3, north: 49.1, west: 9.4, east: 17.2 };
const MIN_ZOOM = 6;
const MAX_ZOOM = 21;
/** From here on a roof is large enough to be drawn. */
const DRAW_ZOOM = 17.5;
/** A finger that moves less than this many pixels has tapped. */
const TAP = 8;

interface View {
  centre: LatLng;
  zoom: number;
}
interface Size {
  width: number;
  height: number;
}

const WHOLE_COUNTRY: View = { centre: [47.6, 13.35], zoom: 6.5 };

const isInAustria = ([lat, lng]: LatLng): boolean =>
  lat >= AUSTRIA.south &&
  lat <= AUSTRIA.north &&
  lng >= AUSTRIA.west &&
  lng <= AUSTRIA.east;

/** Where a place appears on the screen, and the other way round. */
function toScreen(place: LatLng, view: View, size: Size): Point {
  const centre = project(view.centre, view.zoom);
  const { x, y } = project(place, view.zoom);
  return {
    x: x - centre.x + size.width / 2,
    y: y - centre.y + size.height / 2,
  };
}
function toPlace(at: Point, view: View, size: Size): LatLng {
  const centre = project(view.centre, view.zoom);
  return unproject(
    {
      x: centre.x + at.x - size.width / 2,
      y: centre.y + at.y - size.height / 2,
    },
    view.zoom
  );
}

/** The view in which `place` appears at the point `at`. */
function viewWith(place: LatLng, at: Point, zoom: number, size: Size): View {
  const level = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const { x, y } = project(place, level);
  const [lat, lng] = unproject(
    { x: x - at.x + size.width / 2, y: y - at.y + size.height / 2 },
    level
  );
  return {
    centre: [
      clamp(lat, AUSTRIA.south, AUSTRIA.north),
      clamp(lng, AUSTRIA.west, AUSTRIA.east),
    ],
    zoom: level,
  };
}

/** The view that shows the whole area with some room around it. */
function viewOf(polygon: LatLng[], size: Size): View {
  const points = polygon.map((corner) => project(corner, MAX_ZOOM));
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  const room = Math.max(
    span(points.map(({ x }) => x)) / size.width,
    span(points.map(({ y }) => y)) / size.height,
    0.001
  );
  return {
    centre: centreOf(polygon),
    zoom: clamp(MAX_ZOOM - Math.log2(room * 2), DRAW_ZOOM, 20),
  };
}

const Tiles = ({
  layer,
  view,
  size,
  coarser = 0,
  onLoad,
  onError,
}: {
  layer: Layer;
  view: View;
  size: Size;
  /** Levels below the usual one: a blurred base while the photo loads. */
  coarser?: number;
  onLoad?: () => void;
  onError?: () => void;
}) => {
  const zoom = clamp(Math.round(view.zoom) - coarser, 0, layer.maxZoom);
  const tile = TILE_SIZE * Math.pow(2, view.zoom - zoom);
  const centre = project(view.centre, view.zoom);
  const left = centre.x - size.width / 2;
  const top = centre.y - size.height / 2;
  const tiles: JSX.Element[] = [];
  for (let x = Math.floor(left / tile); x * tile < left + size.width; x += 1) {
    for (let y = Math.floor(top / tile); y * tile < top + size.height; y += 1) {
      // Whole pixels, so that no gaps appear between the pictures.
      const from = {
        x: Math.round(x * tile - left),
        y: Math.round(y * tile - top),
      };
      tiles.push(
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${zoom}-${x}-${y}`}
          src={layer.url(zoom, x, y)}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={onLoad}
          onError={(event) => {
            event.currentTarget.style.visibility = "hidden";
            onError?.();
          }}
          className="absolute max-w-none"
          style={{
            left: from.x,
            top: from.y,
            width: Math.round((x + 1) * tile - left) - from.x,
            height: Math.round((y + 1) * tile - top) - from.y,
          }}
        />
      );
    }
  }
  return <>{tiles}</>;
};

type Gesture =
  | {
      kind: "move";
      /** What is under the finger: the place, or the corner being dragged. */
      place: LatLng;
      from: Point;
      corner: number | null;
      /** From the finger to the middle of the corner. */
      offset: Point;
      tapped: boolean;
    }
  | { kind: "pinch"; place: LatLng; distance: number; zoom: number };

const middle = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const apart = (a: Point, b: Point): number =>
  Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

const onPhoto = {
  fill: "#fff",
  stroke: "#3C3C3B",
  strokeWidth: 4,
  paintOrder: "stroke",
  strokeLinejoin: "round",
  textAnchor: "middle",
  dominantBaseline: "central",
} as const;

export const RoofMap = ({
  polygon,
  others,
  azimuth,
  postalCode,
  onPostalCode,
  onDraw,
  onOutside,
}: {
  /** The finished area, or empty while it is being drawn. */
  polygon: LatLng[];
  /** The other areas of the plan, for orientation. */
  others: LatLng[][];
  azimuth: number;
  postalCode: string;
  onPostalCode: (postalCode: string) => void;
  /** Called with the finished or changed area, or [] to draw it again. */
  onDraw: (polygon: LatLng[]) => void;
  /** Somebody is not in Austria; without it the map only says so. */
  onOutside?: () => void;
}) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [corners, setCorners] = useState<LatLng[]>([]);
  const [streets, setStreets] = useState(true);
  const [search, setSearch] = useState(postalCode);
  const [problem, setProblem] = useState<string | null>(null);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  /** The wheel scrolls the page until somebody has used the map. */
  const wheelZooms = useRef(false);
  const tiles = useRef({ loaded: 0, failed: 0 });

  const finished = polygon.length > 0;
  const points = finished ? polygon : corners;

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const showPostalCode = async (code: string): Promise<void> => {
    const { findPlace } =
      await import("@com.synergy/frontend-backend-dashboard/pvPostalCodes");
    const place = findPlace(code);
    setProblem(place ? null : "unknownPostalCode");
    if (place) setView({ centre: place, zoom: 16 });
  };

  // Where the map opens: at the area, next to the others or at the place.
  const opened = useRef(false);
  useEffect(() => {
    if (!size || opened.current) return;
    opened.current = true;
    const known = finished ? polygon : others.find((other) => other.length > 0);
    setView(known ? viewOf(known, size) : WHOLE_COUNTRY);
    if (!known && postalCode) void showPostalCode(postalCode);
  }, [size, finished, polygon, others, postalCode]);

  useEffect(() => {
    const element = frame.current;
    if (!element || !size) return undefined;
    // React listens passively, which would not keep the page from scrolling.
    const onWheel = (event: WheelEvent) => {
      // ctrlKey is also set when two fingers pinch on a trackpad.
      if (!wheelZooms.current && !event.ctrlKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const at = { x: event.clientX - box.left, y: event.clientY - box.top };
      const step = clamp(
        -event.deltaY * (event.ctrlKey ? 0.01 : 0.003),
        -0.6,
        0.6
      );
      setView(
        (current) =>
          current &&
          viewWith(toPlace(at, current, size), at, current.zoom + step, size)
      );
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [size]);

  const zoomBy = (step: number): void => {
    if (!size) return;
    setView(
      (current) =>
        current && {
          ...current,
          zoom: clamp(Math.round(current.zoom) + step, MIN_ZOOM, MAX_ZOOM),
        }
    );
  };

  const locate = (): void => {
    if (!("geolocation" in navigator)) {
      setProblem("locateError");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here: LatLng = [coords.latitude, coords.longitude];
        const inside = isInAustria(here);
        setProblem(inside ? null : "outside");
        if (!inside) onOutside?.();
        if (inside) setView({ centre: here, zoom: 19 });
      },
      () => setProblem("locateError"),
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  };

  const finish = (): void => {
    if (corners.length < 3) return;
    onDraw(corners);
    setCorners([]);
  };

  const pointOf = (event: PointerEvent): Point => {
    const box = frame.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!size || !view || (event.pointerType === "mouse" && event.button > 0)) {
      return;
    }
    wheelZooms.current = true;
    const at = pointOf(event);
    frame.current?.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, at);
    const [a, b] = Array.from(pointers.current.values());
    if (b) {
      gesture.current = {
        kind: "pinch",
        place: toPlace(middle(a, b), view, size),
        distance: apart(a, b),
        zoom: view.zoom,
      };
      return;
    }
    const handle = (event.target as Element).getAttribute("data-corner");
    const corner = handle === null ? null : Number(handle);
    const centre = corner === null ? at : toScreen(points[corner], view, size);
    gesture.current = {
      kind: "move",
      place: toPlace(at, view, size),
      from: at,
      corner,
      offset: { x: centre.x - at.x, y: centre.y - at.y },
      tapped: true,
    };
  };

  const onPointerMove = (event: PointerEvent): void => {
    const current = gesture.current;
    if (!size || !view || !current || !pointers.current.has(event.pointerId)) {
      return;
    }
    const at = pointOf(event);
    pointers.current.set(event.pointerId, at);
    if (current.kind === "pinch") {
      const [a, b] = Array.from(pointers.current.values());
      if (!b) return;
      const zoom = current.zoom + Math.log2(apart(a, b) / current.distance);
      setView(viewWith(current.place, middle(a, b), zoom, size));
      return;
    }
    if (current.tapped && apart(at, current.from) < TAP) return;
    current.tapped = false;
    if (current.corner === null) {
      setView(viewWith(current.place, at, view.zoom, size));
      return;
    }
    const moved = points.slice();
    moved[current.corner] = toPlace(
      { x: at.x + current.offset.x, y: at.y + current.offset.y },
      view,
      size
    );
    if (finished) onDraw(moved);
    else setCorners(moved);
  };

  const onPointerUp = (event: PointerEvent): void => {
    const current = gesture.current;
    const lifted = pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0) {
      // One finger of two is still down: it must not draw a corner.
      gesture.current = null;
      return;
    }
    gesture.current = null;
    if (
      !lifted ||
      event.type === "pointercancel" ||
      current?.kind !== "move" ||
      !current.tapped ||
      !size ||
      !view ||
      finished
    ) {
      return;
    }
    if (current.corner !== null) {
      if (current.corner === 0) finish();
      return;
    }
    if (view.zoom < DRAW_ZOOM) {
      setView(viewWith(current.place, current.from, view.zoom + 2, size));
      return;
    }
    if (corners.length < PV_LIMITS.corners) {
      setCorners([...corners, current.place]);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!size || !view) return;
    const moves: Record<string, Point> = {
      ArrowLeft: { x: 80, y: 0 },
      ArrowRight: { x: -80, y: 0 },
      ArrowUp: { x: 0, y: 80 },
      ArrowDown: { x: 0, y: -80 },
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      const at = { x: size.width / 2 + move.x, y: size.height / 2 + move.y };
      setView(viewWith(view.centre, at, view.zoom, size));
    } else if (event.key === "+" || event.key === "-") {
      event.preventDefault();
      zoomBy(event.key === "+" ? 1 : -1);
    }
  };

  const hint = (): string => {
    if (problem) return t(`map.${problem}`);
    if (finished) {
      return t(hasCrossingEdges(polygon) ? "map.crossing" : "map.drawn");
    }
    if (!view || view.zoom < DRAW_ZOOM) return t("map.find");
    return t(corners.length < 3 ? "map.draw" : "map.close");
  };

  const onScreen =
    size && view ? points.map((point) => toScreen(point, view, size)) : [];
  const path = (screen: Point[]): string =>
    screen.map(({ x, y }) => `${x},${y}`).join(" ");
  const centre =
    size && view && finished ? toScreen(centreOf(polygon), view, size) : null;
  const angle = (azimuth * Math.PI) / 180;
  const towards = { x: -Math.sin(angle), y: Math.cos(angle) };
  /** From the middle to just outside of the area, for the arrow. */
  const reach = centre
    ? Math.max(
        ...onScreen.map(
          ({ x, y }) => (x - centre.x) * towards.x + (y - centre.y) * towards.y
        )
      ) + 18
    : 0;
  const lengths = edgeLengths(points);

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-synergy-light-grey bg-white">
      <div className="flex flex-wrap items-end gap-2 p-3">
        <label className="min-w-0 grow basis-32 sm:max-w-[12rem]">
          <span className="mb-1 block text-sm font-semibold text-synergy-dark-grey">
            {t("map.postalCode")}
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={4}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void showPostalCode(search);
              onPostalCode(search);
            }}
            className={clsx(inputClass, "!py-2")}
          />
        </label>
        <button
          type="button"
          className={clsx(secondaryButton, "!py-2")}
          onClick={() => {
            void showPostalCode(search);
            onPostalCode(search);
          }}
        >
          {t("map.show")}
        </button>
        <button
          type="button"
          className={clsx(secondaryButton, "!py-2")}
          onClick={locate}
        >
          <LocateFixed
            aria-hidden="true"
            className="h-4 w-4 text-synergy-light-blue"
          />
          {t("map.locate")}
        </button>
      </div>

      <div className="relative">
        <div
          ref={frame}
          role="application"
          aria-label={t("map.label")}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => {
            wheelZooms.current = false;
          }}
          onKeyDown={onKeyDown}
          className={clsx(
            "relative h-[60vh] max-h-[34rem] min-h-[18rem] w-full touch-none select-none overflow-hidden bg-synergy-dark-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-synergy-light-blue",
            finished || (view && view.zoom < DRAW_ZOOM)
              ? "cursor-grab"
              : "cursor-crosshair"
          )}
        >
          {size && view && (
            <>
              <Tiles layer={PHOTO} view={view} size={size} coarser={3} />
              <Tiles
                layer={PHOTO}
                view={view}
                size={size}
                onLoad={() => {
                  tiles.current.loaded += 1;
                  // The photo came after all, e.g. after a short breakdown.
                  setProblem((now) => (now === "unavailable" ? null : now));
                }}
                onError={() => {
                  tiles.current.failed += 1;
                  if (!tiles.current.loaded && tiles.current.failed > 3) {
                    setProblem("unavailable");
                  }
                }}
              />
              {streets && <Tiles layer={STREETS} view={view} size={size} />}
              <svg
                aria-hidden="true"
                width={size.width}
                height={size.height}
                className="pointer-events-none absolute inset-0"
              >
                {others.map((other, index) => (
                  <polygon
                    key={index}
                    points={path(
                      other.map((corner) => toScreen(corner, view, size))
                    )}
                    fill="rgba(255,255,255,0.15)"
                    stroke="#fff"
                    strokeWidth={2}
                    strokeDasharray="6 5"
                  />
                ))}
                {finished ? (
                  <>
                    <polygon
                      points={path(onScreen)}
                      fill="rgba(35,185,214,0.35)"
                      stroke="#fff"
                      strokeWidth={6}
                      strokeLinejoin="round"
                    />
                    <polygon
                      points={path(onScreen)}
                      fill="none"
                      stroke="#23B9D6"
                      strokeWidth={3}
                      strokeLinejoin="round"
                    />
                  </>
                ) : (
                  <>
                    <polyline
                      points={path(onScreen)}
                      fill="none"
                      stroke="#fff"
                      strokeWidth={6}
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={path(onScreen)}
                      fill="none"
                      stroke="#23B9D6"
                      strokeWidth={3}
                      strokeLinejoin="round"
                    />
                  </>
                )}
                {lengths.map((length, index) => {
                  const from = onScreen[index];
                  const to = onScreen[(index + 1) % onScreen.length];
                  const open = !finished && index === onScreen.length - 1;
                  if (open || apart(from, to) < 56) return null;
                  const at = middle(from, to);
                  return (
                    <text
                      key={index}
                      x={at.x}
                      y={at.y}
                      fontSize={13}
                      fontWeight={700}
                      {...onPhoto}
                    >
                      {t("units.metres", { value: formats.number(length, 1) })}
                    </text>
                  );
                })}
                {centre && (
                  <>
                    <g
                      stroke="#3C3C3B"
                      strokeWidth={7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    >
                      <Arrow from={centre} towards={towards} start={reach} />
                    </g>
                    <g
                      stroke="#fff"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    >
                      <Arrow from={centre} towards={towards} start={reach} />
                    </g>
                    <text
                      x={centre.x}
                      y={centre.y}
                      fontSize={17}
                      fontWeight={900}
                      {...onPhoto}
                    >
                      {t("units.m2", {
                        value: formats.number(polygonAreaM2(polygon)),
                      })}
                    </text>
                  </>
                )}
                {onScreen.map(({ x, y }, index) => (
                  <g key={index}>
                    <circle
                      cx={x}
                      cy={y}
                      r={!finished && index === 0 ? 9 : 7}
                      fill="#fff"
                      stroke="#23B9D6"
                      strokeWidth={3}
                    />
                    {/* Larger than the dot, so that fingers can grab it. */}
                    <circle
                      data-corner={index}
                      cx={x}
                      cy={y}
                      r={20}
                      fill="transparent"
                      className="pointer-events-auto cursor-move"
                    />
                  </g>
                ))}
              </svg>
            </>
          )}
        </div>

        <div className="absolute left-3 top-3 flex flex-col overflow-hidden rounded-xl bg-white shadow-lg">
          {(
            [
              ["zoomIn", 1, Plus],
              ["zoomOut", -1, Minus],
            ] as const
          ).map(([label, step, Icon]) => (
            <button
              key={label}
              type="button"
              aria-label={t(`map.${label}`)}
              onClick={() => zoomBy(step)}
              className="flex h-11 w-11 items-center justify-center text-synergy-dark-grey hover:bg-synergy-light-blue/10 focus-visible:bg-synergy-light-blue/20 focus-visible:outline-none"
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </button>
          ))}
        </div>
        <label className="absolute right-3 top-3 flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-synergy-dark-grey shadow-lg">
          <input
            type="checkbox"
            checked={streets}
            onChange={(event) => setStreets(event.target.checked)}
            className={clsx(checkboxClass, "h-4 w-4")}
          />
          {t("map.streets")}
        </label>
        <a
          href="https://www.basemap.at"
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-0 right-0 rounded-tl-lg bg-white/85 px-2 py-0.5 text-xs text-synergy-dark-grey hover:underline"
        >
          {t("map.source")}
        </a>
      </div>

      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p
          aria-live="polite"
          className="text-sm font-semibold text-synergy-dark-grey"
        >
          {hint()}
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          {finished ? (
            <button
              type="button"
              className={clsx(secondaryButton, "!py-2")}
              onClick={() => onDraw([])}
            >
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              {t("map.redraw")}
            </button>
          ) : (
            <>
              {corners.length > 0 && (
                <button
                  type="button"
                  className={clsx(secondaryButton, "!py-2")}
                  onClick={() => setCorners(corners.slice(0, -1))}
                >
                  <Undo2 aria-hidden="true" className="h-4 w-4" />
                  {t("map.undo")}
                </button>
              )}
              {corners.length > 2 && (
                <button
                  type="button"
                  className={clsx(primaryButton, "!py-2")}
                  onClick={finish}
                >
                  <Check aria-hidden="true" className="h-4 w-4" />
                  {t("map.finish")}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/** Shows which way the roof falls, from its lower edge on. */
const Arrow = ({
  from,
  towards,
  start,
}: {
  from: Point;
  towards: Point;
  start: number;
}) => {
  const at = (along: number, across: number): string =>
    `${from.x + towards.x * (start + along) - towards.y * across},${
      from.y + towards.y * (start + along) + towards.x * across
    }`;
  return (
    <>
      <path d={`M ${at(0, 0)} L ${at(30, 0)}`} />
      <path d={`M ${at(19, -10)} L ${at(30, 0)} L ${at(19, 10)}`} />
    </>
  );
};
