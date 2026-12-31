"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  type ListedConfigurator,
  useGetPvConfiguratorQuery,
  useSavePvConfiguratorMutation,
} from "@com.synergy/frontend-backend-dashboard/api/pvConfigurators";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { parsePvOptions } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChoiceBar } from "../../builder/ChoiceBar";
import { ActionButton } from "../../offers/fields";
import { FeatureGate } from "../../platform/FeatureGate";
import { SaveRow } from "../../settings/SaveRow";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { PageShell } from "../../shared/page/PageShell";
import { PV_CONFIGURATORS_HREF } from "../addresses";
import { AssumptionsPart } from "./AssumptionsPart";
import { ExtrasPart } from "./ExtrasPart";
import { GeneralPart } from "./GeneralPart";
import { OfferPart } from "./OfferPart";
import { draftOf, type PvDraft, typedOptions } from "./optionsDraft";
import { type PartKey, PARTS, wrongParts } from "./parts";
import { PricesPart } from "./PricesPart";
import { TextsPart } from "./TextsPart";
import { TryPart } from "./TryPart";
import { useT } from "../../shared/language/useT";

const Editor = ({ opened }: { opened: ListedConfigurator }) => {
  const t = useT();
  const [save, { isLoading: isSaving }] = useSavePvConfiguratorMutation();
  /** What is saved; `opened` can already be what somebody else saved. */
  const [stored, setStored] = useState(opened);
  const [name, setName] = useState(opened.name);
  const [draft, setDraft] = useState<PvDraft>(() => draftOf(opened.options));
  const [part, setPart] = useState<PartKey>("general");
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);

  const isDirty = useMemo(
    () =>
      name !== stored.name ||
      JSON.stringify(draft) !== JSON.stringify(draftOf(stored.options)),
    [name, draft, stored]
  );
  useEffect(() => {
    if (!isDirty) return undefined;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isDirty]);

  const parsed = useMemo(() => parsePvOptions(typedOptions(draft)), [draft]);
  const change = (patch: Partial<PvDraft>) => {
    setDraft((before) => ({ ...before, ...patch }));
    setIsSaved(false);
  };
  const reset = (next: ListedConfigurator) => {
    setStored(next);
    setName(next.name);
    setDraft(draftOf(next.options));
    setProblem(null);
  };
  const refuse = (found: SettingsProblem) => {
    setProblem(found);
    const wrong = wrongParts(found.fields);
    if (wrong.length && !wrong.includes(part)) setPart(wrong[0]);
  };
  const submit = async () => {
    // The same check as on the server, for an answer without waiting.
    const fields = {
      ...(name.trim() ? {} : { name: t("Bitte einen Namen eintragen.") }),
      ...("errors" in parsed ? parsed.errors : {}),
    };
    if (Object.keys(fields).length) {
      refuse({ message: FIELDS_WRONG, fields });
      return;
    }
    const result = await save({
      id: stored.id,
      version: stored.version,
      name,
      options: typedOptions(draft),
    });
    if ("error" in result) {
      refuse(settingsProblem(result.error));
      return;
    }
    reset(result.data.data);
    setIsSaved(true);
  };

  const errors = problem?.fields ?? {};
  const wrong = wrongParts(errors);
  const props = { draft, errors, onChange: change };
  return (
    <PageShell
      title={stored.name}
      intro={
        <>
          <Link
            href={PV_CONFIGURATORS_HREF}
            className={`${linkClasses} inline-flex min-h-[44px] items-center gap-1.5`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("Alle PV-Konfiguratoren")}
          </Link>
          <span className="block">
            {t(
              opened.usedIn.length
                ? `Was Sie speichern, gilt sofort in: ${opened.usedIn.join(", ")}.`
                : "Er steht noch in keinem Fragebogen. Wählen Sie ihn dort bei der Frage „PV-Konfigurator“ aus."
            )}
          </span>
        </>
      }
    >
      <ChoiceBar
        label={t("Bereich")}
        choices={PARTS.map((entry) => ({
          ...entry,
          name: t(entry.name),
          ...(wrong.includes(entry.key) ? { mark: t("(bitte prüfen)") } : {}),
        }))}
        value={part}
        onChange={setPart}
      />
      {part === "general" && (
        <GeneralPart
          {...props}
          name={name}
          onName={(next) => {
            setName(next);
            setIsSaved(false);
          }}
        />
      )}
      {part === "offer" && <OfferPart {...props} />}
      {part === "extras" && <ExtrasPart {...props} />}
      {part === "prices" && <PricesPart {...props} configurator={opened} />}
      {part === "assumptions" && <AssumptionsPart {...props} />}
      {part === "texts" && <TextsPart {...props} />}
      {part === "try" && (
        <TryPart
          configurator={opened}
          name={name}
          options={"value" in parsed ? parsed.value : stored.options}
          isDirty={isDirty}
        />
      )}
      <SaveRow
        isDirty={isDirty}
        isSaving={isSaving}
        isSaved={isSaved}
        problem={t(problem?.message ?? null)}
        onSave={submit}
        onDiscard={() => reset(stored)}
      />
    </PageShell>
  );
};

const Opened = ({ id }: { id: string }) => {
  const t = useT();
  const { data, isError, isFetching, refetch, fulfilledTimeStamp } =
    useGetPvConfiguratorQuery(id, { refetchOnMountOrArgChange: true });
  // What is in the cache may be older than what somebody else saved.
  const [since] = useState(() => Date.now());
  if (data && (fulfilledTimeStamp ?? 0) >= since) {
    return <Editor key={id} opened={data.data} />;
  }
  return (
    <PageShell title={t("PV-Konfigurator")}>
      {isError && !isFetching ? (
        <EmptyState
          title={t("Der PV-Konfigurator konnte nicht geladen werden")}
          action={
            <span className="flex flex-wrap justify-center gap-2">
              <ActionButton onClick={refetch}>
                {t("Noch einmal versuchen")}
              </ActionButton>
              <Link
                href={PV_CONFIGURATORS_HREF}
                className={buttonClasses("quiet")}
              >
                {t("Alle PV-Konfiguratoren")}
              </Link>
            </span>
          }
        >
          {t("Vielleicht wurde er gelöscht.")}
        </EmptyState>
      ) : (
        <p role="status" className="text-sm text-gray-600">
          {t("Wird geladen…")}
        </p>
      )}
    </PageShell>
  );
};

/** /dashboard/frageboegen/pv-konfiguratoren/<id> */
export const PvConfiguratorEditorPage = ({ id }: { id: string }) => {
  const { isAdmin } = useAccess();
  return (
    <FeatureGate feature="ownPvConfigurators" allowed={isAdmin}>
      <Opened id={id} />
    </FeatureGate>
  );
};

export default PvConfiguratorEditorPage;
