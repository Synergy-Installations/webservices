"use client";

import { SidePanel } from "../calendar/SidePanel";
import { NoticeList } from "./NoticeList";
import { useT } from "../shared/language/useT";

const NoticePanel = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  return (
    <SidePanel title={t("Mitteilungen")} onClose={onClose}>
      <NoticeList onOpen={onClose} />
    </SidePanel>
  );
};

export default NoticePanel;
