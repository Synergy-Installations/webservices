"use client";

import { useLocale, useMessages, useTranslations } from "next-intl";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  Dispatch,
  SetStateAction,
} from "react";
import { RichText } from "@com.synergy/frontend-ui/RichText";
import Link from "next/link";
import { aside, label, p, q } from "framer-motion/client";
import { useRouter } from "next/navigation";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import { useDropzone } from "react-dropzone";
import {
  VisitorError,
  serverMessage,
} from "../../../shared/utils/serverMessage";
import FileUpload from "./upload/FileUpload";
import Confetti from "react-dom-confetti";
import Range from "./range/Range";
import { formatLocaleNumberToUniNumber } from "../../../shared/utils/numbers/LocaleNumber";
import { usePlanText } from "../../../pvConfigurator/usePlanText";
import {
  Description,
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
} from "@headlessui/react";
import { useSignUp, useUser, useSignIn, useClerk } from "@clerk/nextjs";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import {
  PhoneCodeFactor,
  EmailCodeFactor,
  SignInFirstFactor,
  SignInResource,
  SignUpResource,
} from "@clerk/types";
import {
  DefaultFunnel,
  VerificationError,
} from "@com.synergy/frontend-ui/DefaultFunnel";
import {
  createQuestionElement,
  createFormElement,
} from "@com.synergy/frontend-ui/CreateElements";
import { isEmailTakenError, signUpOrSignIn } from "./signUpOrSignIn";
import { settleWithin } from "./settleWithin";

/* eslint-disable-next-line */
export interface FunnelProps {}

type SubmitProgressStage =
  | "idle"
  | "saving"
  | "sendingEmail"
  | "preparingAccess"
  | "redirecting"
  | "success"
  | "error";

type SubmitProgressStep = Exclude<
  SubmitProgressStage,
  "idle" | "success" | "error"
>;

type AuthFlowResult = "redirecting" | "verifying";

/**
 * The exact Clerk attempt the email code was sent for. Verifying against this
 * resource (instead of whatever `client.signUp`/`client.signIn` currently is)
 * guarantees the code is checked against the attempt that issued it.
 */
type PendingVerification =
  | { type: "signUp"; resource: SignUpResource }
  | { type: "signIn"; resource: SignInResource; emailAddressId: string };

/** Maps Clerk's verification errors to the messages shown in the code dialog. */
function getVerificationError(err: unknown): VerificationError {
  if (isClerkAPIResponseError(err)) {
    const code = err.errors[0]?.code;
    if (code === "form_code_incorrect") return "incorrectCode";
    if (code === "verification_expired" || code === "verification_failed") {
      return "expiredCode";
    }
  }
  return "generic";
}

/** How long the login after sending may take before the visitor goes on. */
const ACCESS_TIMEOUT_MS = 45_000;

const submitProgressSteps: SubmitProgressStep[] = [
  "saving",
  "sendingEmail",
  "preparingAccess",
  "redirecting",
];

/**
 * The Montagekalender-picker choice, if any: start day and the optionally
 * preferred Montageteam.
 */
function getMontageChoice(
  questionElements: any
): { startDate: string; teamId: string | null } | null {
  for (const question of Object.values(questionElements ?? {}) as any[]) {
    for (const form of Object.values(question?.form ?? {}) as any[]) {
      if (
        form?.type === "montage-datepicker" &&
        form?.selected?.montageStartDate
      ) {
        return {
          startDate: form.selected.montageStartDate as string,
          teamId: (form.selected.montageTeamId as string | null) ?? null,
        };
      }
    }
  }
  return null;
}

/** "Team A: Paneele, Speicher; Team B: Wallbox" for the confirmation e-mail. */
function describeMontageAssignments(selected: any): string {
  const list: { team: string; components: string[] }[] =
    selected?.montageAssignments ?? [];
  return list
    .filter((a) => a.team)
    .map((a) =>
      a.components.length ? `${a.team}: ${a.components.join(", ")}` : a.team
    )
    .join("; ");
}

