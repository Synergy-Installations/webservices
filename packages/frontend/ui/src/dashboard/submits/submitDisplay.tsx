import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { getSubmitFormInputValueByUid } from "./submitFilters";
import { useT } from "../shared/language/useT";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

/**
 * Title of an Anfrage on its page, matching its card in the overview.
 * Without a title the customer's name takes its place instead of the
 * database id, so the page is recognisable as the one that was clicked.
 * `customer` is empty when the title already is the name.
 */
export const getSubmitTitle = (
  submit: any,
  t: Translate = asWritten
): { title: string; customer: string } => {
  const customer = getSubmitFormInputValueByUid(submit, "submit-form-name");
  return submit?.title
    ? { title: submit.title, customer }
    : { title: customer || t("Anfrage ohne Titel"), customer: "" };
};

/**
 * Message for a failed inquiry request (RTK Query error), with a way back to
 * the inquiry list. "No access" and "does not exist" are not temporary, so
 * they must not ask the user to reload the page.
 */
export const SubmitLoadError = ({ error }: { error: any }) => {
  const t = useT();
  const status = error?.status;
  const message = t(
    status === 404
      ? "Diese Anfrage gibt es nicht (mehr)."
      : status === 401 || status === 403
        ? "Sie haben keinen Zugriff auf diese Anfrage."
        : "Ein Fehler ist aufgetreten. Bitte laden Sie die Seite neu oder versuchen Sie es später erneut."
  );

  return (
    <span>
      {message}{" "}
      <Link href="/dashboard" className="underline">
        {t("Alle Anfragen")}
      </Link>
    </span>
  );
};
