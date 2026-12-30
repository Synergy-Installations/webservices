/**
 * Photos from the phone: made smaller in the browser, then sent through the
 * normal upload of the Anfrage.
 */
import {
  putFileWithGrant,
  requestUploadGrant,
} from "../../shared/upload/tokenUpload";

export interface UploadedPhoto {
  name: string;
  filePath: string;
  size: number;
  type: string;
  status: "uploaded";
}

/** Longest side in pixels: sharp on paper and quick to load on site. */
const MAX_SIDE = 2000;

/** Width and height that fit into a square, never larger than before. */
export function fitInto(
  width: number,
  height: number,
  max: number
): { width: number; height: number } {
  const factor = Math.min(1, max / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

/** „Dach.heic“ → „Dach.jpg“ */
export const jpegName = (name: string): string =>
  `${name.replace(/\.[^.]+$/, "") || "Foto"}.jpg`;

/** A smaller JPEG; the file itself if the browser cannot read it. */
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    // Turned the way the phone was held.
    const image = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const size = fitInto(image.width, image.height, MAX_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext("2d")?.drawImage(image, 0, 0, size.width, size.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    return blob && blob.size < file.size
      ? new File([blob], jpegName(file.name), { type: "image/jpeg" })
      : file;
  } catch {
    return file;
  }
}

/** Uploads one photo to an Anfrage. Throws if it did not work. */
export async function uploadPhoto(input: {
  submitId: string;
  stepId?: string;
  file: File;
}): Promise<UploadedPhoto> {
  const file = await shrinkPhoto(input.file);
  const grant = await requestUploadGrant(
    `/api/dashboard/submits/${input.submitId}/upload-token`,
    {
      filename: file.name,
      contentType: file.type,
      size: file.size,
      ...(input.stepId ? { stepId: input.stepId } : {}),
    }
  );
  await putFileWithGrant(grant, file);
  return {
    name: file.name,
    filePath: `/${grant.path}`,
    size: file.size,
    type: grant.contentType,
    status: "uploaded",
  };
}

/**
 * Address of a stored file. The only place for tasks, extra work and papers
 * that knows where files lie.
 */
export const storedFileUrl = (
  storageZone: string | undefined,
  filePath: string
): string => `https://${storageZone}.b-cdn.net${filePath}`;
