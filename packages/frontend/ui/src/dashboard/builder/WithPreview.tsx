import { useT } from "../shared/language/useT";

/**
 * What one changes at the left, how it looks at the right; below each other
 * where there is no room.
 */
export const WithPreview = ({
  preview,
  previewTitle,
  children,
}: {
  preview: React.ReactNode;
  /** Already translated. */
  previewTitle?: string;
  children: React.ReactNode;
}) => {
  const t = useT();
  const title = previewTitle ?? t("So sieht es aus");
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0">{children}</div>
      <aside
        aria-label={title}
        className="min-w-0 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 xl:sticky xl:top-16"
      >
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
          {title}
        </p>
        {preview}
      </aside>
    </div>
  );
};

export default WithPreview;
