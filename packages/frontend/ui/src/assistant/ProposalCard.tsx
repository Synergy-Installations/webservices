"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Ban,
  Check,
  FlaskConical,
  History,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import {
  asksTwice,
  type AssistantProposal,
  isUndecided,
  isWeighty,
  type ProposalLine,
  shownValue,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { ProcessDiagramView } from "../dashboard/processes/ProcessDiagramView";
import { type LookProps, lookOf } from "./look";

/** Changed lines of a card by `field`. */
export type ProposalEdits = Record<string, string>;

const STATE_ICONS = {
  running: Loader2,
  done: Check,
  failed: TriangleAlert,
  rejected: Ban,
  practised: FlaskConical,
  old: History,
} as const;

interface ProposalCardProps extends LookProps {
  proposal: AssistantProposal;
  edits: ProposalEdits;
  onEdit: (edits: ProposalEdits) => void;
  /** `confirmed`: with the second click, where the card asks for one. */
  onRun: (confirmed: boolean) => void;
  onReject: () => void;
  /** Another card is being carried out. */
  isBlocked?: boolean;
  /** Only to read: no buttons. */
  isReadOnly?: boolean;
}

/**
 * What Claude proposes, for the person to confirm. Title and lines come from
 * our own code; nothing happens before „Ausführen“. What weighs more also
 * says what it means, and deleting and rights ask once more.
 */
export const ProposalCard = ({
  proposal,
  edits,
  onEdit,
  onRun,
  onReject,
  isBlocked = false,
  isReadOnly = false,
  ...look
}: ProposalCardProps) => {
  const { texts, classes, t } = lookOf(look);
  const headingId = useId();
  const { title, lines, diagram, state, reason, meaning, verb } = proposal;
  const isOpen = !isReadOnly && isUndecided(proposal);
  const isRunning = state === "running";
  const isTwice = asksTwice(proposal);
  const [isAsking, setIsAsking] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isAsking) yes.current?.focus();
  }, [isAsking]);

  // The buttons go away when they are pressed. Whoever uses the keyboard
  // goes on at the result, not at the top of the page.
  const cardRef = useRef<HTMLElement>(null);
  const hadFocus = useRef(false);
  useEffect(() => {
    if (!hadFocus.current || isRunning) return;
    hadFocus.current = false;
    const { activeElement } = document;
    if (!activeElement || activeElement === document.body) {
      cardRef.current?.focus();
    }
  }, [isRunning, state]);
  const press = (action: () => void) => () => {
    hadFocus.current = true;
    setIsAsking(false);
    action();
  };

  const Icon = state === "open" ? null : STATE_ICONS[state];
  return (
    <article
      ref={cardRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      className={`${classes.card} focus:outline-none`}
    >
      <h3 id={headingId} className="font-semibold text-gray-900">
        {title}
      </h3>
      <dl className="mt-2 flex flex-col gap-2 text-sm">
        {lines.map((line, index) => (
          <Line
            key={index}
            line={line}
            value={(line.edit && edits[line.edit.field]) ?? line.value}
            isEditable={isOpen}
            fieldClass={classes.field}
            onChange={(field, value) => onEdit({ ...edits, [field]: value })}
          />
        ))}
      </dl>
      {diagram && (
        <div className="mt-3">
          <ProcessDiagramView rows={diagram} label={title} />
        </div>
      )}
      {meaning && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-gray-900">
          {[meaning.what, meaning.who, meaning.undo].join(" ")}
        </p>
      )}
      {/* Always there, so that a screen reader hears it change. */}
      <div role="status" className="text-sm">
        {state !== "open" && Icon && (
          <p className="mt-3 flex items-center gap-2 font-medium text-gray-900">
            <Icon
              aria-hidden
              className={`h-4 w-4 shrink-0 ${isRunning ? "motion-safe:animate-spin" : ""}`}
            />
            {texts.states[state]}
          </p>
        )}
        {reason && <p className="mt-1 text-red-800">{t(reason)}</p>}
      </div>
      {isOpen && !isAsking && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBlocked}
            aria-describedby={headingId}
            onClick={
              isTwice ? () => setIsAsking(true) : press(() => onRun(false))
            }
            className={classes.primary}
          >
            {state === "failed" ? texts.again : (verb ?? texts.run)}
          </button>
          <button
            type="button"
            disabled={isBlocked}
            aria-describedby={headingId}
            onClick={press(onReject)}
            className={classes.secondary}
          >
            {texts.reject}
          </button>
        </div>
      )}
      {isOpen && isAsking && (
        <div className="mt-3">
          <p className="mb-2 text-sm font-medium text-gray-900">
            {texts.really} {meaning?.undo}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              ref={yes}
              type="button"
              disabled={isBlocked}
              aria-describedby={headingId}
              onClick={press(() => onRun(true))}
              className={classes.danger}
            >
              {texts.yes} {(verb ?? texts.run).toLowerCase()}
            </button>
            <button
              type="button"
              onClick={press(() => {})}
              className={classes.secondary}
            >
              {texts.keep}
            </button>
          </div>
        </div>
      )}
    </article>
  );
};

