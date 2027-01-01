import {
  type PhaseText,
  type Service,
  SERVICE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import { STEP_PHASES } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import { TextArea } from "../orders/Field";
import { useT } from "../shared/language/useT";

/** What customers read in each part of the work. Empty: the general text. */
export const TextsPart = ({
  service,
  onChange,
}: {
  service: Service;
  onChange: (part: Partial<Service>) => void;
}) => {
  const t = useT();
  const { phaseTexts } = service;
  const set = (index: number, part: Partial<PhaseText>) =>
    onChange({
      phaseTexts: phaseTexts.map((text, other) =>
        other === index ? { ...text, ...part } : text
      ),
    });
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-700">
        {t("Was Sie leer lassen, sagt der allgemeine Text des Schritts.")}
      </p>
      {STEP_PHASES.map((phase, index) => (
        <fieldset key={phase} className="space-y-3">
          <legend className="text-sm font-semibold text-gray-900">
            {t(phase)}
          </legend>
          <TextArea
            label={t("Was passiert gerade?")}
            value={phaseTexts[index].meaning}
            rows={2}
            maxLength={SERVICE_LIMITS.long}
            onChange={(meaning) => set(index, { meaning })}
          />
          <TextArea
            label={t("Muss der Kunde etwas tun?")}
            value={phaseTexts[index].customer}
            rows={2}
            maxLength={SERVICE_LIMITS.long}
            onChange={(customer) => set(index, { customer })}
          />
        </fieldset>
      ))}
    </div>
  );
};

export default TextsPart;
