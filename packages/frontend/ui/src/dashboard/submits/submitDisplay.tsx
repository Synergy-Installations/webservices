import { Link } from "@com.synergy/frontend-shared-internationalization/routing";

/**
 * Look up a form's input value by its form uid across all questions of a
 * submit. The address form (`submit-form-textarea-address`) used to live under
 * the `interested-products` question but was moved to its own
 * `project-address` question. Searching by form uid (which is unchanged) makes
 * both the old and the new submit configs resolve correctly.
 */
export const getSubmitFormInputValueByUid = (
  item: any,
  formUid: string
): string => {
  const questions = Object.values(
    (item?.data ?? {}) as Record<string, { form?: Record<string, any> }>
  );

  for (const question of questions) {
    const form = Object.values(
      (question?.form ?? {}) as Record<
        string,
        { uid?: string; selected?: { inputValue?: string } }
      >
    ).find((formEntry) => formEntry?.uid === formUid);

    if (form?.selected?.inputValue) {
      return form.selected.inputValue;
    }
  }

  return "";
};

/**
 * Heading of an inquiry on its project page, matching its row in the inquiry
 * list ("Titel – Name"). Without a title the customer's name is shown instead
 * of the database id, so the page is recognisable as the inquiry that was
 * clicked.
 */
export const getSubmitHeading = (submit: any): string => {
  const customerName = getSubmitFormInputValueByUid(submit, "submit-form-name");
  if (submit?.title) {
    return customerName ? `${submit.title} – ${customerName}` : submit.title;
  }
  return customerName || `#${submit?._id ?? ""}`;
};

/**
 * Message for a failed inquiry request (RTK Query error), with a way back to
 * the inquiry list. "No access" and "does not exist" are not temporary, so
 * they must not ask the user to reload the page.
 */
export const SubmitLoadError = ({ error }: { error: any }) => {
  const status = error?.status;
  const message =
    status === 404
      ? "Diese Anfrage gibt es nicht (mehr)."
      : status === 401 || status === 403
        ? "Sie haben keinen Zugriff auf diese Anfrage."
        : "Ein Fehler ist aufgetreten. Bitte laden Sie die Seite neu oder versuchen Sie es später erneut.";

  return (
    <span>
      {message}{" "}
      <Link href="/dashboard" className="underline">
        Zur Übersicht
      </Link>
    </span>
  );
};
