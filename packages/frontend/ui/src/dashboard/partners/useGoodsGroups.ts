import { goodsGroups } from "@com.synergy/frontend-backend-dashboard/material/groups";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useT } from "../shared/language/useT";

/**
 * „Warengruppen“ to choose from. Those only other services than Photovoltaik
 * need come with „Leistungen“; `kept`: what is stored already stays.
 */
export const useGoodsGroups = (
  kept: readonly string[] = []
): Record<string, string> => {
  const t = useT();
  const { isOn } = useFeatures();
  return t.all(goodsGroups(isOn("services"), kept));
};
