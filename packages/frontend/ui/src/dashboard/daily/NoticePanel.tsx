"use client";

import { SidePanel } from "../calendar/SidePanel";
import { NoticeList } from "./NoticeList";

const NoticePanel = ({ onClose }: { onClose: () => void }) => (
  <SidePanel title="Mitteilungen" onClose={onClose}>
    <NoticeList onOpen={onClose} />
  </SidePanel>
);

export default NoticePanel;
