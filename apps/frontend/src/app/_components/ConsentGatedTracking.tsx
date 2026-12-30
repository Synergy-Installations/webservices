"use client";

import { useEffect, useState } from "react";
import GoogleTag from "@com.synergy/frontend-ui/GoogleTag";
// @ts-ignore
import { useConsentManager } from "@c15t/react";

/**
 * Google Tag Manager and Google Analytics are analytics ("measurement")
 * trackers. They must only load once the visitor has granted consent for that
 * category in the cookie banner / privacy dialog. (Yandex Metrica was removed
 * on 08.12.2026: data transfer to Russia without a legal basis.)
 */

/**
 * Consent is only known in the browser. Rendering a tracker before the first
 * client effect would make the client tree differ from the server HTML
 * (React hydration error #418), so trackers render only after mount.
 */
function useHasMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

export function GatedGoogleTag() {
  const { hasConsentFor } = useConsentManager();
  const mounted = useHasMounted();

  if (!mounted || !hasConsentFor("measurement")) {
    return null;
  }

  return <GoogleTag />;
}
