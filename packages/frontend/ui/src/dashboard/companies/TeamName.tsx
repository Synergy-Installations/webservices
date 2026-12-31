import { useCompanyName } from "./useCompanyName";
import { useT } from "../shared/language/useT";

/** For customers: who looks after it. */
export const TeamName = () => {
  const t = useT();
  return <>{t(`Das Team von ${useCompanyName()}`)}</>;
};

export default TeamName;
