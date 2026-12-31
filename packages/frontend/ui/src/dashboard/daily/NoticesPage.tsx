"use client";

import { FeatureGate } from "../platform/FeatureGate";
import { PageShell } from "../shared/page/PageShell";
import { NoticeList } from "./NoticeList";
import { useT } from "../shared/language/useT";

/** The same list as behind the bell; mails lead here. */
export const NoticesPage = () => {
  const t = useT();
  return (
    <PageShell title={t("Mitteilungen")}>
      <FeatureGate feature="notificationCenter" allowed>
        <NoticeList />
      </FeatureGate>
    </PageShell>
  );
};

export default NoticesPage;
