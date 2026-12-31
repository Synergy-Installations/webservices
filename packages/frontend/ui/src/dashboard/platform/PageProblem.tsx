"use client";

import { useEffect } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton } from "../offers/fields";
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";

const home = (
  <Link href="/dashboard" className={linkClasses}>
    Zur Startseite
  </Link>
);

/** For an address that leads nowhere. */
export const MissingPage = () => (
  <PageShell
    title="Diese Seite gibt es nicht"
    intro="Vielleicht ist die Adresse nicht vollständig, oder die Seite ist umgezogen."
  >
    {home}
  </PageShell>
);

/** For a page that broke while it was shown. The menu stays. */
export const BrokenPage = ({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) => {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <PageShell
      title="Hier ist etwas schiefgegangen"
      intro="Was schon gespeichert war, ist noch da. Hilft ein neuer Versuch nicht, geben Sie uns bitte Bescheid."
    >
      <div role="alert" className="flex flex-wrap items-center gap-4">
        <ActionButton onClick={reset}>Noch einmal versuchen</ActionButton>
        {home}
      </div>
      {error.digest && (
        <p className="mt-4 text-sm text-gray-600">Fehlercode: {error.digest}</p>
      )}
    </PageShell>
  );
};
