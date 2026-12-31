import type { dashboardMenu } from "../shared/layout/menu";
import { useT } from "../shared/language/useT";

/** The menu as somebody sees it, without links. */
export const MenuPreview = ({
  menu: { main, office },
}: {
  menu: ReturnType<typeof dashboardMenu>;
}) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 text-sm">
      {[main, office].map(
        (entries, index) =>
          entries.length > 0 && (
            <div key={index}>
              {index === 1 && (
                <p className="mb-1 font-medium text-gray-600">
                  {t("Verwaltung")}
                </p>
              )}
              <ul className="rounded-lg bg-white !p-1 shadow-sm">
                {entries.map(({ key, label, icon: Icon }) => (
                  <li
                    key={key}
                    className="flex items-center gap-2 px-2 py-1.5 text-gray-900"
                  >
                    <Icon
                      className="h-4 w-4 shrink-0 text-gray-500"
                      aria-hidden="true"
                    />
                    {t(label)}
                  </li>
                ))}
              </ul>
            </div>
          )
      )}
    </div>
  );
};

export default MenuPreview;
