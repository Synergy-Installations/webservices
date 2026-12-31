import { FormPage } from "@com.synergy/frontend-ui/ownForms/FormPage";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { cache } from "react";
import { loadFormPage as load } from "../../../../../lib/publicForms/ownFormPage";

/** Once per visit, also if the title needs it too. */
export const loadFormPage = cache(load);

export interface OwnFormParams {
  params: { company: string; slug: string };
}

/** The questionnaire, or a sentence that there is none. */
export const OwnForm = async ({
  params: { company, slug },
  isEmbedded,
}: OwnFormParams & { isEmbedded: boolean }) => {
  const page = await loadFormPage(company, slug, isEmbedded);
  if (page) return <FormPage {...page} />;
  const words = formWords("de");
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-bold">{words("notHere")}</h1>
      <p className="mt-2 text-gray-700">{words("notHereText")}</p>
    </main>
  );
};
