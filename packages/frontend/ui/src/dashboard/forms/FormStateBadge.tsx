import {
  FORM_STATES,
  type FormState,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";

const TONES: Record<FormState, StatusTone> = {
  draft: "neutral",
  online: "success",
  changed: "warning",
  retired: "neutral",
};

export const FormStateBadge = ({ state }: { state: FormState }) => (
  <StatusBadge tone={TONES[state]}>{FORM_STATES[state]}</StatusBadge>
);

export default FormStateBadge;
