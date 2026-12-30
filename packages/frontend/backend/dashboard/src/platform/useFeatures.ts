import { useGetMeQuery } from "../store/slices/api/me";
import {
  FeatureConfig,
  FeatureKey,
  KnownFeatures,
  resolveFeatures,
} from "./features";

const STANDARD = resolveFeatures(null);

/**
 * Which functions are switched on, for the dashboard. Holds only what the
 * user may know about; everything else counts as off. Only decides what is
 * shown: the routes check the switch themselves (`requireFeature`).
 */
export function useFeatures() {
  const { data, isLoading } = useGetMeQuery();
  const known: KnownFeatures = data?.data?.features ?? {};
  return {
    /** Nothing counts as on before the answer is there. */
    isLoading,
    isOn: (key: FeatureKey): boolean => !!known[key],
    /** The values of a function; the standard if it is off. */
    configOf: <K extends FeatureKey>(key: K): FeatureConfig<K> =>
      (known[key] ?? STANDARD[key].config) as FeatureConfig<K>,
  };
}
