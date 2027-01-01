import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { picturePath } from "@com.synergy/frontend-backend-dashboard/services/picture";
import { STEP_PHASES } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import { Camera, FileText, MessageSquare } from "lucide-react";
import { FormIcon } from "../../ownForms/icons";
import { useT } from "../shared/language/useT";

const PICTURES = {
  photo: Camera,
  document: FileText,
  answer: MessageSquare,
} as const;

/** „So sieht es der Kunde“: the card, what is needed and the texts. */
export const ServicePreview = ({ service }: { service: Service }) => {
  const t = useT();
  const { name, description, icon, requirements, phaseTexts } = service;
  const needed = requirements.filter(
    ({ from, title }) => from === "customer" && title
  );
  const texts = phaseTexts.flatMap(({ meaning, customer }, phase) =>
    meaning || customer ? [{ phase, meaning, customer }] : []
  );
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-gray-300 bg-white p-4 text-center">
        <FormIcon name={icon} className="mx-auto h-10 w-10 text-cyan-800" />
        <p className="mt-2 break-words font-semibold text-gray-900">
          {name || t("Ohne Namen")}
        </p>
        {description && (
          <p className="mt-1 break-words text-sm text-gray-600">
            {description}
          </p>
        )}
      </div>
      {needed.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-900">
            {t("Das brauchen wir von Ihnen")}
          </p>
          <ul className="space-y-2">
            {needed.map((entry) => {
              const Picture = PICTURES[entry.kind];
              const path = picturePath(entry.picture);
              return (
                <li
                  key={entry.id}
                  className="flex gap-3 rounded-lg border border-gray-200 bg-white p-3"
                >
                  <Picture
                    className="mt-0.5 h-5 w-5 shrink-0 text-cyan-800"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block break-words font-medium text-gray-900">
                      {entry.title}
                      {!entry.isRequired && (
                        <span className="font-normal text-gray-600">
                          {" "}
                          {t("(freiwillig)")}
                        </span>
                      )}
                    </span>
                    {entry.hint && (
                      <span className="block break-words text-gray-600">
                        {entry.hint}
                      </span>
                    )}
                    {path && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={path}
                        alt={t(`Beispiel für „${entry.title}“`)}
                        className="mt-2 max-h-40 rounded-lg"
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {texts.length > 0 && (
        <ol className="space-y-3">
          {texts.map(({ phase, meaning, customer }) => (
            <li key={phase} className="text-sm">
              <p className="font-semibold text-gray-900">
                {t(STEP_PHASES[phase])}
              </p>
              {[meaning, customer].filter(Boolean).map((text) => (
                <p key={text} className="break-words text-gray-700">
                  {text}
                </p>
              ))}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export default ServicePreview;
