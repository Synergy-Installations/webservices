import { manualDetailRows, manualOriginText } from "./manualSubmitDisplay";

/**
 * What the office typed for an Anfrage entered by hand („Neue Anfrage“),
 * above the questionnaire at „Anfrage öffnen“. Nothing for Anfragen from the
 * funnel: there the answers say it all.
 */
export const ManualSubmitCard = ({
  submit,
}: {
  submit:
    | { emailAddress?: unknown; manual?: unknown; createdAt?: unknown }
    | null
    | undefined;
}) => {
  const rows = manualDetailRows(submit);
  if (!rows) return null;

  return (
    <section
      aria-label="Von Hand angelegte Anfrage"
      className="mt-10 rounded-xl border border-synergy-light-grey bg-gray-50 p-3"
    >
      <p className="text-xs text-gray-500">{manualOriginText(submit)}</p>
      {rows.length > 0 && (
        <dl className="mt-2 flex flex-col gap-2 text-sm">
          {rows.map((row) => (
            <div key={row.label}>
              <dt className="text-xs font-medium text-gray-500">{row.label}</dt>
              <dd className="whitespace-pre-line break-words text-gray-900">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3 text-xs text-gray-500">
        Darunter steht der Fragebogen. Sie können ihn ausfüllen und mit
        „Speichern“ sichern.
      </p>
    </section>
  );
};

export default ManualSubmitCard;
