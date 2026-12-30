import { StepSubmit } from "@com.synergy/frontend-ui/StepSubmit";

export default function Page({
  params,
}: {
  params: { id: string; stepId: string };
}): JSX.Element {
  return (
    <StepSubmit
      params={params}
      STORAGE_ZONE_NAME={process.env.STORAGE_ZONE_NAME}
    />
  );
}
