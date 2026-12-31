import { Suspense } from "react";
import { SignUpPage } from "@com.synergy/frontend-ui/portal/SignUpPage";

export default function Page(): JSX.Element {
  return (
    <Suspense>
      <SignUpPage />
    </Suspense>
  );
}
