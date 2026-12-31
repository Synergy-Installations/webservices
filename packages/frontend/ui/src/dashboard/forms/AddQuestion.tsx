import {
  AlignLeft,
  Calendar,
  CalendarClock,
  CheckSquare,
  Hash,
  Image as Picture,
  Info,
  ListChecks,
  type LucideIcon,
  MapPin,
  Paperclip,
  Plus,
  Sun,
  ThumbsUp,
  ToggleLeft,
  User,
} from "lucide-react";
import { useState } from "react";
import type { QuestionnaireDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { mayAddQuestion } from "@com.synergy/frontend-backend-dashboard/forms/edit";
import {
  KIND_KEYS,
  QUESTION_KINDS,
  type QuestionKind,
} from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import { ActionButton } from "../offers/fields";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

export const KIND_ICONS: Record<QuestionKind, LucideIcon> = {
  choice: ListChecks,
  multiple: CheckSquare,
  cards: Picture,
  yesNo: ToggleLeft,
  text: AlignLeft,
  number: Hash,
  date: Calendar,
  address: MapPin,
  contact: User,
  files: Paperclip,
  note: Info,
  consent: ThumbsUp,
  montage: CalendarClock,
  pv: Sun,
};

/** „Frage hinzufügen“, then what kind. */
export const AddQuestion = ({
  definition,
  hidden,
  onAdd,
}: {
  definition: QuestionnaireDefinition;
  /** Not switched on in this company. */
  hidden: readonly QuestionKind[];
  onAdd: (kind: QuestionKind) => void;
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <ActionButton
        variant="flush"
        icon={Plus}
        disabled={!mayAddQuestion(definition)}
        onClick={() => setIsOpen(true)}
      >
        {t("Frage hinzufügen")}
      </ActionButton>
    );
  }
  const kinds = KIND_KEYS.filter(
    (kind) => !hidden.includes(kind) && mayAddQuestion(definition, kind)
  );
  return (
    <div
      role="group"
      aria-label={t("Was möchten Sie fragen?")}
      onKeyDown={(event) => {
        if (event.key === "Escape") setIsOpen(false);
      }}
      className="rounded-lg border border-cyan-700/40 bg-cyan-50/40 p-3"
    >
      <p className="mb-2 text-sm font-medium text-gray-900">
        {t("Was möchten Sie fragen?")}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {kinds.map((kind, index) => {
          const Icon = KIND_ICONS[kind];
          return (
            <li key={kind}>
              <button
                type="button"
                autoFocus={index === 0}
                onClick={() => {
                  setIsOpen(false);
                  onAdd(kind);
                }}
                className={`flex h-full min-h-[44px] w-full items-start gap-3 rounded-lg border border-gray-300 bg-white p-2.5 text-left text-sm hover:border-cyan-700 ${focusRing}`}
              >
                <Icon
                  className="mt-0.5 h-5 w-5 shrink-0 text-cyan-800"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900">
                    {t(QUESTION_KINDS[kind].label)}
                  </span>
                  <span className="block text-gray-600">
                    {t(QUESTION_KINDS[kind].help)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ActionButton
        variant="quiet"
        className="mt-2"
        onClick={() => setIsOpen(false)}
      >
        {t("Abbrechen")}
      </ActionButton>
    </div>
  );
};

export default AddQuestion;
