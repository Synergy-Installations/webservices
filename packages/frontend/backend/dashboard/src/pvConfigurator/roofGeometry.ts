/**
 * Geometry for drawing a roof on the aerial photo: the map projection, the
 * size of the drawn area, its edges and the direction the roof faces.
 */
import { LatLng, normalizeAzimuth } from "./plan";

/** Web Mercator, as all the usual map tiles: pixels of the whole world. */
export const TILE_SIZE = 256;
const EARTH_RADIUS = 6378137;
const RAD = Math.PI / 180;

export interface Point {
  x: number;
  y: number;
}

export function project([lat, lng]: LatLng, zoom: number): Point {
  const world = TILE_SIZE * Math.pow(2, zoom);
  const sin = Math.sin(lat * RAD);
  return {
    x: ((lng + 180) / 360) * world,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world,
  };
}

export function unproject({ x, y }: Point, zoom: number): LatLng {
  const world = TILE_SIZE * Math.pow(2, zoom);
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) / RAD;
  return [lat, (x / world) * 360 - 180];
}

/**
 * The corners in metres around their centre (x to the east, y to the north).
 * Roofs are small enough to treat the earth as flat.
 */
function toMetres(points: readonly LatLng[]): Point[] {
  const [lat0, lng0] = centreOf(points);
  return points.map(([lat, lng]) => ({
    x: (lng - lng0) * RAD * EARTH_RADIUS * Math.cos(lat0 * RAD),
    y: (lat - lat0) * RAD * EARTH_RADIUS,
  }));
}

export function centreOf(points: readonly LatLng[]): LatLng {
  const sum = points.reduce(
    (total, [lat, lng]) => [total[0] + lat, total[1] + lng],
    [0, 0]
  );
  return [sum[0] / points.length, sum[1] / points.length];
}

/** Size in m², measured from above. */
export function polygonAreaM2(points: readonly LatLng[]): number {
  if (points.length < 3) return 0;
  const metres = toMetres(points);
  const twice = metres.reduce((sum, p, i) => {
    const q = metres[(i + 1) % metres.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  return Math.abs(twice) / 2;
}

/** Lengths of the edges in metres; edge i runs from corner i to the next. */
export function edgeLengths(points: readonly LatLng[]): number[] {
  if (points.length < 2) return [];
  const metres = toMetres(points);
  return metres.map((p, i) => {
    const q = metres[(i + 1) % metres.length];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
}

/**
 * Direction the roof probably faces (0 = south, 90 = west, -90 = east): a
 * roof falls at a right angle to its longest edge, and of the two sides we
 * suggest the one nearer to south. In steps of 5 degrees.
 */
export function estimateAzimuth(points: readonly LatLng[]): number | null {
  if (points.length < 3) return null;
  const lengths = edgeLengths(points);
  const longest = lengths.indexOf(Math.max(...lengths));
  if (!lengths[longest]) return null;
  const metres = toMetres(points);
  const p = metres[longest];
  const q = metres[(longest + 1) % metres.length];
  /** Compass bearing of the edge, 0 = north, 90 = east. */
  const bearing = Math.atan2(q.x - p.x, q.y - p.y) / RAD;
  const [a, b] = [bearing + 90, bearing - 90].map((side) =>
    normalizeAzimuth(side - 180)
  );
  const nearer = Math.abs(a) <= Math.abs(b) ? a : b;
  // "+ 0" turns a rounded -0 into 0.
  return Math.round(nearer / 5) * 5 + 0;
}

const cross = (o: Point, a: Point, b: Point): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

const segmentsCross = (a: Point, b: Point, c: Point, d: Point): boolean =>
  cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

/** Whether the edges of the closed area cross each other. */
export function hasCrossingEdges(points: readonly LatLng[]): boolean {
  if (points.length < 4) return false;
  const metres = toMetres(points);
  const n = metres.length;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (
        segmentsCross(
          metres[i],
          metres[(i + 1) % n],
          metres[j],
          metres[(j + 1) % n]
        )
      ) {
        return true;
      }
    }
  }
  return false;
}
