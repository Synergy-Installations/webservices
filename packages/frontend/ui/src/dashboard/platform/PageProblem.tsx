"use client";

import { useEffect } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton } from "../offers/fields";
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { useT } from "../shared/language/useT";

const Home = () => {
  const t = useT();
  return (
    <Link href="/dashboard" className={linkClasses}>
      {t("Zur Startseite")}
    </Link>
  );
};

/** For an address that leads nowhere. */
export const MissingPage = () => {
  const t = useT();
  return (
    <PageShell
      title={t("Diese Seite gibt es nicht")}
      intro={t(
        "Vielleicht ist die Adresse nicht vollständig, oder die Seite ist umgezogen."
      )}
    >
      <Home />
    </PageShell>
  );
};

/** For a page that broke while it was shown. The menu stays. */
export const BrokenPage = ({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) => {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <PageShell
      title={t("Hier ist etwas schiefgegangen")}
      intro={t(
        "Was schon gespeichert war, ist noch da. Hilft ein neuer Versuch nicht, geben Sie uns bitte Bescheid."
      )}
    >
      <div role="alert" className="flex flex-wrap items-center gap-4">
        <ActionButton onClick={reset}>
          {t("Noch einmal versuchen")}
        </ActionButton>
        <Home />
      </div>
      {error.digest && (
        <p className="mt-4 text-sm text-gray-600">
          {t(`Fehlercode: ${error.digest}`)}
        </p>
      )}
    </PageShell>
  );
};
