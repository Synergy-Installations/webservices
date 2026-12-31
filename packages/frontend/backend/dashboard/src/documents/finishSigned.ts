/**
 * What happens after somebody signed: PDF, Abschlussmappe, tasks, mail to
 * both. The signature is safe before any of this begins, so everything here
 * may fail and be done again. Server only.
 */
import { Types } from "mongoose";
import type { StoredFile } from "../auth/submitInput";
import { companyWords } from "../builder/ownText";
import { officeAddress } from "../closing/officeAddress";
import { createTask } from "../daily/taskStore";
import { FREE_TASK_LIMITS } from "../daily/tasks";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { isFeatureOn } from "../platform/featureStore";
import { type Author, editDraft, newDraft } from "../platform/release";
import { readStoredFile } from "../storage/storedFiles";
import type { Acceptance } from "./acceptance";
import { readHandover, saveHandover } from "./paperStore";
import { signedMail } from "./signedMail";
import { momentText, signedFilename } from "./signedPage";
import { openSignedPdf } from "./signedPdf";
import type { SignedDocument } from "./signatures";

/** The PDF into the folder. Text of the problem, or null. */
async function addToFolder(
  { submitId }: SignedDocument,
  { filePath }: StoredFile,
  by: Author
): Promise<string | null> {
  if (!(await isFeatureOn("handoverFolder"))) return null;
  // Somebody may be working on the folder right now.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const folder = await readHandover(submitId);
    if (folder?.items.some((item) => item.filePath === filePath)) return null;
    const edited = folder
      ? editDraft(folder.release, by)
      : { release: newDraft(by) };
    // The customer has it already: only a person adds something to that.
    if ("error" in edited) {
      return "Die Abschlussmappe ist schon übergeben. Bitte die Freigabe zurücknehmen und das PDF dort aufnehmen.";
    }
    const saved = await saveHandover(submitId, folder, {
      items: [...(folder?.items ?? []), { group: "completion", filePath }],
      release: edited.release,
    });
    if (saved) return null;
  }
  return "Das PDF kam nicht in die Abschlussmappe. Bitte dort selbst aufnehmen.";
}

async function mailBoth(
  signed: SignedDocument,
  pdf: Buffer,
  { to, project, url }: Pick<FinishInput, "to" | "project" | "url">
): Promise<string | null> {
  const content = signedMail(
    {
      title: signed.content.title,
      project,
      signedAt: momentText(signed.signedAt),
      names: signed.signatures.map(({ name }) => name),
      url,
    },
    await companyWords("signedPaper")
  );
  const attachment = {
    filename: signedFilename(signed),
    content: pdf,
    contentType: "application/pdf",
  };
  const send = async (address: string): Promise<boolean> => {
    try {
      await sendDashboardMail(address, content, [attachment]);
      return true;
    } catch (error) {
      // It is in the Fehlerbericht.
      console.error("SIGNED_MAIL_FAILED", signed._id, error);
      return false;
    }
  };
  const office = await officeAddress().catch(() => "");
  const [customerGotIt, officeGotIt] = [
    to ? await send(to) : false,
    office && office !== to ? await send(office) : true,
  ];
  if (!to) {
    return "Bei dieser Anfrage gibt es keine E-Mail-Adresse. Bitte dem Kunden das PDF selbst geben.";
  }
  return customerGotIt && officeGotIt
    ? null
    : "Die E-Mail mit dem PDF ging nicht an beide. Bitte unter „Mehr“ noch einmal senden.";
}

export interface FinishInput {
  /** Address of the customer; "" if there is none. */
  to: string;
  project: string;
  /** Where the customer finds it in the dashboard. */
  url: string;
  /** Of the request, for the logo. */
  origin: string;
  by: Author;
}

/** What did not work, in words for the page. Never throws. */
export async function finishSigned(
  signed: SignedDocument,
  input: FinishInput
): Promise<string[]> {
  try {
    const pdf = await openSignedPdf(signed, input.origin);
    const bytes =
      "bytes" in pdf && pdf.bytes
        ? pdf.bytes
        : "file" in pdf
          ? (await readStoredFile(pdf.file.filePath)).bytes
          : null;
    const problems = [
      "file" in pdf
        ? await addToFolder(signed, pdf.file, input.by)
        : "Das PDF ließ sich noch nicht ablegen. Bitte unter „Mehr“ noch einmal versuchen.",
      bytes ? await mailBoth(signed, bytes, input) : null,
    ];
    return problems.filter((problem) => problem !== null);
  } catch (error) {
    console.error("SIGNED_NOT_FINISHED", signed._id, error);
    return [
      "Die Unterschrift ist gespeichert. Das PDF ließ sich noch nicht erstellen, bitte unter „Mehr“ noch einmal versuchen.",
    ];
  }
}

/** „Alle Aufgaben“ gets every Mangel, once. Says how many. */
export async function tasksOfDefects(
  acceptance: Acceptance,
  title: string,
  createdBy: string
): Promise<number> {
  if (!acceptance.defects.length || !(await isFeatureOn("allTasks"))) return 0;
  let count = 0;
  for (const { id, text, dueDate, photos } of acceptance.defects) {
    const [first, ...others] = text.split("\n");
    const isShort = first.length <= FREE_TASK_LIMITS.title;
    try {
      await createTask(
        {
          title: isShort
            ? first
            : `${first.slice(0, FREE_TASK_LIMITS.title - 2)} …`,
          note: [isShort ? others.join("\n") : text, `Aus: ${title}`]
            .filter((part) => part.trim())
            .join("\n\n"),
          submitId: acceptance.submitId,
          assigneeId: null,
          dueDate,
          repeat: null,
        },
        createdBy,
        {
          photos,
          source: {
            kind: "signature",
            id: new Types.ObjectId(acceptance._id),
            item: id,
          },
        }
      );
      count += 1;
    } catch (error) {
      // 11000: it is there already.
      if ((error as { code?: unknown } | null)?.code !== 11000) {
        console.error("DEFECT_TASK_NOT_CREATED", acceptance._id, error);
      }
    }
  }
  return count;
}
