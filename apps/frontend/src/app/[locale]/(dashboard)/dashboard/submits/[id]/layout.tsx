import "@com.synergy/frontend-ui/landingPageStyles.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { Provider } from "react-redux";
import { store } from "@com.synergy/frontend-backend-dashboard/store";
import { StoreProvider } from "@com.synergy/frontend-backend-dashboard/StoreProvider";
import { DefaultLayout } from "@com.synergy/frontend-ui/DashboardDefaultLayout";
import { SubmitSingle } from "@com.synergy/frontend-ui/SubmitSingle";
import { SingleSubmitTabs } from "@com.synergy/frontend-ui/SingleSubmitTabs";
import { SubmitAccessGate } from "@com.synergy/frontend-ui/SubmitAccessGate";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "",
  description: "",
};

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string; id: string };
}) {
  // Providing all messages to the client
  // side is the easiest way to get started
  const messages = await getMessages();

  return (
    // dvh: on a phone the browser bar would cover the end of the screen.
    <div className="relative flex flex-col justify-between overflow-hidden h-[100dvh]">
      {/* <SubmitSingle
        params={params}
      /> */}
      {/* Without access to the project: "Zugriff beantragen" instead of the
          pages. */}
      <SubmitAccessGate submitId={params.id}>{children}</SubmitAccessGate>
    </div>
  );
}
