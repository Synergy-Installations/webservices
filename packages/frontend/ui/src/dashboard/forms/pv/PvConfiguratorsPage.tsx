"use client";

import { ArrowLeft, Plus, Sun } from "lucide-react";
import { useState } from "react";
import {
  type ListedConfigurator,
  useCreatePvConfiguratorMutation,
  useDeletePvConfiguratorMutation,
  useGetPvConfiguratorsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/pvConfigurators";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  MoreMenu,
  ProblemText,
  Question,
  QueryState,
  TextField,
} from "../../offers/fields";
import { FeatureGate } from "../../platform/FeatureGate";
import {
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { PageShell } from "../../shared/page/PageShell";
import { FORMS_HREF, PV_CONFIGURATORS_HREF } from "../addresses";
import { useT } from "../../shared/language/useT";

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";
const MAX_NAME = 80;

const NewConfigurator = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const router = useRouter();
  const [create, { isLoading }] = useCreatePvConfiguratorMutation();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const submit = async () => {
    setProblem(null);
    const result = await create({ name });
    if ("error" in result) setProblem(settingsProblem(result.error, FAILED));
    else router.push(`${PV_CONFIGURATORS_HREF}/${result.data.data.id}`);
  };
  return (
    <Card title={t("Neuer PV-Konfigurator")} className="mb-6">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isLoading) submit();
        }}
      >
        <TextField
          autoFocus
          className="max-w-md"
          label={t("Name")}
          help={t(
            "Zum Beispiel „Einfamilienhaus“ oder „Gewerbe“. Er steht auch in der Anfrage."
          )}
          value={name}
          maxLength={MAX_NAME}
          error={problem?.fields.name}
          onChange={setName}
        />
        <ProblemText className="mt-3">
          {t(problem && !problem.fields.name ? problem.message : null)}
        </ProblemText>
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Anlegen")}
          </ActionButton>
          <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </form>
    </Card>
  );
};

const Row = ({ configurator }: { configurator: ListedConfigurator }) => {
  const t = useT();
  const { id, name, prices, usedIn } = configurator;
  const router = useRouter();
  const [create, creating] = useCreatePvConfiguratorMutation();
  const [remove, removing] = useDeletePvConfiguratorMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const copy = async () => {
    const result = await create({
      name: `${name.slice(0, MAX_NAME - 8)} (Kopie)`,
      copyOf: id,
    });
    if ("error" in result) {
      setProblem(settingsProblem(result.error, FAILED).message);
    } else router.push(`${PV_CONFIGURATORS_HREF}/${result.data.data.id}`);
  };
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="break-words text-base font-semibold text-gray-900">
        {name}
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        {t(
          prices
            ? `Preisliste vom ${formatDay(prices.stand)}`
            : "Noch keine Preisliste, deshalb ohne Preise"
        )}
      </p>
      <p className="mt-1 break-words text-sm text-gray-600">
        {t(
          usedIn.length
            ? `Steht in: ${usedIn.join(", ")}`
            : "Steht noch in keinem Fragebogen"
        )}
      </p>
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      {isAsking ? (
        <div className="mt-3">
          <Question
            confirm={t("Ja, löschen")}
            variant="danger"
            isBusy={removing.isLoading}
            onCancel={() => setIsAsking(false)}
            onConfirm={async () => {
              const result = await remove(id);
              setProblem(
                "error" in result
                  ? settingsProblem(result.error, FAILED).message
                  : null
              );
              setIsAsking(false);
            }}
          >
            {t(`„${name}“ mit seiner Preisliste löschen?`)}
          </Question>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`${PV_CONFIGURATORS_HREF}/${id}`}
            className={buttonClasses("secondary")}
          >
            {t("Bearbeiten")}
            <span className="sr-only">: {name}</span>
          </Link>
          <MoreMenu
            about={`„${name}“`}
            disabled={creating.isLoading || removing.isLoading}
            actions={[
              { label: t("Kopieren"), onClick: copy },
              !usedIn.length && {
                label: t("Löschen"),
                isDanger: true,
                onClick: () => setIsAsking(true),
              },
            ]}
          />
        </div>
      )}
    </li>
  );
};

const Configurators = () => {
  const t = useT();
  const query = useGetPvConfiguratorsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [isNew, setIsNew] = useState(false);
  const list = query.data?.data;
  const add = (
    <ActionButton variant="primary" icon={Plus} onClick={() => setIsNew(true)}>
      {t("Neuer PV-Konfigurator")}
    </ActionButton>
  );
  return (
    <PageShell
      title={t("PV-Konfiguratoren")}
      intro={
        <>
          <Link
            href={FORMS_HREF}
            className={`${linkClasses} inline-flex min-h-[44px] items-center gap-1.5`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("Fragebögen")}
          </Link>
          <span className="block">
            {t(
              "Mit Ihren Modulen, Preisen und Texten. Im Fragebogen wählen Sie bei der Frage „PV-Konfigurator“ aus, welcher gezeigt wird."
            )}
          </span>
        </>
      }
      action={!isNew && !!list?.length && add}
    >
      {isNew && <NewConfigurator onClose={() => setIsNew(false)} />}
      {!list ? (
        <QueryState
          query={query}
          failed={t("Die PV-Konfiguratoren konnten nicht geladen werden.")}
        />
      ) : list.length ? (
        <ul className="flex flex-col gap-4">
          {list.map((configurator) => (
            <Row key={configurator.id} configurator={configurator} />
          ))}
        </ul>
      ) : (
        !isNew && (
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
            <EmptyState
              icon={Sun}
              title={t("Noch kein eigener PV-Konfigurator")}
              action={add}
            >
              {t(
                "Ohne eigenen zeigt der Fragebogen den Standard-Konfigurator mit allgemeinen Werten."
              )}
            </EmptyState>
          </div>
        )
      )}
    </PageShell>
  );
};

/** /dashboard/frageboegen/pv-konfiguratoren */
export const PvConfiguratorsPage = () => {
  const { isAdmin } = useAccess();
  return (
    <FeatureGate feature="ownPvConfigurators" allowed={isAdmin}>
      <Configurators />
    </FeatureGate>
  );
};

export default PvConfiguratorsPage;
