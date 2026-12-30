import {
  canReadContent,
  canReadSubmit,
  canSeeStepTasks,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { ProjectFile } from "@com.synergy/frontend-backend-dashboard/documents/projectFiles";
import { readProjectFiles } from "@com.synergy/frontend-backend-dashboard/documents/projectFileStore";
import type { OrderGate } from "./_order";

/** Every file of the Anfrage this user may open, wherever it hangs. */
export const filesForUser = ({
  submitId,
  ctx,
  submit,
  role,
  getEmailAddresses,
}: Omit<OrderGate, "mayManage">): Promise<ProjectFile[]> =>
  readProjectFiles(submitId, {
    mayRead: (content, kind) =>
      canReadContent(ctx, content, kind, () =>
        canReadSubmit(ctx, submit, getEmailAddresses)
      ),
    seesTasks: (step) => canSeeStepTasks(ctx, step, role === "customer"),
    isOnTeam: role === "office" || role === "crew",
  });
