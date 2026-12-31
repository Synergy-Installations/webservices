import type { Metadata } from "next";
import { isLoginSecret } from "@com.synergy/frontend-backend-dashboard/app/loginCode";
import { languageOfLocale } from "@com.synergy/frontend-backend-dashboard/language/languages";
import { wordsIn } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import AppHandover from "@com.synergy/frontend-ui/app/AppHandover";
import { LanguageProvider } from "@com.synergy/frontend-ui/language/LanguageProvider";
import { publicPage } from "../../../lib/company";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ params }: PageProps): Metadata => ({
  title: wordsIn(languageOfLocale(params.locale))("In der App anmelden"),
  robots: { index: false },
  // The address belongs to one sign-in and is nobody else's business.
  referrer: "no-referrer",
});

interface PageProps {
  params: { locale: string };
  searchParams: { challenge?: string | string[] };
}

/** Opened by the app, see apps/app/src-tauri/src/login.rs. */
export default async function Page({ params, searchParams }: PageProps) {
  const { challenge } = searchParams;
  return (
    <LanguageProvider locale={params.locale}>
      <AppHandover
        challenge={isLoginSecret(challenge) ? challenge : null}
        isOn={await publicPage(() => isFeatureOn("appSignIn"))}
      />
    </LanguageProvider>
  );
}
