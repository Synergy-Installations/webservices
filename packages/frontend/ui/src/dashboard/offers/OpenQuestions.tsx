"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { linkClasses } from "../shared/page/classes";
import { questionsAsMessage } from "./calculationDraft";
import { CopyButton, Hint } from "./fields";

/** What the customer still has to say, ready to put into a message. */
export const OpenQuestions = ({
  submitId,
  questions,
}: {
  submitId: string;
  questions: readonly string[];
}) => (
  <Hint title="Offene Fragen an den Kunden">
    <ul className="list-disc pl-5">
      {questions.map((question) => (
        <li key={question}>{question}</li>
      ))}
    </ul>
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <CopyButton text={questionsAsMessage(questions)}>
        Als Nachricht kopieren
      </CopyButton>
      <Link
        href={`/dashboard/submits/${submitId}/chats`}
        className={linkClasses}
      >
        Zu den Nachrichten
      </Link>
    </div>
  </Hint>
);

export default OpenQuestions;
