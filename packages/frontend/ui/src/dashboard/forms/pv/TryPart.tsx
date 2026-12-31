import { useMessages } from "next-intl";
import { useMemo, useState } from "react";
import {
  type ListedConfigurator,
  useAskPvPricesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/pvConfigurators";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import {
  type PvOptions,
  shownPvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { PvField } from "../../../ownForms/PvField";
import type { PvServer } from "../../../ownForms/pvServer";
import { Hint } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { useT } from "../../shared/language/useT";

const NO_BUTTONS = {};

/** As visitors see it, with what is typed; prices with what is saved. */
export const TryPart = ({
  configurator: { id, version, prices },
  name,
  options,
  isDirty,
}: {
  configurator: ListedConfigurator;
  name: string;
  options: PvOptions;
  isDirty: boolean;
}) => {
  const t = useT();
  const messages = useMessages();
  const [ask] = useAskPvPricesMutation();
  const [plan, setPlan] = useState<unknown>(null);
  // Other prices need another question to the server.
  const saved = `${version} ${prices?.uploadedAt ?? ""}`;
  const askPrices = useMemo<PvServer["askPrices"]>(
    () => async (configurator, wanted) =>
      (await ask({ configurator, plan: wanted }).unwrap()).data,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ask, saved]
  );
  const server = useMemo<PvServer>(
    () => ({
      configurators: { [id]: shownPvOptions(id, name, options) },
      texts: { de: messages },
      askPrices,
    }),
    [id, name, options, messages, askPrices]
  );
  return (
    <Card title={t("Ausprobieren")}>
      <Hint>
        {t(
          `Es entsteht keine Anfrage.${isDirty ? " Preise kommen aus dem, was gespeichert ist: Speichern Sie zuerst, wenn Sie daran etwas geändert haben." : ""}`
        )}
      </Hint>
      <div className="mt-4 max-w-2xl">
        <PvField
          configurator={id}
          value={plan}
          onChange={setPlan}
          words={formWords("de", NO_BUTTONS)}
          language="de"
          server={server}
        />
      </div>
    </Card>
  );
};

export default TryPart;
