import {
  FORM_STATES,
  type FormState,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

const TONES: Record<FormState, StatusTone> = {
  draft: "neutral",
  online: "success",
  changed: "warning",
  retired: "neutral",
};

export const FormStateBadge = ({ state }: { state: FormState }) => {
  const t = useT();
  return <StatusBadge tone={TONES[state]}>{t(FORM_STATES[state])}</StatusBadge>;
};

export default FormStateBadge;
