/** What the page of a questionnaire asks its routes. Browser only. */
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { FormFile } from "@com.synergy/frontend-backend-dashboard/forms/files";
import type { AnswerErrors } from "@com.synergy/frontend-backend-dashboard/forms/answers";
import type { CountReport } from "@com.synergy/frontend-backend-dashboard/forms/statistics";
import type { PvGuidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";
import type { CalendarSlot } from "../shared/montage/MontageSlotCalendar";
import {
  putFileWithGrant,
  type UploadGrant,
} from "../shared/upload/tokenUpload";
import type { AskPrices } from "./pvServer";

export type SendResult =
  | { montage: "booked" | "taken" | null }
  | { error: string; fields: AnswerErrors };

/** Without one (`null`) nothing leaves the browser: preview and trial. */
export interface FormServer {
  count: (report: CountReport) => void;
  /** Rejects with a sentence for the visitor, or "". */
  upload: (question: string, file: File) => Promise<FormFile>;
  dates: (answers: Record<string, unknown>) => Promise<CalendarSlot[]>;
  prices: AskPrices;
  send: (
    answers: Record<string, unknown>,
    extraNote: string
  ) => Promise<SendResult>;
}

const textOf = (body: unknown): string =>
  isObject(body) && typeof body.error === "string" ? body.error : "";

/** `base`: „/at-AT/api/forms/<company>/<slug>“. */
export function formServer(base: string, visit: string): FormServer {
  const post = async (path: string, body: object, signal?: AbortSignal) => {
    const response = await fetch(`${base}/${path}`, {
      method: "POST",
      // Nobody signs in here, and no cookie is needed.
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visit, ...body }),
      keepalive: path === "count",
      signal,
    });
    const answer: unknown = await response.json().catch(() => null);
    return { isOk: response.ok, answer };
  };

  return {
    count: (report) => {
      post("count", report).catch(() => undefined);
    },
    upload: async (question, file) => {
      const { isOk, answer } = await post("upload", {
        question,
        filename: file.name,
        contentType: file.type,
        size: file.size,
      });
      if (!isOk) throw new Error(textOf(answer));
      const grant = answer as UploadGrant;
      await putFileWithGrant(grant, file).catch(() => {
        throw new Error("");
      });
      return {
        name: file.name,
        path: grant.path,
        size: file.size,
        type: file.type,
      };
    },
    dates: async (answers) => {
      const { isOk, answer } = await post("dates", { answers });
      if (!isOk || !isObject(answer) || !Array.isArray(answer.data)) {
        throw new Error(textOf(answer));
      }
      return answer.data as CalendarSlot[];
    },
    prices: async (configurator, plan, signal) => {
      const { isOk, answer } = await post(
        "price",
        { configurator, plan },
        signal
      );
      if (!isOk || !isObject(answer)) throw new Error(textOf(answer));
      return answer.data as PvGuidePrices;
    },
    send: async (answers, extraNote) => {
      const { isOk, answer } = await post("submit", { answers, extraNote });
      const { data = null, fields = {} } = isObject(answer) ? answer : {};
      if (isOk) {
        const montage = isObject(data) ? data.montage : null;
        return {
          montage: montage === "booked" || montage === "taken" ? montage : null,
        };
      }
      return {
        error: textOf(answer),
        fields: isObject(fields) ? (fields as AnswerErrors) : {},
      };
    },
  };
}
