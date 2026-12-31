import { NextRequest } from "next/server";
import { buildDashboardMail } from "@com.synergy/frontend-backend-dashboard/mail/mailLayout";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/mail/sendDashboardMail";
import {
  isEmail,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  DELETED_ACCOUNT,
  needsSuccessor,
} from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import {
  accountPage,
  deleteAtClerk,
  forgetAccount,
} from "../../_accountDeletion";
import { json, loadDbUser, requireUser } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { currentLanguage } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/** „Konto löschen“: what would happen. Only ever the own account. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("accountDeletion");
  if (off) return off;
  try {
    const data = await accountPage(await loadDbUser(gate.ctx.userId));
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

/** `{ isRead: true }`: they read what goes and what stays. */
async function handleDelete(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("accountDeletion");
  if (off) return off;
  const { userId } = gate.ctx;
  const body = await readJsonBody(req);
  if (!isObject(body) || body.isRead !== true) {
    return json(
      {
        success: false,
        error: "Bitte zuerst bestätigen, dass Sie alles gelesen haben.",
      },
      400
    );
  }
  try {
    const page = await accountPage(await loadDbUser(userId));
    // Asked again here: the others may have gone in the meantime.
    const alone = needsSuccessor(page.companies);
    if (alone.length) {
      return json(
        {
          success: false,
          error: `Zuerst braucht ${alone
            .map(({ name }) => `„${name}“`)
            .join(" und ")} einen anderen Administrator.`,
        },
        409
      );
    }
    // First there: if that fails, nothing has happened yet.
    await deleteAtClerk(userId);
    try {
      await forgetAccount(userId);
    } catch (error) {
      // Clerk tells us about the deletion as well, and does so until it works.
      console.error("ACCOUNT_NOT_FORGOTTEN_YET", error);
    }
    await sayGoodbye(page.emailAddress);
    return json({ success: true, data: null });
  } catch (error) {
    return failed(error);
  }
}

async function sayGoodbye(emailAddress: string): Promise<void> {
  if (!isEmail(emailAddress)) return;
  try {
    await sendDashboardMail(
      emailAddress,
      buildDashboardMail({
        subject: "Ihr Konto ist gelöscht",
        paragraphs: [
          "Ihr Konto im Dashboard ist gelöscht, wie Sie es wollten. Sie können sich damit nicht mehr anmelden.",
          `Was Sie für eine Firma geschrieben oder hochgeladen haben, gehört dieser Firma und bleibt dort. Statt Ihres Namens steht „${DELETED_ACCOUNT}“.`,
        ],
      }),
      [],
      currentLanguage()
    );
  } catch (error) {
    console.error("GOODBYE_NOT_SENT", error);
  }
}

// Their own account: whatever became of the company they are looking at.
export const GET = companyRoute(handleGet, { always: true });
export const DELETE = companyRoute(handleDelete, { always: true });
