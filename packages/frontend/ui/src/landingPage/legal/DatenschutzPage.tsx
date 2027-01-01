import type { UploadNotice } from "@com.synergy/frontend-backend-dashboard/storage/uploadNotice";
import LegalDocument from "../../shared/legal/LegalDocument";

/**
 * Which sentence stands in place of the one about uploaded files (8.7), below
 * `variants` in the messages. The text itself holds for "30-days".
 */
export const UPLOAD_SENTENCES: Record<
  UploadNotice,
  Readonly<Record<string, string>>
> = {
  "30-days": {},
  project: {
    "sections.section08.blocks.block21.items.item01": "variants.uploadsKept",
  },
};

export const DatenschutzPage = ({
  uploadNotice,
}: {
  /** What holds for files that are uploaded now. */
  uploadNotice: UploadNotice;
}) => (
  <LegalDocument
    documentKey="Datenschutz"
    instead={UPLOAD_SENTENCES[uploadNotice]}
  />
);

export default DatenschutzPage;
