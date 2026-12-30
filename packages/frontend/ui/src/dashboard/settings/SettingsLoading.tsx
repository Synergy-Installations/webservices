import { buttonClasses } from "../shared/page/classes";

/** A part of the settings page that is not there yet, or did not come. */
export const SettingsLoading = ({
  query,
}: {
  query: { isError: boolean; isFetching: boolean; refetch: () => unknown };
}) =>
  query.isError && !query.isFetching ? (
    <div role="alert" className="text-sm text-gray-900">
      <p className="mb-3">Die Einstellungen konnten nicht geladen werden.</p>
      <button
        type="button"
        onClick={() => query.refetch()}
        className={buttonClasses("secondary")}
      >
        Noch einmal versuchen
      </button>
    </div>
  ) : (
    <p role="status" className="text-sm text-gray-600">
      Wird geladen…
    </p>
  );

export default SettingsLoading;
