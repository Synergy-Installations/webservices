/** What the program itself sees on a photo, before anybody looks at it. */
import { REQUEST_LIMITS } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { fitInto } from "../orders/photoUpload";

/** Shorter side in pixels below which no type plate can be read. */
const MIN_SIDE = 600;
/** Of 255. */
const DARK = 35;
const BRIGHT = 235;

/** A hint in everyday words; null: nothing stands out. Pure. */
export function photoProblem(photo: {
  width: number;
  height: number;
  /** Mean brightness, 0 to 255. */
  brightness: number;
}): string | null {
  if (Math.min(photo.width, photo.height) < MIN_SIDE) {
    return "Das Foto ist sehr klein. Bitte wenn möglich mit der Kamera neu aufnehmen.";
  }
  if (photo.brightness < DARK) {
    return "Das Foto ist sehr dunkel. Bitte wenn möglich mit mehr Licht oder Blitz aufnehmen.";
  }
  return photo.brightness > BRIGHT
    ? "Das Foto ist sehr hell. Bitte wenn möglich ohne Gegenlicht aufnehmen."
    : null;
}

/** Mean of red, green and blue as the eye sees them. Pure. */
export function brightnessOf(pixels: ArrayLike<number>): number {
  let sum = 0;
  for (let at = 0; at + 2 < pixels.length; at += 4) {
    sum += pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11;
  }
  return pixels.length ? sum / (pixels.length / 4) : 0;
}

function drawn(image: ImageBitmap, max: number): HTMLCanvasElement {
  const size = fitInto(image.width, image.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")?.drawImage(image, 0, 0, size.width, size.height);
  return canvas;
}

/**
 * The hint, and a small copy for the check by Claude. Both are empty if the
 * browser cannot read the format: the photo can be sent all the same.
 */
export async function lookAtPhoto(
  file: Blob,
  withCopy: boolean
): Promise<{ problem: string | null; copy: string | null }> {
  try {
    const image = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const small = drawn(image, 64);
    const pixels = small
      .getContext("2d")
      ?.getImageData(0, 0, small.width, small.height).data;
    const problem = pixels
      ? photoProblem({
          width: image.width,
          height: image.height,
          brightness: brightnessOf(pixels),
        })
      : null;
    const copy = withCopy
      ? (drawn(image, REQUEST_LIMITS.checkSide)
          .toDataURL("image/jpeg", 0.75)
          .split(",")[1] ?? null)
      : null;
    image.close();
    return { problem, copy };
  } catch {
    return { problem: null, copy: null };
  }
}
