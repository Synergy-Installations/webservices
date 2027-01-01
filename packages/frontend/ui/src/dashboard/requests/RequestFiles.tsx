"use client";

import { FileText, ImageOff, X } from "lucide-react";
import {
  isImageFile,
  orderFileUrl,
} from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import type { ShownFile } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { FileImage } from "../shared/files/FileImage";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Files of a request, with what stands out on a photo. */
export const RequestFiles = ({
  submitId,
  requestId,
  files,
  previews = {},
  hints = {},
  onRemove,
}: {
  submitId: string;
  requestId: string;
  files: readonly ShownFile[];
  previews?: Record<string, string>;
  hints?: Record<string, string>;
  onRemove?: (filePath: string) => void;
}) => {
  const t = useT();
  if (!files.length) return null;
  return (
    <ul className="space-y-2">
      {files.map((file) => {
        const { name, filePath } = file;
        const url = orderFileUrl({
          submitId,
          kind: "request",
          itemId: requestId,
          filePath,
        });
        const warning =
          (file.hint && !file.hint.isFine ? file.hint.text : null) ??
          hints[filePath];
        return (
          <li key={filePath} className="flex items-start gap-3">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className={`flex min-h-[44px] min-w-0 flex-1 items-start gap-3 rounded-lg ${focusRing}`}
            >
              {isImageFile(file) ? (
                <FileImage
                  file={previews[filePath] ?? url}
                  className="h-16 w-16 shrink-0 rounded-lg border border-gray-200 bg-gray-100 object-cover"
                  fallback={
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-gray-100">
                      <ImageOff
                        className="h-5 w-5 text-gray-400"
                        aria-hidden="true"
                      />
                    </span>
                  }
                />
              ) : (
                <FileText
                  className="mt-0.5 h-5 w-5 shrink-0 text-gray-500"
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 text-sm">
                <span className="block break-all text-cyan-800 underline underline-offset-2">
                  {name}
                </span>
                {warning ? (
                  <span className="mt-0.5 block text-amber-900">
                    {t(warning)}
                  </span>
                ) : (
                  file.hint && (
                    <span className="mt-0.5 block text-green-800">
                      {t(file.hint.text)}
                    </span>
                  )
                )}
              </span>
            </a>
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(filePath)}
                aria-label={t(`${name} entfernen`)}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default RequestFiles;
