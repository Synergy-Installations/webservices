"use client";

import { useGetQuietProjectsQuery } from "@com.synergy/frontend-backend-dashboard/api/today";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Moon } from "lucide-react";
import { Card } from "../shared/page/Card";
import { focusRing, linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const SHOWN = 5;

/** Projects in which nothing happened for long. Nothing without any. */
export const QuietTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { canSearchUsers } = useAccess();
  const { isOn } = useFeatures();
  const { data } = useGetQuietProjectsQuery(undefined, {
    skip: !canSearchUsers,
  });
  const quiet = data?.data;
  if (!quiet?.total) return null;
  return (
    <Card title={t("Lange nichts passiert")} icon={Moon} className={className}>
      <ul className="-mx-2">
        {quiet.projects.slice(0, SHOWN).map((project) => (
          <li key={project.key}>
            <Link
              href={project.path}
              className={`block min-h-[52px] break-words rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
            >
              <span className="block font-medium text-gray-900">
                {project.title}
              </span>
              <span className="block text-sm text-gray-600">
                {t(project.text)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {quiet.total > SHOWN &&
        (isOn("weeklyCheck") ? (
          <Link
            href="/dashboard/pruefliste"
            className={`mt-1 inline-block py-1 text-sm ${linkClasses}`}
          >
            {t(`Alle ${quiet.total} in der Prüfliste`)}
          </Link>
        ) : (
          <p className="mt-1 text-sm text-gray-600">
            {t(`und ${quiet.total - SHOWN} weitere`)}
          </p>
        ))}
    </Card>
  );
};

export default QuietTile;
