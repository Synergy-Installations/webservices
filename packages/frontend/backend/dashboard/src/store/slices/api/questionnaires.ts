import type { QuestionnaireDefinition } from "../../../forms/definition";
import type {
  FormCompany,
  FormDetails,
  FormQuestions,
  FormsContext,
  FormView,
} from "../../../forms/formView";
import type { FormProblem } from "../../../forms/publishCheck";
import type { StarterKey } from "../../../forms/starters";
import type { FormNumbers } from "../../../forms/statistics";
import type { FormLanguage } from "../../../forms/texts";
import type { ShownPvOptions } from "../../../pvConfigurator/options";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface FormChoices {
  templates: { key: string; name: string }[];
  people: { id: string; name: string }[];
}

/** The own PV-Konfiguratoren by id, and the texts by language. */
export interface PvPreview {
  configurators: Record<string, ShownPvOptions>;
  texts: Partial<Record<FormLanguage, Record<string, any>>>;
}

export interface OpenedForm {
  form: FormDetails;
  context: FormsContext;
  choices: FormChoices;
  /** For the preview. */
  company: FormCompany;
  maxFileMb: number;
  /** For trying out PV questions; null while they are switched off. */
  pv: PvPreview | null;
}

export interface NumbersAnswer extends FormNumbers {
  days: number;
  stopped: (FormNumbers["stopped"][number] & { name: string })[];
}

/** What a refused publish says. */
export interface PublishRefusal {
  error: string;
  problems?: FormProblem[];
}

const one = (id: string) => ({ type: "Questionnaires" as const, id });
/** A refused save is an answer, not flakiness: never sent twice. */
const ONCE = { extraOptions: { maxRetries: 0 } };

/** Own questionnaires. Admins only; the routes check that. */
export const questionnairesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getQuestionnaires: build.query<
      Answer<{ forms: FormView[]; context: FormsContext }>,
      void
    >({
      query: () => ({ url: "dashboard/questionnaires" }),
      providesTags: ["Questionnaires", "Settings"],
    }),
    getQuestionnaire: build.query<Answer<OpenedForm>, string>({
      query: (id) => ({ url: `dashboard/questionnaires/${id}` }),
      providesTags: (_result, _error, id) => [one(id), "Settings"],
    }),
    createQuestionnaire: build.mutation<
      Answer<FormDetails>,
      { name: string; starter?: StarterKey; copyOf?: string }
    >({
      ...ONCE,
      query: (body) => ({
        url: "dashboard/questionnaires",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Questionnaires"],
    }),
    saveQuestionnaire: build.mutation<
      Answer<FormDetails>,
      {
        id: string;
        version: number;
        draft?: QuestionnaireDefinition;
        name?: string;
        slug?: string;
        websites?: string[];
      }
    >({
      ...ONCE,
      query: ({ id, ...body }) => ({
        url: `dashboard/questionnaires/${id}`,
        method: "PUT",
        body,
      }),
      // Not „invalidates“: the editor already shows what it saved, and
      // loading again would take away what is typed in the meantime.
      onQueryStarted: ({ id }, { dispatch, queryFulfilled }) => {
        queryFulfilled
          .then(({ data }) => {
            dispatch(
              questionnairesApi.util.updateQueryData(
                "getQuestionnaire",
                id,
                (opened) => {
                  opened.data.form = data.data;
                }
              )
            );
            dispatch(
              questionnairesApi.util.updateQueryData(
                "getQuestionnaires",
                undefined,
                (list) => {
                  const { draft, draftVersion, ...view } = data.data;
                  list.data.forms = list.data.forms.map((form) =>
                    form.id === id ? view : form
                  );
                }
              )
            );
          })
          .catch(() => {});
      },
    }),
    publishQuestionnaire: build.mutation<
      Answer<FormDetails>,
      { id: string; version: number }
    >({
      ...ONCE,
      query: ({ id, version }) => ({
        url: `dashboard/questionnaires/${id}/publish`,
        method: "POST",
        body: { version },
      }),
      invalidatesTags: ["Questionnaires"],
    }),
    retireQuestionnaire: build.mutation<
      Answer<FormDetails>,
      { id: string; isRetired: boolean }
    >({
      ...ONCE,
      query: ({ id, isRetired }) => ({
        url: `dashboard/questionnaires/${id}/retire`,
        method: "POST",
        body: { isRetired },
      }),
      invalidatesTags: ["Questionnaires"],
    }),
    deleteQuestionnaire: build.mutation<{ success: boolean }, string>({
      ...ONCE,
      query: (id) => ({
        url: `dashboard/questionnaires/${id}`,
        method: "DELETE",
      }),
      // Only the list: asking for the deleted one again would fail.
      invalidatesTags: ["Settings"],
    }),
    getQuestionnaireNumbers: build.query<
      Answer<NumbersAnswer>,
      { id: string; days: number }
    >({
      query: ({ id, days }) => ({
        url: `dashboard/questionnaires/${id}/numbers`,
        params: { days },
      }),
      keepUnusedDataFor: 30,
    }),
    /** Of all questionnaires, for the conditions in the Vorlagen. */
    getFormQuestions: build.query<Answer<FormQuestions[]>, void>({
      query: () => ({ url: "dashboard/questionnaires/questions" }),
      providesTags: ["Questionnaires"],
    }),
    /** The questions an Anfrage was made with. */
    getSubmitQuestionnaire: build.query<
      Answer<QuestionnaireDefinition>,
      string
    >({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: `dashboard/submits/${submitId}/questionnaire`,
      }),
    }),
  }),
});

export const {
  useGetQuestionnairesQuery,
  useGetQuestionnaireQuery,
  useCreateQuestionnaireMutation,
  useSaveQuestionnaireMutation,
  usePublishQuestionnaireMutation,
  useRetireQuestionnaireMutation,
  useDeleteQuestionnaireMutation,
  useGetQuestionnaireNumbersQuery,
  useGetFormQuestionsQuery,
  useGetSubmitQuestionnaireQuery,
} = questionnairesApi;
