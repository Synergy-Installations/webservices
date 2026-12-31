import {
  legalBlocks,
  type LegalText,
} from "@com.synergy/frontend-backend-dashboard/companies/legal";

/** Names above the columns of the services, in the language of the page. */
export interface ServiceNames {
  name: string;
  purpose: string;
  place: string;
}
const GERMAN: ServiceNames = {
  name: "Dienst",
  purpose: "Wofür",
  place: "Wo die Daten liegen",
};

/** What stands in a version: typed text or the list of services. */
export const LegalTextBody = ({
  text: { text, services },
  names = GERMAN,
}: {
  text: Pick<LegalText, "text" | "services">;
  names?: ServiceNames;
}) => (
  <div className="flex flex-col gap-3 break-words text-sm leading-relaxed text-gray-900">
    {legalBlocks(text).map((block, index) => {
      if (block.type === "heading") {
        return block.level === 2 ? (
          <h2 key={index} className="mt-4 text-lg font-bold first:mt-0">
            {block.text}
          </h2>
        ) : (
          <h3 key={index} className="mt-2 text-base font-semibold first:mt-0">
            {block.text}
          </h3>
        );
      }
      return block.type === "list" ? (
        <ul key={index} className="ml-5 list-disc space-y-1">
          {block.items.map((item, place) => (
            <li key={place}>{item}</li>
          ))}
        </ul>
      ) : (
        <p key={index} className="whitespace-pre-line">
          {block.text}
        </p>
      );
    })}
    {services.length > 0 && (
      <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
        {services.map((service, index) => (
          <li key={index} className="p-3">
            <p className="font-semibold">
              <span className="sr-only">{names.name}: </span>
              {service.name}
            </p>
            <p>
              <span className="text-gray-600">{names.purpose}: </span>
              {service.purpose}
            </p>
            <p>
              <span className="text-gray-600">{names.place}: </span>
              {service.place}
            </p>
          </li>
        ))}
      </ul>
    )}
  </div>
);

export default LegalTextBody;