const Line = ({
  line,
  value,
  isEditable,
  fieldClass,
  onChange,
}: {
  line: ProposalLine;
  value: string;
  isEditable: boolean;
  fieldClass: string;
  onChange: (field: string, value: string) => void;
}) => {
  const id = useId();
  const { label, edit } = line;
  if (!edit || !isEditable) {
    return (
      <div>
        <dt className="text-gray-600">{label}</dt>
        <dd className="whitespace-pre-line break-words text-gray-900">
          {shownValue({ ...line, value })}
        </dd>
      </div>
    );
  }
  const props = {
    id,
    value,
    maxLength: edit.maxLength,
    className: fieldClass,
    onChange: (event: { target: { value: string } }) =>
      onChange(edit.field, event.target.value),
  };
  return (
    <div>
      <dt>
        <label htmlFor={id} className="mb-1 block text-gray-600">
          {label}
        </label>
      </dt>
      <dd>
        {edit.type === "choice" ? (
          <select
            id={id}
            value={value}
            onChange={props.onChange}
            className={fieldClass}
          >
            {(edit.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : edit.type === "longText" ? (
          <textarea {...props} rows={5} />
        ) : (
          <input {...props} type="text" />
        )}
      </dd>
    </div>
  );
};

interface ProposalGroupProps extends LookProps {
  proposals: readonly AssistantProposal[];
  onRun: (id: string, values?: ProposalEdits, confirmed?: boolean) => void;
  onRunAll: (cards: { id: string; values?: ProposalEdits }[]) => void;
  onReject: (id: string) => void;
  isReadOnly?: boolean;
}

/**
 * Cards that stand together; two or more can be confirmed at once, but never
 * one that weighs more: each of those takes its own click.
 */
export const ProposalGroup = ({
  proposals,
  onRun,
  onRunAll,
  onReject,
  isReadOnly = false,
  ...look
}: ProposalGroupProps) => {
  const { texts, classes } = lookOf(look);
  const [edits, setEdits] = useState<Record<string, ProposalEdits>>({});
  const open = isReadOnly
    ? []
    : proposals.filter(
        (proposal) => isUndecided(proposal) && !isWeighty(proposal)
      );
  const isBlocked = proposals.some(({ state }) => state === "running");
  const groupRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={groupRef} className="flex flex-col gap-3">
      {proposals.map((proposal) => (
        <ProposalCard
          key={proposal.id}
          {...look}
          proposal={proposal}
          edits={edits[proposal.id] ?? {}}
          onEdit={(next) =>
            setEdits((current) => ({ ...current, [proposal.id]: next }))
          }
          onRun={(confirmed) =>
            onRun(proposal.id, edits[proposal.id], confirmed)
          }
          onReject={() => onReject(proposal.id)}
          isBlocked={isBlocked}
          isReadOnly={isReadOnly}
        />
      ))}
      {open.length > 1 && (
        <button
          type="button"
          disabled={isBlocked}
          onClick={() => {
            // This button goes away; the keyboard goes on at the cards.
            groupRef.current?.querySelector("article")?.focus();
            onRunAll(open.map(({ id }) => ({ id, values: edits[id] })));
          }}
          className={`${classes.primary} self-start`}
        >
          {texts.runAll} ({open.length})
        </button>
      )}
    </div>
  );
};

export default ProposalCard;
