import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";

/** Does the customer sign a Zusatzleistung, or is a click enough? */
export function useSignsExtraServices(): boolean {
  const { isOn, configOf } = useFeatures();
  return isOn("signatures") && configOf("signatures").extraServices;
}
