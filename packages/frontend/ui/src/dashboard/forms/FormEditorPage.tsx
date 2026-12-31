"use client";

import { ArrowLeft, Check, Loader2, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  type OpenedForm,
  useGetQuestionnaireQuery,
  useRetireQuestionnaireMutation,
} from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import type { QuestionnaireDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { formState } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import type { QuestionKind } from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import {
  type FormProblem,
  mayPublish,
  publishProblems,
} from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChoiceBar } from "../builder/ChoiceBar";
import { ActionButton, ProblemText } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { FORMS_HREF } from "./addresses";
import { AfterPart } from "./AfterPart";
import type { SaveState } from "./autosave";
import { FormPreview } from "./FormPreview";
import { FormStateBadge } from "./FormStateBadge";
import { LookPart } from "./LookPart";
import { NumbersPart } from "./NumbersPart";
import { OnlinePart } from "./OnlinePart";
import { usePvServer } from "./pv/usePvServer";
import { type Place, QuestionsPart } from "./QuestionsPart";
import { TextsPart } from "./TextsPart";
import { useFormDraft } from "./useFormDraft";
import { useT } from "../shared/language/useT";

const PARTS = [
  { key: "questions", name: "Fragen" },
  { key: "look", name: "Aussehen" },
  { key: "texts", name: "Texte" },
  { key: "after", name: "Danach" },
  { key: "online", name: "Adresse & Website" },
  { key: "numbers", name: "Zahlen" },
] as const;
type Part = (typeof PARTS)[number]["key"];

/** Which part of the editor a problem without a page belongs to. */
const PART_OF: Partial<Record<NonNullable<FormProblem["part"]>, Part>> = {
  after: "after",
  mail: "after",
  texts: "texts",
};

