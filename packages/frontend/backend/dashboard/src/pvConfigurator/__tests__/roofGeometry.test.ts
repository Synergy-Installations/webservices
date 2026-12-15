import { describe, expect, it } from "vitest";
import { LatLng } from "../plan";
import {
  centreOf,
  edgeLengths,
  estimateAzimuth,
  hasCrossingEdges,
  polygonAreaM2,
  project,
  unproject,
} from "../roofGeometry";

/** Corners given in metres east and north of Schönbrunn in Vienna. */
const HERE: LatLng = [48.1849, 16.3122];
const METRES_PER_DEGREE = 111_319.49;
const roof = (...corners: [number, number][]): LatLng[] =>
  corners.map(([east, north]) => [
    HERE[0] + north / METRES_PER_DEGREE,
    HERE[1] + east / (METRES_PER_DEGREE * Math.cos((HERE[0] * Math.PI) / 180)),
  ]);

const rectangle = roof([0, 0], [12, 0], [12, 5], [0, 5]);

describe("map projection", () => {
  it("leads to the tile with the palace of Schönbrunn and back again", () => {
    const { x, y } = project(HERE, 19);
    expect([Math.floor(x / 256), Math.floor(y / 256)]).toEqual([
      285_900, 181_846,
    ]);
    const [lat, lng] = unproject({ x, y }, 19);
    expect(lat).toBeCloseTo(HERE[0], 9);
    expect(lng).toBeCloseTo(HERE[1], 9);
  });
});

describe("drawn area", () => {
  it("has the size and the edges of the roof", () => {
    expect(polygonAreaM2(rectangle)).toBeCloseTo(60, 1);
    // The direction of drawing makes no difference.
    expect(polygonAreaM2(rectangle.slice().reverse())).toBeCloseTo(60, 1);
    expect(edgeLengths(rectangle).map(Math.round)).toEqual([12, 5, 12, 5]);
    expect(polygonAreaM2(rectangle.slice(0, 2))).toBe(0);
    expect(centreOf(rectangle)[0]).toBeCloseTo(HERE[0] + 2.5 / 111_319, 6);
  });

  it("notices edges that cross", () => {
    expect(hasCrossingEdges(rectangle)).toBe(false);
    expect(hasCrossingEdges(roof([0, 0], [12, 5], [12, 0], [0, 5]))).toBe(true);
    // An L-shaped roof is fine.
    expect(
      hasCrossingEdges(roof([0, 0], [12, 0], [12, 5], [6, 5], [6, 10], [0, 10]))
    ).toBe(false);
  });
});

describe("estimateAzimuth", () => {
  it("looks to the south from an edge running east to west", () => {
    expect(estimateAzimuth(rectangle)).toBe(0);
  });

  it("takes the side nearer to south", () => {
    // Longest edge from south-west to north-east: falls to the south-east.
    expect(estimateAzimuth(roof([0, 0], [10, 10], [7, 13], [-3, 3]))).toBe(-45);
    expect(estimateAzimuth(roof([0, 0], [-10, 10], [-7, 13], [3, 3]))).toBe(45);
  });

  it("looks east or west from an edge running north to south", () => {
    const azimuth = estimateAzimuth(roof([0, 0], [0, 12], [5, 12], [5, 0]));
    expect(Math.abs(azimuth ?? 0)).toBe(90);
  });

  it("needs an area", () => {
    expect(estimateAzimuth(rectangle.slice(0, 2))).toBeNull();
    expect(estimateAzimuth([HERE, HERE, HERE])).toBeNull();
  });
});
