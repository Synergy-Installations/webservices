import { SubmitSingle } from "../SubmitSingle";
import { SingleSubmitTabs } from "../tabs/SingleSubmitTabs";

/**
 * A page of an Anfrage that scrolls as a whole: the header moves away, the
 * tabs stay. For pages to read, without a list or a chat of their own.
 */
export const SubmitPage = ({
  submitId,
  children,
}: {
  submitId: string;
  children: React.ReactNode;
}) => (
  <div className="relative h-full overflow-y-auto bg-gray-50">
    <SubmitSingle params={{ id: submitId }} />
    <div className="sticky top-[calc(3.5rem+var(--notice-height,0px))] z-20">
      <SingleSubmitTabs params={{ id: submitId }} />
    </div>
    <main className="mx-auto w-full max-w-6xl break-words px-4 py-5 sm:px-6 sm:py-6">
      {children}
    </main>
  </div>
);

export default SubmitPage;
