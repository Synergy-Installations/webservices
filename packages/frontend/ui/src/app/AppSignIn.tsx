"use client";

import { useAuth, useSignIn } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import Image from "next/image";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { LOCALES } from "@com.synergy/frontend-backend-dashboard/language/languages";
import { LanguageProvider } from "../dashboard/shared/language/LanguageProvider";
import { useLanguage, useT } from "../dashboard/shared/language/useT";
import { buttonClasses } from "../dashboard/shared/page/classes";
import { ImageLoader } from "../shared/utils/image/ImageLoader";
import { onSignIn, startSignIn, takeSignIn } from "./app";
import { forgetDevice } from "./device";
import { pageAfterSignIn } from "./links";
import { useInApp } from "./useInApp";

const FAILED =
  "Das Anmelden hat nicht geklappt. Bitte versuchen Sie es noch einmal.";
const SWITCHED_OFF =
  "Die App ist gerade nicht freigeschaltet. Bitte melden Sie sich im Büro.";

/** Trades what the browser sent back for a ticket that signs in here. */
async function ticketFor(login: {
  code: string;
  verifier: string;
}): Promise<string> {
  const response = await fetch("/api/app/login/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(login),
  });
  const body = await response.json().catch(() => null);
  if (response.ok) return body.data.ticket;
  throw new Error(
    body?.code === "FEATURE_OFF" ? SWITCHED_OFF : (body?.message ?? FAILED)
  );
}

const InApp = () => {
  const t = useT();
  const locale = LOCALES[useLanguage()];
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, setActive } = useSignIn();
  const [state, setState] = useState<"ready" | "browser" | "working">("ready");
  const [problem, setProblem] = useState<string | null>(null);

  const goOn = useCallback(
    () =>
      location.replace(
        pageAfterSignIn(location.search, location.origin, locale)
      ),
    [locale]
  );
  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) goOn();
    else forgetDevice().catch(() => {});
  }, [goOn, isLoaded, isSignedIn]);

  // Both need Clerk, which may still be loading when the browser is done.
  const clerk = useRef({ signIn, setActive });
  clerk.current = { signIn, setActive };
  const isReady = !!signIn;
  const finish = useCallback(async () => {
    const { signIn, setActive } = clerk.current;
    if (!signIn || !setActive) return;
    try {
      const login = await takeSignIn();
      if (!login) return;
      setState("working");
      setProblem(null);
      const ticket = await ticketFor(login);
      const result = await signIn.create({ strategy: "ticket", ticket });
      if (result.status !== "complete") throw new Error(FAILED);
      await setActive({ session: result.createdSessionId });
      goOn();
    } catch (error) {
      const text = (error as Error)?.message;
      setProblem(text === SWITCHED_OFF ? text : FAILED);
      setState("ready");
    }
  }, [goOn]);
  useEffect(() => {
    if (!isReady) return;
    finish();
    return onSignIn(finish);
  }, [isReady, finish]);

  const start = async () => {
    setProblem(null);
    setState("browser");
    try {
      const browser = await startSignIn();
      // The iPhone's sheet is closed: either signed in or given up.
      if (browser === "closed") {
        setState((now) => (now === "browser" ? "ready" : now));
      }
    } catch {
      setProblem("Der Browser lässt sich nicht öffnen.");
      setState("ready");
    }
  };

  const isWorking = state === "working" || !isLoaded || !!isSignedIn;
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-sm flex-col items-center justify-center px-6 text-center">
      <Image
        loader={ImageLoader}
        src="/frontend/landingPage/icons/Synergie-montagen-icon.svg"
        width={84}
        height={50}
        alt=""
      />
      <h1 className="mt-6 text-2xl font-semibold text-gray-900">Synergie</h1>
      {isWorking ? (
        <p role="status" className="mt-6 flex items-center gap-2 text-gray-700">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          {t("Einen Moment …")}
        </p>
      ) : (
        <>
          <p className="mt-3 text-gray-700">
            {t(
              state === "browser"
                ? "Melden Sie sich im Browser an. Danach geht es hier von selbst weiter."
                : "Ihre Projekte, Nachrichten und Termine."
            )}
          </p>
          {state === "ready" && (
            <p className="mt-2 text-sm text-gray-600">
              {t(
                "Im Browser melden Sie sich an wie immer, auch mit einem anderen Konto oder dem Ihrer Firma."
              )}
            </p>
          )}
          <button
            type="button"
            onClick={start}
            className={buttonClasses(
              state === "browser" ? "secondary" : "primary",
              "mt-6 w-full"
            )}
          >
            {t(
              state === "browser"
                ? "Browser noch einmal öffnen"
                : "Im Browser anmelden"
            )}
          </button>
        </>
      )}
      {problem && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </main>
  );
};

/** On the page for signing in: the app has its own way, `children` is the form. */
export const AppSignIn = ({
  locale,
  children,
}: {
  locale: string;
  children: ReactNode;
}) =>
  useInApp() ? (
    <LanguageProvider locale={locale}>
      <InApp />
    </LanguageProvider>
  ) : (
    <>{children}</>
  );

export default AppSignIn;
