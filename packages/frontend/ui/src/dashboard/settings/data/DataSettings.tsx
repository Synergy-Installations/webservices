"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ClosingCard } from "./ClosingCard";
import { ExportCard } from "./ExportCard";

/** „Daten“: taking them along, and closing the company. */
export const DataSettings = () => {
  const { isOn } = useFeatures();
  return (
    <div className="flex flex-col gap-4">
      {isOn("dataExport") && <ExportCard />}
      {isOn("companyClosing") && <ClosingCard />}
    </div>
  );
};

export default DataSettings;
