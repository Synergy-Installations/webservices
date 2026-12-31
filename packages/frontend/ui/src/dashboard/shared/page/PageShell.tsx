/**
 * A page of the dashboard that is not part of an Anfrage: heading, one line
 * what it is for, and the content below the menu. `action` stands at the
 * right of the heading.
 */
export const PageShell = ({
  title,
  intro,
  action,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <div className="min-h-screen bg-gray-50 pt-14">
    {/* Room at the end for the button of the assistant. */}
    <main className="mx-auto w-full max-w-5xl px-4 pb-24 pt-5 sm:px-6 sm:pt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {action}
        {intro && (
          <p className="w-full max-w-prose text-sm text-gray-600">{intro}</p>
        )}
      </div>
      {children}
    </main>
  </div>
);

export default PageShell;
