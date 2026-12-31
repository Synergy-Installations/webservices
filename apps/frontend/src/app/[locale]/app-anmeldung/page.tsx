import type { Metadata } from "next";
import { isLoginSecret } from "@com.synergy/frontend-backend-dashboard/app/loginCode";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import AppHandover from "@com.synergy/frontend-ui/app/AppHandover";
import { publicPage } from "../../../lib/company";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "In der App anmelden",
  robots: { index: false },
  // The address belongs to one sign-in and is nobody else's business.
  referrer: "no-referrer",
};

/** Opened by the app, see apps/app/src-tauri/src/login.rs. */
export default async function Page({
  searchParams,
}: {
  searchParams: { challenge?: string | string[] };
}) {
  const { challenge } = searchParams;
  return (
    <AppHandover
      challenge={isLoginSecret(challenge) ? challenge : null}
      isOn={await publicPage(() => isFeatureOn("appSignIn"))}
    />
  );
}
