"use client";

import { Eye, Monitor, Pencil, RotateCcw, Smartphone } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  findQuestion,
  forVisitors,
  type QuestionnaireDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import type { FormCompany } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { FORM_BACKGROUNDS } from "@com.synergy/frontend-backend-dashboard/forms/look";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { FormRunner } from "../../ownForms/FormRunner";
import { PagePreview } from "../../ownForms/PagePreview";
import type { PvServer } from "../../ownForms/pvServer";
import { ActionButton } from "../offers/fields";
import { buttonClasses } from "../shared/page/classes";
import { type Place, wordsIn } from "./QuestionsPart";
import { useT } from "../shared/language/useT";

/** Pixels across. The questionnaire itself has no other width to know. */
const WIDTHS = { phone: 375, computer: 900 } as const;
type Device = keyof typeof WIDTHS;

const DEVICES: { key: Device; name: string; icon: typeof Monitor }[] = [
  { key: "phone", name: "Handy", icon: Smartphone },
  { key: "computer", name: "Computer", icon: Monitor },
];

/** As wide as the device, made smaller where there is no room for it. */
const Screen = ({
  device,
  children,
}: {
  device: Device;
  children: React.ReactNode;
}) => {
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (!frame.current) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setRoom(entry.contentRect.width)
    );
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const width = WIDTHS[device];
  return (
    <div
      ref={frame}
      className="max-h-[75vh] overflow-auto rounded-xl border border-gray-300 bg-white"
    >
      <div
        className="mx-auto"
        style={{ width, zoom: room ? Math.min(1, room / width) : 1 }}
      >
        {children}
      </div>
    </div>
  );
};

/** The questionnaire as visitors see it, and to try it out. */
export const FormPreview = ({
  definition,
  place,
  company,
  maxFileMb,
  pv,
}: {
  definition: QuestionnaireDefinition;
  place: Place;
  company: FormCompany;
  maxFileMb: number;
  /** Null while the PV-Konfigurator is switched off. */
  pv: PvServer | null;
}) => {
  const t = useT();
  const [device, setDevice] = useState<Device>("phone");
  const shownPv = useMemo(
    () => pv && { ...pv, isTooNarrow: device === "phone" },
    [pv, device]
  );
  /** Null: only looking. A number starts a new trial. */
  const [trial, setTrial] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const today = todayInVienna();
  const shown = forVisitors(definition);
  const conditionText = (key: string) => {
    const condition = findQuestion(definition, key)?.question.showIf;
    return t(condition ? `Nur, wenn ${wordsIn(definition, condition, t)}` : "");
  };
  return (
    <section aria-label={t("Vorschau")} ref={top} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("Vorschau für")} className="flex gap-1">
          {DEVICES.map(({ key, name, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={device === key}
              onClick={() => setDevice(key)}
              className={buttonClasses(
                device === key ? "secondary" : "quiet",
                "px-3"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(name)}
            </button>
          ))}
        </div>
        <span className="ml-auto flex flex-wrap gap-2">
          {trial === null ? (
            <ActionButton icon={Eye} onClick={() => setTrial(1)}>
              {t("Ausprobieren")}
            </ActionButton>
          ) : (
            <>
              <ActionButton
                variant="quiet"
                icon={RotateCcw}
                onClick={() => setTrial(trial + 1)}
              >
                {t("Von vorne")}
              </ActionButton>
              <ActionButton icon={Pencil} onClick={() => setTrial(null)}>
                {t("Zurück zum Bearbeiten")}
              </ActionButton>
            </>
          )}
        </span>
      </div>
      {trial !== null && (
        <p role="status" className="mb-3 text-sm text-gray-700">
          {t(
            "Sie probieren den Fragebogen aus. Es entsteht keine Anfrage und es geht keine E-Mail hinaus."
          )}
        </p>
      )}
      <Screen device={device}>
        {trial === null ? (
          <PagePreview
            definition={shown}
            page={place.page}
            marked={place.question}
            company={company}
            today={today}
            pv={shownPv}
            conditionText={conditionText}
          />
        ) : (
          <FormRunner
            key={trial}
            definition={shown}
            company={company}
            today={today}
            maxFileMb={maxFileMb}
            server={null}
            pv={shownPv}
            onStep={() => top.current?.scrollIntoView({ block: "nearest" })}
          />
        )}
      </Screen>
      {FORM_BACKGROUNDS[definition.look.background].color === "transparent" && (
        <p className="mt-2 text-sm text-gray-600">
          {t("Eingebettet sieht man dahinter den Hintergrund Ihrer Website.")}
        </p>
      )}
    </section>
  );
};

export default FormPreview;
