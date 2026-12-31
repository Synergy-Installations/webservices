import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useViewer } from "../../shared/viewer";

/**
 * What „Hilfe“ has for this person. Questions to SYNERGIE are for the people
 * of other companies; news are for everybody but customers.
 */
export function useHelp(): {
  hasTopics: boolean;
  canAsk: boolean;
  hasNews: boolean;
  isLoading: boolean;
} {
  const { viewer, isLoading } = useViewer();
  const { isOn, isLoading: isLoadingFeatures } = useFeatures();
  const works = !viewer.canSignUpTeam && !isLoading;
  return {
    hasTopics: isOn("helpPages"),
    canAsk: isOn("helpRequests") && works && !viewer.isOperator,
    hasNews: isOn("news") && works,
    isLoading: isLoading || isLoadingFeatures,
  };
}
