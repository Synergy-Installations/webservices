"use client";

import { FeatureGate } from "../platform/FeatureGate";
import { PageShell } from "../shared/page/PageShell";
import { NoticeList } from "./NoticeList";

/** The same list as behind the bell; mails lead here. */
export const NoticesPage = () => (
  <PageShell title="Mitteilungen">
    <FeatureGate feature="notificationCenter" allowed>
      <NoticeList />
    </FeatureGate>
  </PageShell>
);

export default NoticesPage;
