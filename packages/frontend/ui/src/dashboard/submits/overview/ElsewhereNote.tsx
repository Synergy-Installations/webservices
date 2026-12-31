import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { linkClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/**
 * Under the address of a company the list shows only that company. Whoever
 * also takes part in projects elsewhere finds the way there.
 */
export const ElsewhereNote = () => {
  const t = useT();
  const elsewhere = useAccess().me?.elsewhere;
  if (!elsewhere) return null;
  const { count, url } = elsewhere;
  return (
    <p className="text-sm text-gray-600">
      {t("Hier stehen nur die Projekte dieser Firma.")}{" "}
      <a href={url} className={linkClasses}>
        {t(
          count === 1
            ? "Ein weiteres Projekt bei einer anderen Firma"
            : `${count} weitere Projekte bei anderen Firmen`
        )}
      </a>
    </p>
  );
};

export default ElsewhereNote;
