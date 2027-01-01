"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useRemoveSampleMutation } from "@com.synergy/frontend-backend-dashboard/api/companyStart";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  Link,
  usePathname,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText } from "../offers/fields";
import { settingsProblem } from "../settings/settingsProblem";
import { linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Marks the sample project; admins remove it with one click. */
export const SampleNote = ({
  submit,
  isLinked = false,
}: {
  submit: { _id: unknown; title?: string | null };
  /** In the list: with the way to the project. */
  isLinked?: boolean;
}) => {
  const t = useT();
  const { isAdmin } = useAccess();
  const router = useRouter();
  const pathname = usePathname();
  const [remove, { isLoading }] = useRemoveSampleMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const onRemove = async () => {
    setProblem(null);
    const result = await remove();
    if ("error" in result) setProblem(settingsProblem(result.error).message);
    else if (pathname !== "/dashboard") router.push("/dashboard");
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-cyan-700 bg-cyan-50 px-3 py-2 text-sm text-gray-900">
      <p className="min-w-0 flex-1 basis-64">
        {isLinked ? (
          <Link
            href={`/dashboard/submits/${submit._id}`}
            data-tour="sample-project"
            className={linkClasses}
          >
            {submit.title || t("Beispielprojekt")}
          </Link>
        ) : (
          <strong className="font-semibold">
            {t("Das ist ein Beispielprojekt.")}
          </strong>
        )}{" "}
        {t(
          "Alles darin ist erfunden. Es zählt nicht mit und schickt keine E-Mails."
        )}
      </p>
      {isAdmin && (
        <ActionButton icon={Trash2} isBusy={isLoading} onClick={onRemove}>
          {t("Beispiel entfernen")}
        </ActionButton>
      )}
      <ProblemText className="w-full">{t(problem)}</ProblemText>
    </div>
  );
};

export default SampleNote;
