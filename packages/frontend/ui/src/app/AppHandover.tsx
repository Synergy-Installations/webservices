"use client";

import { SignedIn, SignedOut, SignIn, useClerk, useUser } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useT } from "../dashboard/shared/language/useT";
import { buttonClasses } from "../dashboard/shared/page/classes";

const FAILED = "Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.";

const Frame = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center px-6 py-12 text-center">
    {children}
  </main>
);

const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="text-2xl font-semibold text-gray-900">{children}</h1>
);

const Confirm = ({ challenge, here }: { challenge: string; here: string }) => {
  const t = useT();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [isBusy, setIsBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const goOn = async () => {
    setIsBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/app/login/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const { data } = await response.json();
      const next = `cc.synergie.app://anmeldung?code=${encodeURIComponent(data.code)}`;
      setLink(next);
      location.assign(next);
    } catch {
      setProblem(FAILED);
    } finally {
      setIsBusy(false);
    }
  };

  if (link) {
    return (
      <Frame>
        <Title>{t("Weiter in der App")}</Title>
        <p className="mt-3 text-gray-700">
          {t(
            "Sie können dieses Fenster schließen. Die App hat sich nicht geöffnet?"
          )}
        </p>
        <a href={link} className={buttonClasses("secondary", "mt-6 w-full")}>
          {t("App öffnen")}
        </a>
      </Frame>
    );
  }
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <Frame>
      <Title>{t("In der App anmelden")}</Title>
      <p className="mt-3 text-gray-700">
        {t("Sie melden sich an als")}
        <strong className="block break-words text-gray-900">
          {user?.fullName || email || "…"}
        </strong>
        {user?.fullName && email && (
          <span className="block break-words text-sm">{email}</span>
        )}
      </p>
      <button
        type="button"
        onClick={goOn}
        disabled={isBusy || !user}
        className={buttonClasses("primary", "mt-6 w-full")}
      >
        {isBusy && (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        )}
        {t("In der App weiter")}
      </button>
      <button
        type="button"
        onClick={() => signOut({ redirectUrl: here })}
        disabled={isBusy}
        className={buttonClasses("quiet", "mt-2 w-full")}
      >
        {t("Anderes Konto verwenden")}
      </button>
      {problem && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      <p className="mt-6 text-sm text-gray-600">
        {t(
          "Nur weiter, wenn Sie gerade selbst in der App auf „Im Browser anmelden“ getippt haben."
        )}
      </p>
    </Frame>
  );
};

/**
 * The page the app opens in the browser: sign in, then confirm which account
 * goes on in the app. `challenge` is null if the address is not complete or
 * the app is switched off.
 */
export const AppHandover = ({
  challenge,
  isOn,
}: {
  challenge: string | null;
  isOn: boolean;
}) => {
  const t = useT();
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => setHere(location.pathname + location.search), []);

  if (!isOn || !challenge) {
    return (
      <Frame>
        <Title>
          {t(isOn ? "Bitte in der App beginnen" : "Noch nicht so weit")}
        </Title>
        <p className="mt-3 text-gray-700">
          {t(
            isOn
              ? "Öffnen Sie die App „Synergie“ und tippen Sie dort auf „Im Browser anmelden“."
              : "Die App ist gerade nicht freigeschaltet. Das Dashboard funktioniert wie immer im Browser."
          )}
        </p>
      </Frame>
    );
  }
  if (!here) return null;
  return (
    <>
      <SignedOut>
        <div className="flex justify-center py-12">
          <SignIn
            routing="hash"
            forceRedirectUrl={here}
            signUpForceRedirectUrl={here}
          />
        </div>
      </SignedOut>
      <SignedIn>
        <Confirm challenge={challenge} here={here} />
      </SignedIn>
    </>
  );
};

export default AppHandover;
