"use client";

import { DefaultHeader } from "@com.synergy/frontend-ui/DefaultHeader";
import { Nunito_Sans } from "next/font/google";
import { useEffect } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import DefaultFooter from "@com.synergy/frontend-ui/DefaultFooter";
import { useMessages, useTranslations } from "next-intl";
import AssistantLauncher from "../../../websiteAssistant/AssistantLauncher";
import SunConfigurator from "./SunConfigurator";
import Head from "next/head";

// Ersatz für die Markenschrift Avenir (Avenir selbst ist lizenzpflichtig)
const brandFont = Nunito_Sans({
  subsets: ["latin"],
  variable: "--font-brand",
  display: "swap",
});

/* eslint-disable-next-line */
export interface DefaultLayoutProps {
  children: React.ReactNode;
}

export const DefaultLayout = (props: DefaultLayoutProps) => {
  // Einblend-Effekte nur EINMAL starten (vorher bei jedem Neuzeichnen) und
  // kürzer, damit Inhalte schneller sichtbar sind. Neue Inhalte nach einem
  // Seitenwechsel erkennt AOS selbst.
  useEffect(() => {
    AOS.init({
      once: true,
      duration: 400,
      offset: 40,
      easing: "ease-out-cubic",
    });
  }, []);

  return (
    <div
      className={`${brandFont.variable} bg-gray-50 font-brand text-synergy-dark-grey antialiased`}
    >
      <div className="flex min-h-screen flex-col overflow-hidden supports-[overflow:clip]:overflow-clip">
        {/* PV-Konfigurator (Sonne links unten), kleiner als früher */}
        <SunConfigurator />
        <DefaultHeader />
        {/* Heldenbild erscheint nur noch auf der Danke-Seite (nach Formular/Buchung) */}
        <main className="grow">{props.children}</main>
        {/* Digitaler Assistent rechts unten, sonst der WhatsApp-Chat */}
        <AssistantLauncher />
        <DefaultFooter border={true} />
      </div>
    </div>
  );
};

export default DefaultLayout;