export const Funnel = (props: FunnelProps) => {
  const messages: any = useMessages();
  const planText = usePlanText();
  const submitProgressT = useTranslations(
    "LandingPage.ContactUs.Funnel.ui.submitProgress"
  );
  const {
    isLoaded: isSignUpLoaded,
    signUp,
    setActive: setActiveSignUp,
  } = useSignUp();
  const { session } = useClerk();
  const { isSignedIn, user, isLoaded: isUserLoaded } = useUser();
  const [verifying, setVerifying] = useState(false);
  const {
    isLoaded: isSignInLoaded,
    signIn,
    setActive: setActiveSignIn,
  } = useSignIn();
  const router = useRouter();
  const locale = useLocale();
  const pendingVerificationRef = useRef<PendingVerification | null>(null);
  const [submitProgressStage, setSubmitProgressStage] =
    useState<SubmitProgressStage>("idle");
  /** Replaces the general error text if the server names the reason. */
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  /**
   * The async auth handlers below can run from closures created on an earlier
   * render (e.g. when Clerk had not finished loading yet) and Clerk's
   * `isLoaded` flags can flip to `false` while it (re)initialises. Mirroring the
   * latest Clerk values in a ref guarantees the handlers always read live
   * values instead of a stale snapshot.
   */
  const clerkRef = useRef({
    isSignUpLoaded,
    signUp,
    setActiveSignUp,
    isSignInLoaded,
    signIn,
    setActiveSignIn,
    isSignedIn,
    user,
    session,
  });
  clerkRef.current = {
    isSignUpLoaded,
    signUp,
    setActiveSignUp,
    isSignInLoaded,
    signIn,
    setActiveSignIn,
    isSignedIn,
    user,
    session,
  };

  /**
   * Waits until `selector` returns true (i.e. the relevant Clerk instance has
   * finished loading) or the timeout elapses. Returns whether it became ready.
   */
  const waitForClerkReady = async (
    selector: () => boolean,
    {
      timeoutMs = 10000,
      intervalMs = 100,
    }: { timeoutMs?: number; intervalMs?: number } = {}
  ): Promise<boolean> => {
    const start = Date.now();
    while (!selector()) {
      if (Date.now() - start > timeoutMs) return false;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    return true;
  };

  useEffect(() => {
    if (verifying) setSubmitProgressStage("idle");
  }, [verifying]);

  async function userAuthHandler(
    emailAddress: string,
    firstName: string,
    phoneNumber: string
  ): Promise<AuthFlowResult> {
    const { isSignedIn, user, session } = clerkRef.current;

    console.log(
      "checkparameters",
      isSignedIn,
      user,
      user?.emailAddresses?.some((email) => email.emailAddress === emailAddress)
    );
    /* User is signed-in and the email address matches the entered one, no need to sign in or up again
     * and redirect to dashboard, if the email address does not match, sign out the user out
     * because multiple sessions is not enabled.
     */
    if (isSignedIn) {
      // E-Mail address matches with the current session
      if (
        user?.emailAddresses?.some(
          (email) => email.emailAddress === emailAddress
        )
      ) {
        setSubmitProgressStage("redirecting");
        router.push("/dashboard");
        return "redirecting";
      }
      // E-Mail address does not match with the current session
      else {
        await session?.end();
      }
    }

    // Clerk decides whether the address already has an account (sign-up
    // refused → sign in). Our own API never answers that question.
    return signUpOrSignIn(
      () => signUserUp(emailAddress, firstName, phoneNumber),
      () => signUserIn(emailAddress, firstName, phoneNumber)
    );
  }

  async function signUserUp(
    emailAddress: string,
    firstName: string,
    phoneNumber: string
  ): Promise<AuthFlowResult> {
    const ready = await waitForClerkReady(
      () => clerkRef.current.isSignUpLoaded && !!clerkRef.current.signUp
    );
    const { signUp } = clerkRef.current;
    if (!ready || !signUp) {
      throw new Error("Sign up is not ready yet");
    }

    console.log("signUserUp", emailAddress);

    try {
      // Start the sign-up process using the phone number method
      const signedUpUser = await signUp.create({
        emailAddress: emailAddress,
      });
      console.log("signedUpUser", signedUpUser);

      // Start the verification - an email with a one-time code will be sent
      // for exactly this sign-up attempt
      await signedUpUser.prepareEmailAddressVerification({
        strategy: "email_code",
      });
      pendingVerificationRef.current = {
        type: "signUp",
        resource: signedUpUser,
      };

      // Keep name and phone number for the account. The server creates the
      // user only if the address has none yet, links it after the e-mail
      // code and never answers with an id.
      await fetch("/api/dashboard/users", {
        method: "POST",
        body: JSON.stringify({
          emailAddress: emailAddress,
          firstName: firstName,
          phoneNumber: phoneNumber,
        }),
      }).then((res) => {
        console.log("Successfully sent user to db", res);
      });

      // Set verifying to true to display second form and capture the OTP code
      setVerifying(true);

      return "verifying";
    } catch (err) {
      // An address with an account is expected here: the caller signs in
      // instead. See https://clerk.com/docs/custom-flows/error-handling
      // for more info on error handling
      if (!isEmailTakenError(err)) {
        console.error("Error:", JSON.stringify(err, null, 2));
      }
      throw err;
    }
  }

  async function signUserIn(
    emailAddress: string,
    firstName: string,
    phoneNumber: string
  ): Promise<AuthFlowResult> {
    const ready = await waitForClerkReady(
      () => clerkRef.current.isSignInLoaded && !!clerkRef.current.signIn
    );
    const { signIn } = clerkRef.current;
    if (!ready || !signIn) {
      throw new Error("Sign in is not ready yet");
    }

    try {
      // Start the sign-in process using the email address method
      const createdSignIn = await signIn.create({
        identifier: emailAddress,
      });
      const { supportedFirstFactors } = createdSignIn;

      // Filter the returned array to find the 'email_code' entry
      const isEmailCodeFactor = (
        factor: SignInFirstFactor
      ): factor is EmailCodeFactor => {
        return factor.strategy === "email_code";
      };
      const emailCodeFactor = supportedFirstFactors?.find(isEmailCodeFactor);

      if (emailCodeFactor) {
        // Grab the emailAddressId
        const { emailAddressId } = emailCodeFactor;

        // Send the OTP code to the user
        await createdSignIn.prepareFirstFactor({
          strategy: "email_code",
          emailAddressId,
        });
        pendingVerificationRef.current = {
          type: "signIn",
          resource: createdSignIn,
          emailAddressId,
        };

        // Set verifying to true to display second form
        // and capture the OTP code
        setVerifying(true);
        return "verifying";
      }

      throw new Error("Email verification is not available");
    } catch (err) {
      // See https://clerk.com/docs/custom-flows/error-handling
      // for more info on error handling
      console.error("Error:", JSON.stringify(err, null, 2));
      throw err;
    }
  }

  /** Returns the error to show in the code dialog, or null on success. */
  async function handleVerification(
    code: string
  ): Promise<VerificationError | null> {
    const pendingVerification = pendingVerificationRef.current;
    if (!pendingVerification) return "generic";

    const normalizedCode = code.replace(/\D/g, "");
    if (normalizedCode.length !== 6) return "incorrectCode";

    if (pendingVerification.type === "signIn") {
      return handleSignInVerification(
        pendingVerification.resource,
        normalizedCode
      );
    }
    return handleSignUpVerification(
      pendingVerification.resource,
      normalizedCode
    );
  }

  /** Sends a new code for the pending sign-up/sign-in attempt. */
  async function handleResendCode(): Promise<boolean> {
    const pendingVerification = pendingVerificationRef.current;
    if (!pendingVerification) return false;

    try {
      if (pendingVerification.type === "signIn") {
        await pendingVerification.resource.prepareFirstFactor({
          strategy: "email_code",
          emailAddressId: pendingVerification.emailAddressId,
        });
      } else {
        await pendingVerification.resource.prepareEmailAddressVerification({
          strategy: "email_code",
        });
      }
      return true;
    } catch (err) {
      console.error("Error:", JSON.stringify(err, null, 2));
      return false;
    }
  }

  async function handleSignUpVerification(
    pendingSignUp: SignUpResource,
    code: string
  ): Promise<VerificationError | null> {
    const { setActiveSignUp } = clerkRef.current;

    try {
      // Use the code provided by the user and attempt verification
      const signUpAttempt = await pendingSignUp.attemptEmailAddressVerification(
        {
          code,
        }
      );

      console.log("signUpAttempt", signUpAttempt);

      // If verification was completed, set the session to active
      // and redirect the user
      if (signUpAttempt.status === "complete") {
        await setActiveSignUp?.({ session: signUpAttempt.createdSessionId });

        // Nothing to send: the server links the user it created for this
        // (now verified) address on the first dashboard request.
        pendingVerificationRef.current = null;
        router.push("/dashboard");
        return null;
      }

      // If the status is not complete, check why. User may need to
      // complete further steps.
      console.error(signUpAttempt);
      return "generic";
    } catch (err) {
      // See https://clerk.com/docs/custom-flows/error-handling
      // for more info on error handling
      console.error("Error:", JSON.stringify(err, null, 2));
      return getVerificationError(err);
    }
  }

  async function handleSignInVerification(
    pendingSignIn: SignInResource,
    code: string
  ): Promise<VerificationError | null> {
    const { setActiveSignIn } = clerkRef.current;

    try {
      // Use the code provided by the user and attempt verification
      const signInAttempt = await pendingSignIn.attemptFirstFactor({
        strategy: "email_code",
        code,
      });

      // If verification was completed, set the session to active
      // and redirect the user
      if (signInAttempt.status === "complete") {
        await setActiveSignIn?.({ session: signInAttempt.createdSessionId });

        pendingVerificationRef.current = null;
        router.push("/dashboard");
        return null;
      }

      // If the status is not complete, check why. User may need to
      // complete further steps.
      console.error(signInAttempt);
      return "generic";
    } catch (err) {
      // See https://clerk.com/docs/custom-flows/error-handling
      // for more info on error handling
      console.error("Error:", JSON.stringify(err, null, 2));
      return getVerificationError(err);
    }
  }

  const submitFunnel = async (
    questionKey: string,
    formKey: string,
    questionElements: any,
    setQuestionElements: Dispatch<SetStateAction<Record<string, any>>>,
    getNextQuestionKey: (
      questionKey: string,
      formKey: string
    ) => { status: string }
  ) => {
    console.log("submitFunnel", questionKey, questionElements);

    const { status: formStatus } = getNextQuestionKey(questionKey, formKey);

    if (formStatus === "success") {
      const updateSubmitButtonMessage = (
        text: string,
        type: "loading" | "success" | "error"
      ) => {
        setQuestionElements((prev) => {
          const updatedElements = { ...prev };
          updatedElements[questionKey].form[formKey].message.text = text;
          updatedElements[questionKey].form[formKey].message.type = type;
          return updatedElements;
        });
      };

      const getFormByUid = (uid: string) =>
        Object.values(questionElements[questionKey].form).find(
          (form: any) => form.uid === uid
        ) as any;

      /** Sets button to loading */
      updateSubmitButtonMessage(
        questionElements[questionKey].form[formKey].message.loadingMessage,
        "loading"
      );
      setSubmitNotice(null);
      setSubmitProgressStage("saving");

      const body = {
        to: getFormByUid("submit-form-email").selected.inputValue,
        message:
          getFormByUid("submit-form-textarea")?.selected.inputValue || "",
        formData: Object.keys(questionElements)
          .filter((key) => questionElements[key].defaultVisible == true)
          .map((questionKey) => {
            const question = questionElements[questionKey];
            return {
              questionTitle: question.title,
              forms: Object.keys(question.form)
                .filter(
                  (key) =>
                    questionElements[questionKey].form[key].defaultVisible ==
                    true
                )
                .map((formKey) => {
                  const form = question.form[formKey];
                  return {
                    formTitle:
                      form.selected?.questionTitle ||
                      form.title ||
                      question.title,
                    formType: form.type,
                    selected:
                      form.type === "checkbox" ||
                      form.type === "radio" ||
                      form.type === "select"
                        ? form.selected.selectedOptions
                        : form.type === "card-popup"
                          ? form.selected.selectedOptionsUid.map(
                              (optionKey: string) => {
                                const option = form.options[optionKey];
                                const values =
                                  form.selected.fields[optionKey] ?? {};
                                const details = Object.keys(option.fields ?? {})
                                  .map((fieldKey: string) => {
                                    const field = option.fields[fieldKey];
                                    const raw = values[fieldKey];
                                    if (!raw) return null;
                                    let value: string;
                                    if (field.type === "choice") {
                                      value =
                                        field.options?.[raw]?.title ?? raw;
                                    } else if (field.type === "split-range") {
                                      const end = Number(raw);
                                      value = `${field.endLabel} ${end}% / ${field.startLabel} ${100 - end}%`;
                                    } else if (field.type === "range") {
                                      value = `${raw}${field.unit ?? ""}`;
                                    } else if (field.type === "number") {
                                      value = field.unit
                                        ? `${raw} ${field.unit}`
                                        : raw;
                                    } else {
                                      value = raw;
                                    }
                                    return `${field.label}: ${value}`;
                                  })
                                  .filter(Boolean);
                                return details.length > 0
                                  ? `${option.title} (${details.join(", ")})`
                                  : option.title;
                              }
                            )
                          : form.type === "range"
                            ? `${form.selected.selectedValue} ${form.options.unit.value}`
                            : form.type === "text" ||
                                form.type === "number" ||
                                form.type === "email" ||
                                form.type === "tel" ||
                                form.type === "textarea"
                              ? form.selected.inputValue
                              : form.type === "file-upload" ||
                                  form.type === "llm-file-extraction"
                                ? form.selected.selectedFiles.map(
                                    (file: { downloadUrl: string }) =>
                                      file.downloadUrl
                                  )
                                : form.type === "calendly"
                                  ? `event: ${form.selected.scheduledEvent.event.uri}, invitee: ${form.selected.scheduledEvent.invitee.uri}`
                                  : form.type === "montage-datepicker"
                                    ? form.selected?.montageStartDate
                                      ? `Wunschtermin: ${form.selected.montageStartDate} (voraussichtlich ${form.selected.montageWorkingDays ?? "?"} Arbeitstage, bis ${form.selected.montageEndDate ?? "?"})${
                                          describeMontageAssignments(
                                            form.selected
                                          )
                                            ? ` – Montageteams: ${describeMontageAssignments(form.selected)}`
                                            : ""
                                        }`
                                      : "Kein Wunschtermin gewählt"
                                    : form.type === "pv-configurator"
                                      ? planText(form.selected?.pvPlan)
                                      : "N/A",
                  };
                }),
            };
          }),
      };
      console.log(body);

      // const updatedQuestionElements = Object.keys(questionElements).reduce(
      //   (acc, questionKey) => {
      //     const question = questionElements[questionKey];

      //     const updatedForms = Object.keys(question.form).reduce(
      //       (formAcc, formKey) => {
      //         const form = question.form[formKey];

      //         // Handle swapping keys and uids for specific types
      //         if (form.type === "checkbox" || form.type === "radio") {
      //           const updatedOptions = Object.keys(form.options).reduce(
      //             (optionsAcc: Record<string, any>, optionKey) => {
      //               const option = form.options[optionKey];
      //               optionsAcc[option.uid] = { ...option, uid: optionKey };
      //               return optionsAcc;
      //             },
      //             {} as Record<string, any>
      //           );
      //           (formAcc as Record<string, any>)[form.uid] = {
      //             ...form,
      //             uid: formKey,
      //             options: updatedOptions,
      //           };
      //         } else if (form.type === "select") {
      //           const updatedOptions = Object.keys(form.options).reduce(
      //             (optionsAcc, optionKey) => {
      //               const option = form.options[optionKey];
      //               optionsAcc[option.uid] = { ...option, uid: optionKey };
      //               return optionsAcc;
      //             },
      //             {} as Record<string, any>
      //           );
      //           (formAcc as Record<string, any>)[form.uid] = {
      //             ...form,
      //             uid: formKey,
      //             options: updatedOptions,
      //           };
      //         } else if (form.type === "range") {
      //           const updatedLabels = Object.keys(form.options.labels).reduce(
      //             (labelsAcc, labelKey) => {
      //               const label = form.options.labels[labelKey];
      //               labelsAcc[label.uid] = { ...label, uid: labelKey };
      //               return labelsAcc;
      //             },
      //             {} as Record<string, any>
      //           );
      //           (formAcc as Record<string, any>)[form.uid] = {
      //             ...form,
      //             uid: formKey,
      //             options: { ...form.options, labels: updatedLabels },
      //           };
      //         } else {
      //           (formAcc as Record<string, any>)[form.uid] = {
      //             ...form,
      //             uid: formKey,
      //           };
      //         }

      //         return formAcc;
      //       },
      //       {}
      //     );

      //     (acc as Record<string, any>)[question.uid] = {
      //       ...question,
      //       uid: questionKey,
      //       form: updatedForms,
      //     };
      //     return acc;
      //   },
      //   {}
      // );

      // console.log("Updated Question Elements:", updatedQuestionElements);

      try {
        const res = await fetch("/api/dashboard/submits", {
          method: "POST",
          body: JSON.stringify({
            data: questionElements,
            emailAddress: body.to,
          }),
        });

        if (!res.ok) {
          const reason = await serverMessage(res);
          if (reason) throw new VisitorError(reason);
          throw new Error(`Submit could not be saved (${res.status})`);
        }

        const responseBody = await res.json();
        const submitId = responseBody?.data?._id;

        if (!submitId) {
          throw new Error("Submit response did not include an id");
        }

        console.log("Successfully sent submit to db", res);

        // Confirm-on-submit for the Montagekalender picker: if the customer chose
        // a Wunschtermin, book it now that the Submit (inquiry) exists. Best-effort
        // — a conflict/failure never blocks the funnel submission.
        const montageChoice = getMontageChoice(questionElements);
        if (montageChoice) {
          try {
            const bookRes = await fetch("/api/funnel/montage/book", {
              method: "POST",
              body: JSON.stringify({
                submitId,
                startDate: montageChoice.startDate,
                teamId: montageChoice.teamId,
              }),
            });
            if (!bookRes.ok) {
              console.warn(
                "Montage booking could not be confirmed",
                bookRes.status
              );
            }
          } catch (bookErr) {
            console.warn("Montage booking request failed", bookErr);
          }
        }

        setSubmitProgressStage("sendingEmail");

        const sendConfirmationEmail = async () => {
          const emailResponse = await fetch("/api/contact/submitFunnel", {
            method: "POST",
            body: JSON.stringify({ ...body, submitId }),
          });

          console.log("Successfully sent EMail", emailResponse);

          if (!emailResponse.ok) {
            const reason = await serverMessage(emailResponse);
            if (reason) throw new VisitorError(reason);
            throw new Error(
              `Confirmation email could not be sent (${emailResponse.status})`
            );
          }
        };

        const firstName =
          getFormByUid("submit-form-name")?.selected.inputValue || "";
        const phoneNumber =
          getFormByUid("submit-form-telephone")?.selected.inputValue || "";

        const emailPromise = sendConfirmationEmail()
          .then(() => {
            updateSubmitButtonMessage(
              questionElements[questionKey].form[formKey].message
                .successMessage,
              "success"
            );
          })
          .catch((error) => {
            console.error("Error sending the E-Mail", error);
            const reason = error instanceof VisitorError ? error.message : null;
            setSubmitNotice(reason);
            updateSubmitButtonMessage(
              reason ??
                questionElements[questionKey].form[formKey].message
                  .errorMessage,
              "error"
            );
            throw error;
          })
          .finally(() => {
            setSubmitProgressStage((currentStage) =>
              currentStage === "sendingEmail" ? "preparingAccess" : currentStage
            );
          });

        const authPromise = settleWithin(
          userAuthHandler(body.to, firstName, phoneNumber),
          ACCESS_TIMEOUT_MS,
          () =>
            (document.getElementById("clerk-captcha")?.offsetHeight ?? 0) > 0
        );
        const [emailResult, authResult] = await Promise.allSettled([
          emailPromise,
          authPromise,
        ]);

        // The Anfrage is stored. If only the login did not work, the visitor
        // must not read that sending failed, or they send it twice; they can
        // log in later from the confirmation mail.
        const access =
          authResult.status === "fulfilled" ? authResult.value : null;
        if (authResult.status === "rejected") {
          console.error("Dashboard access", authResult.reason);
        }

        if (access === "redirecting") {
          setSubmitProgressStage("redirecting");
          return;
        }

        if (access === "verifying") {
          setSubmitProgressStage("idle");
          return;
        }

        if (emailResult.status === "rejected") {
          setSubmitNotice((notice) => notice ?? submitProgressT("savedOnly"));
          setSubmitProgressStage("error");
          return;
        }

        setSubmitProgressStage("success");
        // Weiter zur Bestätigungsseite „Ja, hat geklappt!“
        window.setTimeout(() => router.push(`/${locale}/danke`), 1500);
      } catch (error) {
        console.error("Error submitting funnel", error);
        const reason = error instanceof VisitorError ? error.message : null;
        setSubmitNotice(reason);
        updateSubmitButtonMessage(
          reason ??
            questionElements[questionKey].form[formKey].message.errorMessage,
          "error"
        );
        setSubmitProgressStage("error");
      }
    }
  };

  return (
    <>
      <DefaultFunnel
        questionElementsRaw={messages.LandingPage.ContactUs.Funnel.questions}
        config={{
          submitFunnel: submitFunnel,
          auth: {
            verifying: verifying,
            setVerifying: setVerifying,
            handleVerification: handleVerification,
            handleResendCode: handleResendCode,
          },
          format: {
            useKey: false,
            useStrings: true,
            useSelected: false,
            useUidAsKey: false,
          },
        }}
        ui={{
          progressContainerClassNames:
            "sticky bg-slate-50 pt-[100px] top-0 z-4q0",
          sectionContainerClassNames: "mt-10",
        }}
      />
      <SubmitProgressOverlay
        stage={submitProgressStage}
        notice={submitNotice}
        t={submitProgressT}
        onClose={() => setSubmitProgressStage("idle")}
      />
    </>
  );
};

function SubmitProgressOverlay({
  stage,
  notice,
  t,
  onClose,
}: {
  stage: SubmitProgressStage;
  notice: string | null;
  t: any;
  onClose: () => void;
}) {
  const open = stage !== "idle";
  if (!open) return null;

  const activeStepIndex =
    stage === "success" || stage === "error"
      ? submitProgressSteps.length - 1
      : Math.max(0, submitProgressSteps.indexOf(stage as SubmitProgressStep));
  const progress =
    stage === "error"
      ? 100
      : stage === "success"
        ? 100
        : ((activeStepIndex + 1) / submitProgressSteps.length) * 100;
  const ringOffset = 283 - (283 * progress) / 100;
  const isError = stage === "error";

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (isError) onClose();
      }}
      className="relative z-[60]"
    >
      <DialogBackdrop className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" />
      <div className="fixed inset-0 flex min-h-screen w-screen items-center justify-center p-4">
        <DialogPanel className="relative w-full max-w-xl overflow-hidden rounded-[2rem] border border-white/30 bg-white p-6 shadow-2xl sm:p-8">
          <div className="absolute -right-20 -top-24 h-52 w-52 animate-pulse rounded-full bg-synergy-light-blue/30 blur-3xl" />
          <div className="absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-synergy-light-blue/20 blur-3xl" />

          <div className="relative">
            <div className="mb-6 flex items-center gap-5">
              <div className="relative grid h-24 w-24 shrink-0 place-items-center">
                <div className="absolute inset-0 rounded-full bg-synergy-light-blue/10" />
                <div className="absolute inset-3 animate-ping rounded-full bg-synergy-light-blue/20" />
                <svg
                  className="relative h-24 w-24 -rotate-90"
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="45"
                    stroke="currentColor"
                    strokeWidth="8"
                    className="text-slate-200"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="45"
                    stroke="currentColor"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray="283"
                    strokeDashoffset={ringOffset}
                    className={
                      isError ? "text-red-500" : "text-synergy-light-blue"
                    }
                    fill="none"
                  />
                </svg>
                <span className="absolute text-sm font-bold text-slate-900">
                  {Math.round(progress)}%
                </span>
              </div>

              <div aria-live="polite" role="status">
                <DialogTitle className="text-2xl font-semibold text-slate-950">
                  {t("title")}
                </DialogTitle>
                <Description className="mt-2 text-sm text-slate-600">
                  {t("description")}
                </Description>
              </div>
            </div>

            {/* Clerk renders its bot-protection (Smart CAPTCHA) challenge here
             * during signUp.create(). It has to live inside this modal, since
             * the dialog makes everything behind it inert while auth runs. */}
            <div id="clerk-captcha" className="mb-4 empty:hidden" />

            <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4">
              <p
                className={`text-sm font-semibold ${
                  isError ? "text-red-700" : "text-slate-950"
                }`}
              >
                {isError && notice ? notice : t(`${stage}.label`)}
              </p>
              {!(isError && notice) && (
                <p className="mt-1 text-sm text-slate-600">
                  {t(`${stage}.description`)}
                </p>
              )}
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-4">
              {submitProgressSteps.map((step, index) => {
                const isComplete =
                  stage === "success" ||
                  (!isError && activeStepIndex > index) ||
                  (isError && activeStepIndex > index);
                const isActive =
                  !isError && stage !== "success" && activeStepIndex === index;

                return (
                  <div
                    key={step}
                    className={`rounded-2xl border p-3 transition-all ${
                      isActive
                        ? "border-synergy-light-blue bg-white shadow-lg shadow-synergy-light-blue/10"
                        : isComplete
                          ? "border-synergy-light-blue/40 bg-synergy-light-blue/10"
                          : "border-slate-200 bg-white/70"
                    }`}
                  >
                    <div
                      className={`mb-2 grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${
                        isActive
                          ? "bg-synergy-light-blue text-white"
                          : isComplete
                            ? "bg-synergy-light-blue text-white"
                            : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {isComplete ? "OK" : index + 1}
                    </div>
                    <p className="text-xs font-medium text-slate-700">
                      {t(`steps.${step}`)}
                    </p>
                  </div>
                );
              })}
            </div>

            {isError && (
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-950 focus:ring-offset-2"
                >
                  {t("closeButton")}
                </button>
              </div>
            )}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}

export default Funnel;