const SaveLine = ({
  state,
  onRetry,
}: {
  state: SaveState;
  onRetry: () => void;
}) => {
  const t = useT();
  return (
    <div className="text-sm">
      <p
        role="status"
        className="inline-flex items-center gap-1.5 text-gray-700"
      >
        {state.at === "saved" && (
          <>
            <Check className="h-4 w-4 text-green-700" aria-hidden="true" />
            {t("Alles gespeichert")}
          </>
        )}
        {(state.at === "saving" || state.at === "waiting") && (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t("Wird gespeichert…")}
          </>
        )}
      </p>
      {state.at === "failed" && (
        <div role="alert" className="text-red-700">
          {t(state.message)}{" "}
          {state.isOver ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={linkClasses}
            >
              {t("Neu laden")}
            </button>
          ) : (
            <button type="button" onClick={onRetry} className={linkClasses}>
              {t("Noch einmal speichern")}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const Editor = ({ opened }: { opened: OpenedForm }) => {
  const t = useT();
  const { form, context, choices, company, maxFileMb } = opened;
  const { draft, change, state, save, saveDetails, publish, isPublishing } =
    useFormDraft(opened);
  const [retire, retiring] = useRetireQuestionnaireMutation();
  const [part, setPart] = useState<Part>("questions");
  const [place, setPlace] = useState<Place>({
    page: draft.pages[0].key,
    question: null,
    isOpen: false,
  });
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  /** What was deleted last, as long as nothing else was changed. */
  const [deleted, setDeleted] = useState<{
    what: string;
    before: QuestionnaireDefinition;
  } | null>(null);

  const problems = useMemo(
    () => publishProblems(draft, context),
    [draft, context]
  );
  const pv = usePvServer(opened.pv);
  const status = formState(form);
  const update = (next: QuestionnaireDefinition) => {
    change(next);
    setDeleted(null);
    setIsDone(false);
    setProblem(null);
  };
  const patch = (next: Partial<QuestionnaireDefinition>) =>
    update({ ...draft, ...next });

  const openProblem = (found: FormProblem) => {
    if (found.page) {
      setPart("questions");
      setPlace({
        page: found.page,
        question: found.question ?? null,
        isOpen: true,
      });
      const id = `open-${found.question ?? found.page}`;
      requestAnimationFrame(() => {
        const row = document.getElementById(id);
        row?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "center" });
      });
    } else if (found.part) {
      setPart(PART_OF[found.part] ?? "online");
    }
    setIsPreviewOpen(false);
  };

  const goOnline = async () => {
    setProblem(null);
    if (!mayPublish(problems)) {
      setPart("online");
      setProblem("Das geht noch nicht online. Unten steht, was fehlt.");
      return;
    }
    const refused = await publish();
    setIsDone(!refused);
    setProblem(refused?.message ?? null);
    setPart("online");
  };

  const hiddenKinds: QuestionKind[] = [
    ...(context.hasMontage ? [] : (["montage"] as const)),
    ...(context.hasPv ? [] : (["pv"] as const)),
  ];
  const hasPreview = part !== "online" && part !== "numbers";
  const isOnline = status === "online";

  return (
    <PageShell
      isWide
      title={form.name}
      intro={
        <Link
          href={FORMS_HREF}
          className={`${linkClasses} inline-flex min-h-[44px] items-center gap-1.5`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("Alle Fragebögen")}
        </Link>
      }
      action={
        <div className="flex flex-wrap items-center gap-3">
          <FormStateBadge state={status} />
          <ActionButton
            variant="primary"
            isBusy={isPublishing}
            disabled={isOnline && state.at === "saved"}
            onClick={goOnline}
          >
            {t(
              form.publishedVersion === null
                ? "Veröffentlichen"
                : status === "retired"
                  ? "Wieder online stellen"
                  : "Änderungen veröffentlichen"
            )}
          </ActionButton>
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SaveLine state={state} onRetry={save} />
        {status !== "draft" && status !== "retired" && (
          <ActionButton
            variant="quiet"
            isBusy={retiring.isLoading}
            onClick={async () => {
              const result = await retire({ id: form.id, isRetired: true });
              setProblem(
                "error" in result ? settingsProblem(result.error).message : null
              );
              setIsDone(false);
            }}
          >
            {t("Vom Netz nehmen")}
          </ActionButton>
        )}
      </div>
      <div role="status">
        {isDone && (
          <p className="mb-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-900">
            {t("Der Fragebogen ist online. Neue Besucher sehen diese Fassung.")}
          </p>
        )}
        {status === "retired" && (
          <p className="mb-4 rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-900">
            {t(
              "Dieser Fragebogen ist vom Netz. Wer die Adresse öffnet, sieht einen kurzen Hinweis. Die Anfragen daraus bleiben."
            )}
          </p>
        )}
        {deleted && (
          <p className="mb-4 flex flex-wrap items-center gap-x-3 rounded-lg border border-gray-300 bg-white px-3 py-1 text-sm text-gray-900">
            {t(`${deleted.what} ist gelöscht.`)}
            <button
              type="button"
              onClick={() => update(deleted.before)}
              className={buttonClasses("quiet")}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              {t("Rückgängig machen")}
            </button>
          </p>
        )}
      </div>
      <ProblemText className="mb-4">{t(problem)}</ProblemText>
      <ChoiceBar
        label={t("Bereich")}
        choices={PARTS.map((entry) => ({
          ...entry,
          name: t(entry.name),
          ...(entry.key === "online" && !mayPublish(problems)
            ? { mark: t("(etwas fehlt)") }
            : {}),
        }))}
        value={part}
        onChange={(next) => {
          setPart(next);
          setIsPreviewOpen(false);
        }}
      />
      {hasPreview && (
        <div className="mb-4 xl:hidden">
          <ActionButton onClick={() => setIsPreviewOpen(!isPreviewOpen)}>
            {t(isPreviewOpen ? "Zurück zum Bearbeiten" : "Vorschau ansehen")}
          </ActionButton>
        </div>
      )}
      <div
        className={
          hasPreview
            ? "grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
            : "max-w-4xl"
        }
      >
        <div
          className={`min-w-0 ${hasPreview && isPreviewOpen ? "hidden xl:block" : ""}`}
        >
          {part === "questions" && (
            <QuestionsPart
              definition={draft}
              place={place}
              problems={problems}
              hiddenKinds={hiddenKinds}
              configurators={context.configurators}
              onPlace={setPlace}
              onChange={update}
              onDelete={(next, what) => {
                update(next);
                setDeleted({ what, before: draft });
              }}
            />
          )}
          {part === "look" && (
            <LookPart
              look={draft.look}
              company={company}
              onChange={(look) => patch({ look })}
            />
          )}
          {part === "texts" && (
            <TextsPart definition={draft} onChange={patch} />
          )}
          {part === "after" && (
            <AfterPart definition={draft} choices={choices} onChange={patch} />
          )}
          {part === "online" && (
            <OnlinePart
              form={form}
              context={context}
              problems={problems}
              onOpen={openProblem}
              onSave={saveDetails}
            />
          )}
          {part === "numbers" && <NumbersPart id={form.id} />}
        </div>
        {hasPreview && (
          <div
            className={`min-w-0 xl:sticky xl:top-16 ${isPreviewOpen ? "" : "hidden xl:block"}`}
          >
            <FormPreview
              definition={draft}
              place={place}
              company={company}
              maxFileMb={maxFileMb}
              pv={pv}
            />
          </div>
        )}
      </div>
    </PageShell>
  );
};

const Opened = ({ id }: { id: string }) => {
  const t = useT();
  const { data, isError, isFetching, refetch, fulfilledTimeStamp } =
    useGetQuestionnaireQuery(id, { refetchOnMountOrArgChange: true });
  // What is in the cache may be older than what somebody else saved.
  const [since] = useState(() => Date.now());
  if (data && (fulfilledTimeStamp ?? 0) >= since) {
    return <Editor key={id} opened={data.data} />;
  }
  return (
    <PageShell title={t("Fragebogen")}>
      {isError && !isFetching ? (
        <EmptyState
          title={t("Der Fragebogen konnte nicht geladen werden")}
          action={
            <span className="flex flex-wrap justify-center gap-2">
              <ActionButton onClick={refetch}>
                {t("Noch einmal versuchen")}
              </ActionButton>
              <Link href={FORMS_HREF} className={buttonClasses("quiet")}>
                {t("Alle Fragebögen")}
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

/** /dashboard/frageboegen/<id>: everything about one questionnaire. */
export const FormEditorPage = ({ id }: { id: string }) => {
  const { isAdmin } = useAccess();
  return (
    <FeatureGate feature="questionnaires" allowed={isAdmin}>
      <Opened id={id} />
    </FeatureGate>
  );
};

export default FormEditorPage;
