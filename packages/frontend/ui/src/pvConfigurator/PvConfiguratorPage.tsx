"use client";

import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useLocale, useMessages } from "next-intl";
import { useState } from "react";
import {
  ContactStep,
  EMPTY_CONTACT,
  type ContactFormValue,
} from "./ContactStep";
import { PvConfigurator } from "./PvConfigurator";
import { questionnaireWith } from "./questionnaire";
import { forgetStoredPlan, useStoredPlan } from "./useStoredPlan";

/** The PV-Konfigurator as a page of its own, with the Anfrage at the end. */
export const PvConfiguratorPage = () => {
  const locale = useLocale();
  const messages = useMessages() as Record<string, any>;
  const router = useRouter();
  const [{ plan, step }, change] = useStoredPlan();
  /** Personal data is not stored in the browser. */
  const [contact, setContact] = useState(EMPTY_CONTACT);

  const send = async ({
    consent,
    extraNote,
    ...sender
  }: ContactFormValue): Promise<void> => {
    const response = await fetch("/api/pv-konfigurator/anfrage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plan,
        contact: sender,
        consent,
        extraNote,
        locale,
        data: questionnaireWith(
          messages.LandingPage.ContactUs.Funnel.questions,
          plan,
          sender
        ),
      }),
    });
    if (!response.ok) throw new Error(String(response.status));
    forgetStoredPlan();
    router.push("/danke");
  };

  return (
    <PvConfigurator
      plan={plan}
      onPlan={(next) => change({ plan: next })}
      step={step}
      onStep={(next) => change({ step: next })}
      contact={
        <ContactStep value={contact} onChange={setContact} onSend={send} />
      }
    />
  );
};

export default PvConfiguratorPage;
