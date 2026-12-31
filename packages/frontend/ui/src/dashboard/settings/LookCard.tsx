"use client";

import { useState } from "react";
import {
  useGetCompanyLookQuery,
  useRemoveCompanyLogoMutation,
  useSaveCompanyColorsMutation,
  useSaveCompanyLogoMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import { logoPath } from "@com.synergy/frontend-backend-dashboard/companies/logoAddress";
import {
  type CompanyLook,
  parseColors,
} from "@com.synergy/frontend-backend-dashboard/companies/look";
import {
  type MeData,
  useAccess,
} from "@com.synergy/frontend-backend-dashboard/meApi";
import { ColorFields } from "../companies/look/ColorFields";
import { LogoField } from "../companies/look/LogoField";
import { LookPreview } from "../companies/look/LookPreview";
import { Card } from "../shared/page/Card";
import { SaveRow } from "./SaveRow";
import { SettingsLoading } from "./SettingsLoading";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "./settingsProblem";
import { useT } from "../shared/language/useT";

/** Logo and colours, with a preview. */
export const LookCard = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const query = useGetCompanyLookQuery();
  const { me } = useAccess();
  const look = query.data?.data;
  return (
    <Card title={t("Logo und Farben")} className={className}>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {t(
          "Gilt im Dashboard, in E-Mails und auf PDFs. Wo nichts gewählt ist, bleibt alles, wie es ist."
        )}
      </p>
      {look && me ? (
        <LookFields stored={look} company={me.company} />
      ) : (
        <SettingsLoading query={query} />
      )}
    </Card>
  );
};

const LookFields = ({
  stored,
  company,
}: {
  stored: CompanyLook;
  company: MeData["company"];
}) => {
  const t = useT();
  const [saveColors, { isLoading: isSaving }] = useSaveCompanyColorsMutation();
  const [saveLogo, { isLoading: isUploading }] = useSaveCompanyLogoMutation();
  const [removeLogo, { isLoading: isRemoving }] =
    useRemoveCompanyLogoMutation();
  const { logo, color, accentColor } = stored;
  const [draft, setDraft] = useState({ color, accentColor });
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const [logoProblem, setLogoProblem] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);

  const changeLogo = async (
    change: Promise<{ data?: unknown } | { error?: unknown }>
  ) => {
    setLogoProblem(null);
    const result = await change;
    if ("error" in result && result.error) {
      setLogoProblem(
        settingsProblem(
          result.error,
          "Das Logo konnte nicht geändert werden. Bitte gleich noch einmal versuchen."
        ).message
      );
    }
  };

  const submit = async () => {
    const parsed = parseColors(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await saveColors(parsed.value);
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      return;
    }
    setDraft(parsed.value);
    setIsSaved(true);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        <LogoField
          src={logoPath(company.id, logo)}
          isBusy={isUploading || isRemoving}
          problem={t(logoProblem)}
          onPick={(file) => changeLogo(saveLogo(file))}
          onRemove={() => changeLogo(removeLogo())}
        />
        <div>
          <ColorFields
            value={draft}
            errors={problem?.fields}
            onChange={(next) => {
              setDraft(next);
              setIsSaved(false);
              setProblem(null);
            }}
          />
          <SaveRow
            isDirty={draft.color !== color || draft.accentColor !== accentColor}
            isSaving={isSaving}
            isSaved={isSaved}
            problem={t(problem?.message ?? null)}
            onSave={submit}
            onDiscard={() => {
              setDraft({ color, accentColor });
              setProblem(null);
            }}
          />
        </div>
      </div>
      <div className="min-w-0">
        <p className="mb-2 text-sm font-medium text-gray-900">
          {t("Vorschau")}
        </p>
        <LookPreview
          company={{ id: company.id, name: company.name, logo }}
          colors={draft}
        />
      </div>
    </div>
  );
};

export default LookCard;
