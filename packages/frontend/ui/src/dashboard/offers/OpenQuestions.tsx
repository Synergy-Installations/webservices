"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { linkClasses } from "../shared/page/classes";
import { questionsAsMessage } from "./calculationDraft";
import { CopyButton, Hint } from "./fields";
import { useT } from "../shared/language/useT";

/** What the customer still has to say, ready to put into a message. */
export const OpenQuestions = ({
  submitId,
  questions,
}: {
  submitId: string;
  questions: readonly string[];
}) => {
  const t = useT();
  return (
    <Hint title={t("Offene Fragen an den Kunden")}>
      <ul className="ml-5 list-disc">
        {questions.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <CopyButton text={questionsAsMessage(questions)}>
          {t("Als Nachricht kopieren")}
        </CopyButton>
        <Link
          href={`/dashboard/submits/${submitId}/chats`}
          className={linkClasses}
        >
          {t("Zu den Nachrichten")}
        </Link>
      </div>
    </Hint>
  );
};

export default OpenQuestions;
