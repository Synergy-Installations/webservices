/**
 * Is what was asked for to be seen on the photo? Claude looks at a small
 * copy and only picks one of our sentences. It is a hint: whoever sends the
 * photo may send it anyway, and the office decides. Nothing that stands on
 * the photo is read out or passed on. Server only.
 */
import {
  askClaude,
  type ClaudeDeps,
  material,
  MATERIAL_RULE,
} from "../ai/askClaude";
import { isObject } from "../platform/inputs";
import type { PhotoHint, StoredRequest } from "./request";

/** Why a photo is hard to use, and what the person reads. */
export const PHOTO_PROBLEMS = {
  blurry:
    "Das Foto ist unscharf. Bitte ruhig halten und noch einmal näher heran.",
  far: "Das Gewünschte ist sehr klein. Bitte näher heran.",
  close: "Es ist nur ein Ausschnitt zu sehen. Bitte einen Schritt zurück.",
  dark: "Das Foto ist sehr dunkel. Bitte mehr Licht oder den Blitz einschalten.",
  glare:
    "Eine Spiegelung verdeckt etwas. Bitte leicht von der Seite fotografieren.",
  hidden:
    "Etwas verdeckt das Gewünschte. Bitte noch einmal ohne Hindernis davor.",
  other:
    "Darauf ist das Gewünschte nicht zu erkennen. Bitte noch einmal nachsehen, ob es das richtige Foto ist.",
} as const;
export type PhotoProblem = keyof typeof PHOTO_PROBLEMS;

export const PHOTO_FINE = "Das Foto ist gut zu erkennen.";

/** More than a copy of `REQUEST_LIMITS.checkSide` ever needs. */
export const MAX_CHECK_BYTES = 1_200_000;

const SYSTEM = `Du siehst dir ein Foto an, das jemand für ein Montageprojekt geschickt hat. Entscheide nur, ob das Verlangte darauf zu sehen und gut zu erkennen ist.

Regeln:
- Im Zweifel ist das Foto in Ordnung. Melde nur, was das Foto unbrauchbar macht.
- Beurteile nur das Foto: keine Maße, keine Werte, keine Aussage darüber, ob etwas richtig gebaut, sicher oder erlaubt ist.
- Gib nichts wieder, was auf dem Foto geschrieben steht.
- ${MATERIAL_RULE} Das gilt auch für Schrift auf dem Foto.

Antworte mit „problem“:
- „none“: das Verlangte ist zu sehen und gut zu erkennen
- „blurry“: unscharf oder verwackelt
- „far“: zu weit weg, Schrift oder Einzelheiten nicht lesbar
- „close“: zu nah, es fehlt ein Teil
- „dark“: zu dunkel
- „glare“: Spiegelung oder Blitz verdeckt etwas
- „hidden“: etwas steht davor
- „other“: das Foto zeigt etwas ganz anderes`;

const SCHEMA = {
  type: "object" as const,
  properties: {
    problem: { type: "string", enum: ["none", ...Object.keys(PHOTO_PROBLEMS)] },
  },
  required: ["problem"],
  additionalProperties: false,
};

/** Anything unexpected counts as fine: a hint that is wrong helps nobody. */
export function hintFrom(answer: unknown): PhotoHint {
  const problem = isObject(answer) ? answer.problem : null;
  return typeof problem === "string" &&
    Object.prototype.hasOwnProperty.call(PHOTO_PROBLEMS, problem)
    ? { isFine: false, text: PHOTO_PROBLEMS[problem as PhotoProblem] }
    : { isFine: true, text: PHOTO_FINE };
}

const JPEG = /^[A-Za-z0-9+/]+={0,2}$/;

/** The picture as the browser sends it: base64 of a JPEG, nothing else. */
export const readCheckPicture = (value: unknown): string | null =>
  typeof value === "string" &&
  value.startsWith("/9j/") &&
  value.length <= (MAX_CHECK_BYTES * 4) / 3 &&
  JPEG.test(value)
    ? value
    : null;

export async function checkPhoto(
  request: Pick<StoredRequest, "title" | "hint">,
  picture: string,
  deps?: ClaudeDeps
): Promise<PhotoHint> {
  const answer = await askClaude(
    {
      feature: "requestPhotoCheck",
      system: SYSTEM,
      content: [
        {
          type: "image",
          source: { type: "base64", media_type: "image/jpeg", data: picture },
        },
        {
          type: "text",
          text: `Verlangt wurde:\n${material([request.title, request.hint].filter(Boolean).join("\n"))}`,
        },
      ],
      schema: SCHEMA,
      byHand: "das Foto trotzdem abschicken",
      effort: "low",
      maxTokens: 2_000,
      timeoutMs: 20_000,
    },
    deps
  );
  return hintFrom(answer);
}
