"use client";

import { usePathname } from "next/navigation";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { IsUpdateVaultLoadingState } from "@com.synergy/frontend-ui/VaultSubmitSettings";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetVaultQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { ChevronLeft, Loader2, Settings } from "lucide-react";
import { buttonClasses, focusRing } from "../../shared/page/classes";

/* eslint-disable-next-line */
export interface SingleVaultTabsProps {
  params: { id: string; vaultId?: string };
  SingleVaultTabsEdit?: SingleVaultTabsEdit;
}

interface SingleVaultTabsEdit {
  saveVaultToggle: boolean;
  setSaveVaultToggle: (saveVaultToggle: boolean) => void;
  editVaultToggle: boolean;
  setEditVaultToggle: (editVaultToggle: boolean) => void;
  isUpdateVaultLoading: IsUpdateVaultLoadingState;
  setIsUpdateVaultLoading: React.Dispatch<
    React.SetStateAction<IsUpdateVaultLoadingState>
  >;
}

const backClasses = `-ml-2 inline-flex min-h-[44px] items-center gap-0.5 rounded px-2 text-sm font-medium text-cyan-700 hover:text-cyan-900 hover:underline ${focusRing}`;

/**
 * Head of an open folder: the way back, its name and — for those who
 * may change something — the settings.
 */
export const SingleVaultTabs = (props: SingleVaultTabsProps) => {
  const {
    params: { id, vaultId },
    SingleVaultTabsEdit: edit,
  } = props;

  const isSettings = !!usePathname()?.includes("settings");
  const access = useAccess();
  const { data } = useGetVaultQuery(
    { submitId: id, vaultId: vaultId ?? "" },
    { skip: !vaultId }
  );
  const { data: submit } = useGetSubmitQuery(id);
  const vault = data?.data?.vault as
    | (ContentAccessShape & { title?: string; description?: string })
    | undefined;
  // Only what is shown; the server checks every change itself.
  const mayChange =
    !!vault &&
    (access.canManageContentAccess(vault, "vaults") ||
      access.contentCapabilities(vault, "vaults", submit?.data).edit);

  const folderHref = `/dashboard/submits/${id}/vaults/${vaultId}/assets`;

  return (
    <div className="-mt-3 mb-4">
      {isSettings ? (
        <Link href={folderHref} className={backClasses}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Zurück zum Ordner
        </Link>
      ) : (
        <Link
          href={`/dashboard/submits/${id}/vaults`}
          className={backClasses}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Alle Ordner
        </Link>
      )}
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-gray-900 [overflow-wrap:anywhere]">
            {vault?.title}
          </h2>
          {!isSettings && vault?.description && (
            <p className="line-clamp-2 text-sm text-gray-600">
              {vault.description}
            </p>
          )}
        </div>
        {!isSettings && mayChange && (
          <Link
            href={`/dashboard/submits/${id}/vaults/${vaultId}/settings`}
            className={buttonClasses("quiet", "shrink-0 max-sm:!px-2.5")}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span className="max-sm:sr-only">Einstellungen</span>
          </Link>
        )}
        {isSettings && edit && mayChange && (
          <div className="flex shrink-0 gap-2 pb-1">
            <button
              type="button"
              onClick={() => edit.setEditVaultToggle(!edit.editVaultToggle)}
              className={buttonClasses("secondary")}
            >
              {edit.editVaultToggle ? "Abbrechen" : "Bearbeiten"}
            </button>
            {edit.editVaultToggle && (
              <button
                type="button"
                onClick={() => edit.setSaveVaultToggle(true)}
                className={buttonClasses("primary")}
              >
                Speichern
                {(edit.isUpdateVaultLoading.titleDesc ||
                  edit.isUpdateVaultLoading.membersRights) && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SingleVaultTabs;
