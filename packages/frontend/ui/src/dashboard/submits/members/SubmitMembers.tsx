"use client";
import { useStepEditing } from "../../steps/useStepEditing";
import { EditActions } from "../../shared/page/EditActions";
import { SubmitPage } from "../detail/SubmitPage";
import { buttonClasses } from "../../shared/page/classes";
import SumbitMembersRights from "./SumbitMembersRights";
import { GuestCompaniesCard } from "../../portal/guests/GuestCompaniesCard";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SubmitMembersProps {
  params: { id: string };
}

export const SubmitMembers = (props: SubmitMembersProps) => {
  const t = useT();
  const {
    params,
    params: { id: submitId },
  } = props;

  const { bar, saveRef } = useStepEditing();
  const { data: submit, isLoading: isGetSubmitLoading } =
    useGetSubmitQuery(submitId);
  const [updateSubmit] = useUpdateSubmitMutation();

  // "Edit" only for who may change the members: the project's admin or
  // "Rechte zuteilen". An Anfrage is never public, so there is no
  // visibility to change.
  const access = useAccess();
  const mayEdit = access.canManageSubmitMembers(submit?.data);

  return (
    <SubmitPage submitId={submitId}>
      <div className="max-w-3xl">
        <div className="mb-4 flex min-h-[44px] flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">
            {t("Personen")}
          </h2>
          {mayEdit && !bar.isEditing && (
            <button
              type="button"
              onClick={() => bar.setIsEditing(true)}
              className={buttonClasses("secondary")}
            >
              {t("Bearbeiten")}
            </button>
          )}
        </div>
        <SumbitMembersRights
          params={params}
          submit={submit?.data}
          updateSubmit={updateSubmit}
          isGetSubmitLoading={isGetSubmitLoading}
          editSubmitToggle={bar.isEditing}
          saveRef={saveRef}
          actions={<EditActions {...bar} />}
          styles={{
            containerClassName:
              "rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5",
          }}
        />
        {mayEdit && <GuestCompaniesCard submitId={submitId} />}
      </div>
    </SubmitPage>
  );
};

export default SubmitMembers;
