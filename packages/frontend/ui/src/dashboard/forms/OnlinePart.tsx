import { CheckCircle2, ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import {
  EMBED_GUIDES,
  embedPath,
  formPath,
  iframeCode,
  scriptCode,
} from "@com.synergy/frontend-backend-dashboard/forms/embed";
import {
  formState,
  type FormsContext,
  type FormView,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import type { FormProblem } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  CheckField,
  Choice,
  CopyButton,
  Hint,
  ProblemText,
  TextField,
} from "../offers/fields";
import { SaveRow } from "../settings/SaveRow";
import {
  type SettingsProblem,
  settingsProblem,
} from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { inputClasses, linkClasses } from "../shared/page/classes";
import { FORM_SETTINGS_HREF } from "./addresses";
import type { FormDetailsPatch } from "./useFormDraft";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

/** What still has to be put right, each with the way to it. */
export const ProblemList = ({
  problems,
  onOpen,
}: {
  problems: readonly FormProblem[];
  onOpen: (problem: FormProblem) => void;
}) => {
  const t = useT();
  return (
    <ul className="flex flex-col gap-1">
      {problems.map((problem) => (
        <li
          key={`${problem.page}-${problem.question}-${problem.text}`}
          className="flex flex-wrap items-center gap-x-3 text-sm text-gray-900"
        >
          <span className="min-w-0 flex-1 basis-60 py-1">
            {!problem.isBlocking && (
              <span className="font-medium">{t("Hinweis:")} </span>
            )}
            {t(problem.text)}
          </span>
          {problem.part === "company" ? (
            <Link
              href={FORM_SETTINGS_HREF}
              className={`${linkClasses} inline-flex min-h-[44px] items-center`}
            >
              {t("Zu den Einstellungen")}
            </Link>
          ) : (
            (problem.page || problem.part) && (
              <button
                type="button"
                onClick={() => onOpen(problem)}
                className={`${linkClasses} min-h-[44px]`}
              >
                {t("Dorthin")}
              </button>
            )
          )}
        </li>
      ))}
    </ul>
  );
};

const CheckCard = ({
  problems,
  onOpen,
}: {
  problems: readonly FormProblem[];
  onOpen: (problem: FormProblem) => void;
}) => {
  const t = useT();
  const isReady = !problems.some(({ isBlocking }) => isBlocking);
  return (
    <Card
      title={t(isReady ? "Der Fragebogen kann online gehen" : "Das fehlt noch")}
      highlight={!isReady}
    >
      {problems.length ? (
        <ProblemList problems={problems} onOpen={onOpen} />
      ) : (
        <p className="flex items-center gap-2 text-sm text-gray-700">
          <CheckCircle2 className="h-5 w-5 text-green-700" aria-hidden="true" />
          {t(
            "Alles in Ordnung. Mit „Veröffentlichen“ oben geht diese Fassung online."
          )}
        </p>
      )}
    </Card>
  );
};

/** Name and address. They count at once, so they have their own „Speichern“. */
const NameCard = ({
  form,
  context,
  onSave,
}: {
  form: FormView;
  context: FormsContext;
  onSave: (patch: FormDetailsPatch) => Promise<SettingsProblem | null>;
}) => {
  const t = useT();
  const [name, setName] = useState(form.name);
  const [slug, setSlug] = useState(form.slug);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const isDirty = name !== form.name || slug !== form.slug;
  const address = `${context.origins.link}${formPath(context.company, form.slug)}`;
  const save = async () => {
    setState("saving");
    const refused = await onSave({ name, slug });
    setProblem(refused);
    setState(refused ? "idle" : "saved");
  };
  return (
    <Card title={t("Name und Adresse")}>
      {form.publishedVersion !== null && !form.isRetired && (
        <div className="mb-4">
          <p className="break-all text-sm text-gray-900">{address}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <CopyButton text={address}>{t("Adresse kopieren")}</CopyButton>
            <a
              href={address}
              target="_blank"
              rel="noreferrer"
              className={`${linkClasses} inline-flex min-h-[44px] items-center gap-1.5 text-sm`}
            >
              {t("Öffnen")}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t("(neues Fenster)")}</span>
            </a>
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("Name (nur für Sie)")}
          value={name}
          maxLength={80}
          error={problem?.fields.name}
          onChange={(text) => {
            setName(text);
            setState("idle");
          }}
        />
        <TextField
          label={t("Ende der Adresse")}
          value={slug}
          maxLength={50}
          error={problem?.fields.slug}
          help={
            slug !== form.slug && form.publishedVersion !== null
              ? t(
                  "Wer noch die alte Adresse hat, kommt dann nicht mehr hin. Auch der Code auf Ihrer Website muss neu kopiert werden."
                )
              : `…${formPath(context.company, slug || "name")}`
          }
          onChange={(text) => {
            setSlug(text);
            setState("idle");
          }}
        />
      </div>
      <SaveRow
        isDirty={isDirty}
        isSaving={state === "saving"}
        isSaved={state === "saved"}
        problem={t(problem?.message ?? null)}
        onSave={save}
        onDiscard={() => {
          setName(form.name);
          setSlug(form.slug);
          setProblem(null);
        }}
      />
    </Card>
  );
};

const CODES = {
  script: "Mit angepasster Höhe",
  plain: "Nur der Rahmen",
} as const;

const EmbedCard = ({
  form,
  context,
  onSave,
}: {
  form: FormView;
  context: FormsContext;
  onSave: (patch: FormDetailsPatch) => Promise<SettingsProblem | null>;
}) => {
  const t = useT();
  const id = useId();
  const [kind, setKind] = useState<keyof typeof CODES>("script");
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const address = `${context.origins.embed}${embedPath(context.company, form.slug)}`;
  const code =
    kind === "script"
      ? scriptCode(address, form.name, form.id)
      : iframeCode(address, form.name);
  const allow = async (website: string, isAllowed: boolean) => {
    setIsSaving(true);
    const refused = await onSave({
      websites: isAllowed
        ? [...form.websites, website]
        : form.websites.filter((other) => other !== website),
    });
    setProblem(refused?.message ?? null);
    setIsSaving(false);
  };
  const isAnyAllowed = form.websites.some((website) =>
    context.websites.includes(website)
  );
  return (
    <Card title={t("Auf Ihrer Website")}>
      <p className="mb-3 text-sm text-gray-600">
        {t(
          "Der Fragebogen erscheint nur auf Websites, die Sie hier erlauben. Sonst bleibt der Rahmen leer."
        )}
      </p>
      {context.websites.length ? (
        <fieldset disabled={isSaving}>
          <legend className="sr-only">{t("Erlaubte Websites")}</legend>
          {context.websites.map((website) => (
            <CheckField
              key={website}
              label={website.replace("https://", "")}
              checked={form.websites.includes(website)}
              onChange={(isAllowed) => allow(website, isAllowed)}
            />
          ))}
        </fieldset>
      ) : (
        <Hint>
          {inParts(
            t(
              "Tragen Sie zuerst Ihre Website bei den <1>Einstellungen unter „Fragebögen“</1> ein."
            ),
            (words) => (
              <Link href={FORM_SETTINGS_HREF} className={linkClasses}>
                {words}
              </Link>
            )
          )}
        </Hint>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      {context.websites.length > 0 && !isAnyAllowed && (
        <p className="mt-2 text-sm font-medium text-amber-900">
          {t("Noch ist keine Website erlaubt.")}
        </p>
      )}
      <div className="mt-5">
        <Choice
          label={t("Welcher Code")}
          options={t.all(CODES)}
          value={kind}
          onChange={setKind}
        />
        <p className="mt-2 text-sm text-gray-600">
          {t(
            kind === "script"
              ? "Der Rahmen wird so hoch wie der Fragebogen und springt beim Seitenwechsel nach oben. Das ist fast immer die bessere Wahl."
              : "Geht überall, auch wo Ihre Website keine Skripte erlaubt. Die Höhe bleibt fest."
          )}
        </p>
        <label htmlFor={id} className="mb-1 mt-3 block text-sm text-gray-900">
          {t("Code zum Einfügen")}
        </label>
        <textarea
          id={id}
          readOnly
          rows={kind === "script" ? 8 : 4}
          value={code}
          onFocus={(event) => event.currentTarget.select()}
          className={`${inputClasses} !font-mono !text-xs`}
        />
        <div className="mt-2">
          <CopyButton text={code}>{t("Code kopieren")}</CopyButton>
        </div>
      </div>
      <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-900">
        {t("So kommt er auf die Seite")}
      </h3>
      <dl className="flex flex-col gap-3 text-sm">
        {EMBED_GUIDES.map(({ name, text }) => (
          <div key={name}>
            <dt className="font-medium text-gray-900">{t(name)}</dt>
            <dd className="text-gray-700">{t(text)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
};

/** Check, address and the code for the own website. */
export const OnlinePart = ({
  form,
  context,
  problems,
  onOpen,
  onSave,
}: {
  form: FormView;
  context: FormsContext;
  problems: readonly FormProblem[];
  onOpen: (problem: FormProblem) => void;
  onSave: (patch: FormDetailsPatch) => Promise<SettingsProblem | null>;
}) => {
  const save = (patch: FormDetailsPatch) =>
    onSave(patch).catch((error: unknown) => settingsProblem(error));
  return (
    <div className="flex flex-col gap-4">
      {(problems.length > 0 || formState(form) !== "online") && (
        <CheckCard problems={problems} onOpen={onOpen} />
      )}
      <NameCard form={form} context={context} onSave={save} />
      {context.hasEmbed && (
        <EmbedCard form={form} context={context} onSave={save} />
      )}
    </div>
  );
};

export default OnlinePart;
