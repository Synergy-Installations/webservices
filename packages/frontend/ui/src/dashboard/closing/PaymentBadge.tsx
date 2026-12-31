import {
  PAYMENT_STATES,
  type PaymentState,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

const TONES: Record<PaymentState, StatusTone> = {
  overdue: "warning",
  partly: "info",
  open: "neutral",
  credit: "warning",
  paid: "success",
};

export const PaymentBadge = ({ state }: { state: PaymentState }) => {
  const t = useT();
  return (
    <StatusBadge tone={TONES[state]}>{t(PAYMENT_STATES[state])}</StatusBadge>
  );
};

export default PaymentBadge;
