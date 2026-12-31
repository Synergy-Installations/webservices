"use client";

import { ClipboardList, Plus } from "lucide-react";
import { useState } from "react";
import {
  useCreateQuestionnaireMutation,
  useDeleteQuestionnaireMutation,
  useGetQuestionnairesQuery,
  useRetireQuestionnaireMutation,
} from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import { formPath } from "@com.synergy/frontend-backend-dashboard/forms/embed";
import {
  type FormsContext,
  formState,
  type FormView,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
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
} from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import {
  FORM_SETTINGS_HREF,
  FORMS_HREF,
  PV_CONFIGURATORS_HREF,
} from "./addresses";
import { FormStateBadge } from "./FormStateBadge";
import { NewForm } from "./NewForm";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

const MAX_NAME = 80;

const dayOf = (time: string): string =>
  formatDay(todayInVienna(new Date(time)));

const FormRow = ({
  form,
  context,
}: {
  form: FormView;
  context: FormsContext;
}) => {
  const t = useT();
  const router = useRouter();
  const [create, creating] = useCreateQuestionnaireMutation();
  const [retire, retiring] = useRetireQuestionnaireMutation();
  const [remove, removing] = useDeleteQuestionnaireMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isBusy = creating.isLoading || retiring.isLoading || removing.isLoading;
  const state = formState(form);
  const address = `${context.origins.link}${formPath(context.company, form.slug)}`;
  const show = (result: object) =>
    setProblem(
      "error" in result
        ? settingsProblem(
            result.error,
            "Das hat nicht geklappt. Bitte gleich noch einmal versuchen."
          ).message
        : null
    );
  const copy = async () => {
    const result = await create({
      name: `${form.name.slice(0, MAX_NAME - 8)} (Kopie)`,
      copyOf: form.id,
    });
    show(result);
    if (!("error" in result) && result.data) {
      router.push(`${FORMS_HREF}/${result.data.data.id}`);
    }
  };
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="min-w-0 break-words text-base font-semibold text-gray-900">
          {form.name}
        </h2>
        <FormStateBadge state={state} />
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {t(`Zuletzt geändert am ${dayOf(form.updatedAt)}`)}
      </p>
      {(state === "online" || state === "changed") && (
        <a
          href={address}
          target="_blank"
          rel="noreferrer"
          className={`${linkClasses} mt-1 inline-flex min-h-[44px] items-center break-all text-sm`}
        >
          {address.replace("https://", "")}
          <span className="sr-only"> {t("(neues Fenster)")}</span>
        </a>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      {isAsking ? (
        <div className="mt-3">
          <Question
            confirm={t("Ja, löschen")}
            variant="danger"
            isBusy={isBusy}
            onCancel={() => setIsAsking(false)}
            onConfirm={async () => {
              show(await remove(form.id));
              setIsAsking(false);
            }}
          >
            {t(`„${form.name}“ löschen? Er war noch nie online.`)}
          </Question>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`${FORMS_HREF}/${form.id}`}
            className={buttonClasses("secondary")}
          >
            {t("Bearbeiten")}
            <span className="sr-only">: {form.name}</span>
          </Link>
          <MoreMenu
            about={`„${form.name}“`}
            disabled={isBusy}
            actions={[
              { label: t("Kopieren"), onClick: copy },
              (state === "online" || state === "changed") && {
                label: t("Vom Netz nehmen"),
                onClick: async () =>
                  show(await retire({ id: form.id, isRetired: true })),
              },
              state === "retired" && {
                label: t("Wieder online stellen"),
                onClick: async () =>
                  show(await retire({ id: form.id, isRetired: false })),
              },
              form.publishedVersion === null && {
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

const Forms = () => {
  const t = useT();
  const { isOn } = useFeatures();
  const query = useGetQuestionnairesQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [isNew, setIsNew] = useState(false);
  const answer = query.data?.data;
  const add = (
    <ActionButton variant="primary" icon={Plus} onClick={() => setIsNew(true)}>
      {t("Neuer Fragebogen")}
    </ActionButton>
  );
  return (
    <PageShell
      title={t("Fragebögen")}
      intro={
        <>
          {t(
            "Fragen Sie Ihre Kunden, was Sie wissen müssen. Jede Antwort wird zu einer Anfrage im Dashboard."
          )}
          {isOn("ownPvConfigurators") && (
            <Link
              href={PV_CONFIGURATORS_HREF}
              className={`${linkClasses} flex min-h-[44px] w-fit items-center`}
            >
              {t("Eigene PV-Konfiguratoren")}
            </Link>
          )}
        </>
      }
      action={!isNew && !!answer?.forms.length && add}
    >
      {isNew && <NewForm onClose={() => setIsNew(false)} />}
      {!answer ? (
        <QueryState
          query={query}
          failed={t("Die Fragebögen konnten nicht geladen werden.")}
        />
      ) : answer.forms.length ? (
        <>
          {!answer.context.privacyUrl && (
            <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-900">
              {inParts(
                t(
                  "Bevor ein Fragebogen online geht, braucht er die Adresse Ihrer Datenschutzseite. Tragen Sie sie einmal bei den <1>Einstellungen</1> ein."
                ),
                (words) => (
                  <Link href={FORM_SETTINGS_HREF} className={linkClasses}>
                    {words}
                  </Link>
                )
              )}
            </p>
          )}
          <ul className="flex flex-col gap-4">
            {answer.forms.map((form) => (
              <FormRow key={form.id} form={form} context={answer.context} />
            ))}
          </ul>
        </>
      ) : (
        !isNew && (
          <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
            <EmptyState
              icon={ClipboardList}
              title={t("Noch kein Fragebogen")}
              action={add}
            >
              {t(
                "Beginnen Sie mit einer Vorlage, zum Beispiel für PV-Montage oder eine Besichtigung, und ändern Sie, was Sie möchten."
              )}
            </EmptyState>
          </div>
        )
      )}
    </PageShell>
  );
};

/** /dashboard/frageboegen: all questionnaires of the company. */
export const FormsPage = () => {
  const { isAdmin } = useAccess();
  return (
    <FeatureGate feature="questionnaires" allowed={isAdmin}>
      <Forms />
    </FeatureGate>
  );
};

export default FormsPage;
