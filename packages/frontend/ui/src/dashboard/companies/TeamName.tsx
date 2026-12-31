import { useCompanyName } from "./useCompanyName";

/** For customers: who looks after it. */
export const TeamName = () => <>Das Team von {useCompanyName()}</>;

export default TeamName;
