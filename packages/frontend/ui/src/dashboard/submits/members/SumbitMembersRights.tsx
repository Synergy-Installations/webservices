import { DELETED_ACCOUNT } from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import {
  useGetUserQuery,
  useSearchUsersQuery,
} from "@com.synergy/frontend-backend-dashboard/userApi";
import {
  type MutableRefObject,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import type { SaveStep } from "../../steps/useStepEditing";
import { Types } from "mongoose";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import type { ActionMeta } from "react-select";
import { ChevronDown, Plus, Search } from "lucide-react";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../../shared/page/classes";
import {
  CONTENT_RIGHT_HINTS,
  describeContentRights,
  describeSubmitRights,
  SUBMIT_RIGHT_HINTS,
} from "./rightsWords";
import { MembersRights } from "@com.synergy/frontend-backend-dashboard/membersTypes";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  CONTENT_MEMBER_RIGHTS,
  CONTENT_RIGHT_LABELS,
  contentCapabilities,
  setContentRight,
  type ContentMemberRight,
  type SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  invitationErrorMessage,
  useGetSubmitMembersQuery,
  useRemoveInvitationMutation,
  useResendInvitationMutation,
  type SubmitMemberUser,
} from "@com.synergy/frontend-backend-dashboard/membersApi";
import { Question } from "../../offers/fields";
import SubmitInvite from "./SubmitInvite";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SumbitMembersRightsProps {
  params: { id: string; chatId?: string; vaultId?: string; stepId?: string };
  submit: any;
  updateSubmit(props: any): any;
  isGetSubmitLoading: boolean;
  editSubmitToggle: boolean;
  /** „Speichern“ of the page calls this (see useStepEditing). */
  saveRef?: MutableRefObject<SaveStep | null>;
  /** While editing: „Abbrechen“ and „Speichern“ below what is changed. */
  actions?: ReactNode;
  styles?: {
    containerClassName: string;
  };
  // Settings of a step still save with a switch instead of `saveRef`.
  saveSubmitToggle?: boolean;
  isUpdateSubmitMutationLoading?: boolean;
  setSaveSubmitToggle?: (saveSubmitToggle: boolean) => void;
  setEditSubmitToggle?: (editSubmitToggle: boolean) => void;
  isUpdateSubmitLoading?: { membersRights?: boolean };
  setIsUpdateSubmitLoading?: React.Dispatch<
    React.SetStateAction<{ membersRights?: boolean }>
  >;
}

const rulesOption = [
  { value: "read", label: "Lesen" },
  { value: "write", label: "Schreiben" },
  { value: "assignRights", label: "Rechte zuteilen" },
];

/**
 * Rights of a step, chat or vault (nested, see setContentRight). Vaults
 * have no chat, so no "Schreiben" there.
 */
const contentRightOptions = (kind: SubmitContentKind) =>
  CONTENT_MEMBER_RIGHTS.filter(
    (right) => !(kind === "vaults" && right === "messages")
  ).map((right) => ({ value: right, label: CONTENT_RIGHT_LABELS[right] }));

/** What a new member of a step, chat or vault may do at first. */
const defaultContentRights = (kind: SubmitContentKind): string[] =>
  kind === "vaults" ? ["read", "documents"] : ["read", "messages", "documents"];

/** A new member of the Anfrage itself: read and write, like invitations. */
const DEFAULT_SUBMIT_RIGHTS = ["read", "write"];

/**
 * Name and e-mail of a member, from the member list of the project
 * (…/submits/[id]/members), with what the person may do. Someone just
 * picked in the search is not saved yet: only the office can search, so
 * only the office looks them up.
 */
const Person = ({
  userUid,
  submitId,
  mayDo,
}: {
  userUid: string;
  submitId: string;
  /** „kann lesen und schreiben“ */
  mayDo: string;
}): JSX.Element => {
  const t = useT();
  const access = useAccess();
  const { data: members, isLoading: isMembersLoading } =
    useGetSubmitMembersQuery(submitId, { skip: !submitId });
  const member = members?.data?.users.find(
    (entry) => entry._id === String(userUid)
  );
  const { data, isLoading: isUserLoading } = useGetUserQuery(userUid, {
    skip:
      userUid === "" || isMembersLoading || !!member || !access.canSearchUsers,
  });

  const user = member ?? data?.data?.[0];

  if (isMembersLoading || isUserLoading) {
    return (
      <div className="flex min-w-0 flex-1 animate-pulse items-center gap-3">
        <div className="h-10 w-10 shrink-0 rounded-full bg-gray-200" />
        <div className="h-5 w-40 rounded bg-gray-200" />
      </div>
    );
  }

  const name = [user?.firstName, user?.lastName]
    .filter((part) => part && part.trim())
    .join(" ");
  const title = user
    ? name || user.emailAddress || t("Person ohne Namen")
    : t(DELETED_ACCOUNT);
  const initials =
    (name || title)
      .split(/\s+/)
      .slice(0, 2)
      .map((word: string) => word.charAt(0))
      .join("")
      .toUpperCase() || "?";
  const lastSentAt = member?.invitation?.lastSentAt;
  // Who the person is for this Anfrage, besides their rights.
  const role = t(
    member?.isAssignedCompany
      ? "Zuständige Firma"
      : member?.isCustomer
        ? "Kunde – hat die Anfrage gestellt"
        : null
  );

  return (
    <div className="flex min-w-0 flex-1 items-start gap-3">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-sm font-semibold text-cyan-900"
        aria-hidden="true"
      >
        {initials}
      </span>
      <div className="min-w-0">
        <p className="font-medium text-gray-900 [overflow-wrap:anywhere]">
          {title}
        </p>
        {name && user?.emailAddress && (
          <p className="text-sm text-gray-600 [overflow-wrap:anywhere]">
            {user.emailAddress}
          </p>
        )}
        {role && (
          <p className="mt-0.5">
            <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-900">
              {role}
            </span>
          </p>
        )}
        <p className="text-sm text-gray-800">{mayDo}</p>
        {member && !member.hasAccount && (
          <p className="mt-0.5 text-sm text-amber-800">
            {t(
              member.isCustomer && !lastSentAt
                ? "Noch nicht angemeldet"
                : "Eingeladen, noch nicht angemeldet"
            )}
            {t(
              lastSentAt
                ? ` (E-Mail vom ${new Date(lastSentAt).toLocaleDateString("de-AT")})`
                : ""
            )}
          </p>
        )}
      </div>
    </div>
  );
};

export const SumbitMembersRights = (props: SumbitMembersRightsProps) => {
  const t = useT();
  const {
    params,
    params: { id: submitId, chatId, vaultId, stepId },
    submit,
    isGetSubmitLoading,
    updateSubmit,
    editSubmitToggle,
    saveRef,
    actions,
    saveSubmitToggle,
    isUpdateSubmitLoading,
    setIsUpdateSubmitLoading,
    styles: { containerClassName } = { containerClassName: "" },
  } = props;

  /** Whose „Rechte im Detail“ are open. */
  const [openDetails, setOpenDetails] = useState<string | null>(null);

  // Who may change what — the same rules as the API (purely cosmetic, the
  // server decides). Only the project's admin, or who got "Rechte zuteilen",
  // manages members; the customer only sees them.
  const access = useAccess();
  const kind: SubmitContentKind | null = stepId
    ? "steps"
    : vaultId
      ? "vaults"
      : chatId
        ? "chats"
        : null;
  const mayManageMembers = kind
    ? access.canManageContentAccess(submit, kind)
    : access.canManageSubmitMembers(submit);
  // Steps, chats and vaults are for everyone in the project or for chosen
  // participants. The Anfrage itself is never public: no switch there.
  const mayChangeVisibility = kind !== null && mayManageMembers;
  const partName =
    kind === "steps"
      ? "diesen Schritt"
      : kind === "chats"
        ? "diese Unterhaltung"
        : "diesen Ordner";
  const editMembers = editSubmitToggle && mayManageMembers;
  const editVisibility = editSubmitToggle && mayChangeVisibility;

  // Invitations belong to the project: who has not signed up yet gets
  // "Erneut senden" and "Entfernen" (outside of "Bearbeiten", they act at
  // once).
  const showInvitations = kind === null && mayManageMembers;
  const { data: membersData } = useGetSubmitMembersQuery(submitId, {
    skip: !submitId,
  });
  const memberInfo = (userUid: unknown) =>
    membersData?.data?.users.find((user) => user._id === String(userUid));
  // Not signed up yet. The customer of a form Anfrage was never invited,
  // so there is no invitation to send again or to withdraw.
  const isPending = (userUid: unknown) => {
    const user = memberInfo(userUid);
    return (
      !!user &&
      !user.hasAccount &&
      !(user.isCustomer && !user.invitation?.lastSentAt)
    );
  };
  // The customer sees the Anfrage through its e-mail address anyway, so
  // "Entfernen" would change nothing; in steps, chats and vaults it does.
  const mayRemove = (userUid: unknown) =>
    kind !== null || !memberInfo(userUid)?.isCustomer;

  const [resendInvitation, { isLoading: isResending }] =
    useResendInvitationMutation();
  const [removeInvitation, { isLoading: isRemoving }] =
    useRemoveInvitationMutation();
  const [invitationNotice, setInvitationNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  /** Whose invitation is about to be withdrawn. */
  const [askedInvitation, setAskedInvitation] = useState<string | null>(null);

  const onResendInvitation = async (userUid: string) => {
    setInvitationNotice(null);
    const result = await resendInvitation({ submitId, userUid });
    setInvitationNotice(
      "error" in result
        ? { ok: false, text: invitationErrorMessage(result.error) }
        : { ok: true, text: result.data?.data?.message ?? t("Gesendet.") }
    );
  };

  const onRemoveInvitation = async (userUid: string) => {
    setInvitationNotice(null);
    const result = await removeInvitation({ submitId, userUid });
    setAskedInvitation(null);
    setInvitationNotice(
      "error" in result
        ? { ok: false, text: invitationErrorMessage(result.error) }
        : { ok: true, text: result.data?.data?.message ?? t("Entfernt.") }
    );
  };

  const [searchUsersInput, setSearchUsersInput] = useState<string>("");
  const {
    data: users,
    isLoading: isSearchUsersLoading,
    isFetching: isSearchUsersFetching,
  } = useSearchUsersQuery(searchUsersInput, {
    skip: searchUsersInput === "",
  });

  const debouncedSetSearchUsersInput = debounce((value: string) => {
    setSearchUsersInput(value);
  }, 500);

  const [editSubmit, setEditSubmit] = useState({
    _id: stepId
      ? new Types.ObjectId(stepId)
      : vaultId
        ? new Types.ObjectId(vaultId)
        : chatId
          ? new Types.ObjectId(chatId)
          : new Types.ObjectId(submitId),
    submitId: new Types.ObjectId(submitId),
    visibility: submit?.visibility,
    members: submit?.members,
    // What was there before: the server says if somebody else changed it.
    previousMembers: submit?.members,
  });

  // Same id as above: the step, vault or chat being edited, else the Submit.
  // (This used to reset it to the Submit id, so saving members of a step,
  // chat or vault went to an id that does not exist.)
  useEffect(() => {
    setEditSubmit((prev) => ({
      ...prev,
      _id: new Types.ObjectId(stepId || vaultId || chatId || submitId),
    }));
  }, [submitId, stepId, vaultId, chatId]);

  // Not while editing: a reload in between must not undo what was changed.
  useEffect(() => {
    if (editSubmitToggle) return;
    setEditSubmit((prev) => ({
      ...prev,
      visibility: submit?.visibility,
      members: submit?.members,
      previousMembers: submit?.members,
    }));
  }, [submit]);

  const [saveError, setSaveError] = useState<string | null>(null);
  const isSaved = useRef(false);

  // „Abbrechen“ and a failed save go back to what is stored. Otherwise the
  // change stays on screen as if it were saved, and the next „Speichern“
  // sends it along. After a save, the stored data loads by itself.
  useEffect(() => {
    if (editSubmitToggle) {
      setSaveError(null);
      isSaved.current = false;
    } else if (!isSaved.current) {
      setEditSubmit((prev) => ({
        ...prev,
        visibility: submit?.visibility,
        members: submit?.members,
        previousMembers: submit?.members,
      }));
    }
  }, [editSubmitToggle]);

  /** Only sends what this user may change; the rest stays as it is. */
  const save: SaveStep = async () => {
    if (!mayManageMembers && !mayChangeVisibility) return true;
    setSaveError(null);
    const members = editSubmit.members?.filter(
      (member: any) => member.userUid !== ("default" as unknown)
    );
    const result = await updateSubmit({
      _id: editSubmit._id,
      submitId: editSubmit.submitId,
      ...(mayChangeVisibility ? { visibility: editSubmit.visibility } : {}),
      ...(mayManageMembers
        ? { members, previousMembers: editSubmit.previousMembers ?? [] }
        : {}),
    });
    if (result?.error) {
      setSaveError(invitationErrorMessage(result.error));
      return false;
    }
    isSaved.current = true;
    setEditSubmit((prev) => ({ ...prev, members, previousMembers: members }));
    return true;
  };

  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = save;
    return () => {
      saveRef.current = null;
    };
  });

  useEffect(() => {
    if (!setIsUpdateSubmitLoading) return;
    const setLoading = (membersRights: boolean) =>
      setIsUpdateSubmitLoading({ ...isUpdateSubmitLoading, membersRights });
    if (!saveSubmitToggle) {
      setLoading(false);
      return;
    }
    setLoading(true);
    save().finally(() => setLoading(false));
  }, [saveSubmitToggle]);

  const addDefaultMember = () => {
    setEditSubmit((prev) => {
      if (
        !prev.members?.some(
          (m: MembersRights) => m.userUid.toString() === "default"
        )
      ) {
        return {
          ...prev,
          members: [
            ...(prev.members || []),
            {
              userUid: "default" as unknown,
              userAuthId: "",
              modifiedAt: new Date(),
              rights: kind ? defaultContentRights(kind) : DEFAULT_SUBMIT_RIGHTS,
            } as MembersRights,
          ],
        };
      } else {
        return prev;
      }
    });
  };

  const debouncedAddDefaultMember = debounce(addDefaultMember, 100);

  // Steps, chats and vaults are given to people of the project only: its
  // members and the customer (and oneself, e.g. the admin for the mails).
  // The server checks the same; who is missing is invited at "Mitglieder".
  const myId = access.me?.dbUserId ?? "";
  const projectPeople: SubmitMemberUser[] = (
    membersData?.data?.users ?? []
  ).filter(
    (user) => user.isProjectMember || user.isCustomer || user._id === myId
  );
  if (myId && !projectPeople.some((user) => user._id === myId)) {
    projectPeople.push({
      _id: myId,
      firstName: null,
      lastName: null,
      hasAccount: true,
    });
  }
  const pickablePeople = projectPeople.filter(
    (user) =>
      !editSubmit.members?.some(
        (member: any) => String(member.userUid) === user._id
      )
  );
  const personName = (user: SubmitMemberUser) => {
    const name = [user.firstName, user.lastName]
      .filter((part) => part && part.trim())
      .join(" ");
    if (user._id === myId) return t(name ? `${name} (ich)` : "Ich selbst");
    return name || user.emailAddress || t("Unbekannter Name");
  };
  const personNote = (user: SubmitMemberUser) =>
    t(
      user.isCustomer
        ? "Kunde"
        : !user.hasAccount
          ? "noch nicht angemeldet"
          : ""
    );

  // Rights of a step, chat or vault are nested: "Bearbeiten" ticks
  // "Schreiben", "Dokumente" and "Lesen"; old "write" shows as "Schreiben"
  // and "Dokumente". The Anfrage itself keeps read / write / assignRights.
  const rightsOptions = kind ? contentRightOptions(kind) : rulesOption;
  const rightsValue = (rights: string[] | undefined) => {
    if (!kind) {
      return (rights ?? []).map((right) => ({
        value: right,
        label: rulesOption.find((option) => option.value === right)?.label,
      }));
    }
    const capabilities = contentCapabilities(rights ?? [], kind);
    return rightsOptions.filter(
      (option) => capabilities[option.value as ContentMemberRight]
    );
  };
  const nextRights = (
    rights: string[] | undefined,
    value: readonly { value: string }[],
    meta: ActionMeta<{ value: string }>
  ): string[] => {
    if (!kind) return value.map((option) => option.value);
    if (meta.action === "select-option" && meta.option) {
      return setContentRight(
        rights ?? [],
        meta.option.value as ContentMemberRight,
        true,
        kind
      );
    }
    if (
      (meta.action === "remove-value" || meta.action === "pop-value") &&
      meta.removedValue
    ) {
      return setContentRight(
        rights ?? [],
        meta.removedValue.value as ContentMemberRight,
        false,
        kind
      );
    }
    if (meta.action === "clear") return [];
    return rights ?? [];
  };

  const mayDo = (rights: string[] | undefined) =>
    kind
      ? describeContentRights(contentCapabilities(rights ?? [], kind), kind, t)
      : describeSubmitRights(rights, t);
  const rightHints = kind ? CONTENT_RIGHT_HINTS : SUBMIT_RIGHT_HINTS;
  // A tick is what picking or removing an entry was in the old select.
  const toggleRight = (
    member: any,
    option: { value: string; label?: string },
    on: boolean
  ) => {
    const current: { value: string }[] = rightsValue(member.rights);
    const value = on
      ? [...current, option]
      : current.filter((entry) => entry.value !== option.value);
    const meta: ActionMeta<{ value: string }> = on
      ? { action: "select-option", option }
      : { action: "remove-value", removedValue: option };
    setEditSubmit({
      ...editSubmit,
      members: editSubmit.members?.map((memberMap: any) =>
        memberMap.userUid === member.userUid
          ? {
              ...memberMap,
              rights: nextRights(memberMap.rights, value, meta),
              modifiedAt: new Date(),
            }
          : memberMap
      ),
    });
  };

  const removeMember = (member: any) =>
    setEditSubmit({
      ...editSubmit,
      members: editSubmit.members?.filter(
        (memberMap: any) => memberMap.userUid !== member.userUid
      ),
    });

  /** The row of someone who is being added: choose who. */
  const renderPicker = (member: any) => {
    const found = users?.data?.filter(
      (user) =>
        !editSubmit.members?.some((other: any) => other.userUid === user._id)
    );
    const pick = (entry: any) =>
      setEditSubmit({
        ...editSubmit,
        members: editSubmit.members?.map((memberMap: any) =>
          memberMap.userUid === member.userUid
            ? { ...memberMap, ...entry, modifiedAt: new Date() }
            : memberMap
        ),
      });
    const choiceClasses =
      "flex min-h-[44px] w-full flex-wrap items-center justify-between gap-x-3 rounded-lg px-3 py-2 text-left text-sm text-gray-900 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700";
    return (
      <div className="rounded-lg bg-gray-50 p-3">
        <p className="mb-2 text-sm font-semibold text-gray-900">
          {t("Wen möchten Sie hinzufügen?")}
        </p>
        {kind ? (
          <>
            {pickablePeople.length === 0 ? (
              <p className="text-sm text-gray-600">
                {t("Alle Personen dieser Anfrage sind schon dabei.")}
              </p>
            ) : (
              <ul className="max-h-56 overflow-y-auto">
                {pickablePeople.map((user) => (
                  <li key={user._id}>
                    <button
                      type="button"
                      className={choiceClasses}
                      onClick={() =>
                        pick({ userUid: user._id, userAuthId: undefined })
                      }
                    >
                      <span className="font-medium">{personName(user)}</span>
                      <span className="text-gray-600">
                        {t(personNote(user))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-sm">
              <Link
                href={`/dashboard/submits/${submitId}/members`}
                className={linkClasses}
              >
                {t("Fehlt jemand? Zuerst bei „Personen“ einladen")}
              </Link>
            </p>
          </>
        ) : access.canSearchUsers ? (
          <>
            <label className="relative block">
              <span className="sr-only">{t("Name suchen")}</span>
              <Search
                className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-gray-500"
                aria-hidden="true"
              />
              <input
                type="text"
                autoFocus
                placeholder={t("Name eingeben…")}
                className={`${inputClasses} !pl-10`}
                onChange={(e) => debouncedSetSearchUsersInput(e.target.value)}
              />
            </label>
            {isSearchUsersFetching ? (
              <p role="status" className="mt-2 text-sm text-gray-600">
                {t("Wird gesucht…")}
              </p>
            ) : found?.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">
                {t("Niemand gefunden, oder die Person ist schon dabei.")}
              </p>
            ) : (
              <ul className="mt-2 max-h-56 overflow-y-auto">
                {found?.map((user) => (
                  <li key={user._id}>
                    <button
                      type="button"
                      className={choiceClasses}
                      onClick={() =>
                        pick({
                          userUid: user._id,
                          userAuthId: user.createdUserAuthId,
                        })
                      }
                    >
                      <span className="font-medium">
                        {[user.firstName, user.lastName]
                          .filter(Boolean)
                          .join(" ") || t("Person ohne Namen")}
                      </span>
                      <span className="text-gray-600 [overflow-wrap:anywhere]">
                        {user.emailAddress}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-600">
            {t("Personen suchen kann nur das Büro.")}
          </p>
        )}
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => removeMember(member)}
            className={buttonClasses("quiet")}
          >
            {t("Doch nicht")}
          </button>
        </div>
      </div>
    );
  };

  const visibilityChoices = [
    {
      value: "public",
      label: t("Alle bei dieser Anfrage"),
      hint: t(`Alle, die die Anfrage sehen dürfen, sehen auch ${partName}.`),
    },
    {
      value: "private",
      label: t("Nur ausgewählte Personen"),
      hint: t(`Nur die Personen unten sehen ${partName}.`),
    },
  ];

  return (
    <div className={`${containerClassName}`}>
      {saveError && (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          {t(`Die Änderung wurde nicht gespeichert. ${saveError}`)}
        </p>
      )}
      {kind !== null &&
        (isGetSubmitLoading ? (
          <div className="mb-6 h-24 animate-pulse rounded-xl bg-gray-200" />
        ) : (
          <fieldset className="mb-6">
            <legend className="mb-2 text-base font-semibold text-gray-900">
              {t("Wer sieht das?")}
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {visibilityChoices.map((choice) => (
                <label
                  key={choice.value}
                  className={`flex min-h-[44px] items-start gap-3 rounded-xl border p-3 ${
                    editSubmit.visibility === choice.value
                      ? "border-synergy-light-blue bg-cyan-50"
                      : "border-gray-200 bg-white"
                  } ${editVisibility ? "cursor-pointer" : ""}`}
                >
                  <input
                    type="radio"
                    value={choice.value}
                    name="visibility-radio"
                    checked={editSubmit.visibility === choice.value}
                    disabled={!editVisibility}
                    onChange={(e) =>
                      setEditSubmit({
                        ...editSubmit,
                        visibility: e.target.value,
                      })
                    }
                    className="mt-0.5 h-5 w-5 border-gray-400 text-cyan-700 focus:ring-cyan-700"
                  />
                  <span>
                    <span className="block text-sm font-medium text-gray-900">
                      {t(choice.label)}
                    </span>
                    <span className="block text-sm text-gray-600">
                      {t(choice.hint)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      <section>
        <h3 className="text-base font-semibold text-gray-900">
          {t(kind ? "Personen" : "Wer ist bei dieser Anfrage dabei?")}
        </h3>
        {kind === null && (
          <p className="mt-1 text-sm text-gray-600">
            {t("Nur diese Personen, der Kunde und das Büro sehen die Anfrage.")}
          </p>
        )}
        {!access.isLoading && !isGetSubmitLoading && !mayManageMembers && (
          <p className="mt-1 text-sm text-gray-600">
            {t("Wer dabei ist, ändert der Admin der Anfrage.")}
          </p>
        )}
        {isGetSubmitLoading ? (
          <div role="status" className="mt-3 animate-pulse space-y-2">
            <span className="sr-only">{t("Personen werden geladen…")}</span>
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-14 rounded-lg bg-gray-200" />
            ))}
          </div>
        ) : editSubmit?.members == undefined ||
          editSubmit.members?.length == 0 ? (
          <p className="mt-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
            {t("Noch ist niemand eingetragen.")}
          </p>
        ) : (
          <ul className="mt-1 divide-y divide-gray-100">
            {editSubmit.members?.map((member: any) => {
              const uid = String(member.userUid);
              if (uid === "default") {
                return (
                  <li key={uid} className="py-3">
                    {editMembers ? renderPicker(member) : null}
                  </li>
                );
              }
              const isOpen = openDetails === uid;
              const detailsId = `rechte-${uid}`;
              return (
                <li key={uid} className="py-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <Person
                      userUid={member.userUid}
                      submitId={submitId}
                      mayDo={mayDo(member.rights)}
                    />
                    <div className="flex shrink-0 flex-wrap items-center gap-1 pl-10 sm:pl-0">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? detailsId : undefined}
                        onClick={() => setOpenDetails(isOpen ? null : uid)}
                        className={buttonClasses(
                          "quiet",
                          "!px-3 !font-medium !text-cyan-700"
                        )}
                      >
                        {t("Rechte im Detail")}
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <fieldset
                      id={detailsId}
                      className="mt-2 rounded-lg bg-gray-50 px-3 py-1 sm:ml-[52px]"
                    >
                      <legend className="sr-only">{t("Rechte")}</legend>
                      {rightsOptions.map((option) => (
                        <label
                          key={option.value}
                          className={`flex min-h-[44px] items-center gap-3 py-1.5 ${editMembers ? "cursor-pointer" : ""}`}
                        >
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-cyan-700 disabled:opacity-60"
                            checked={rightsValue(member.rights).some(
                              (entry: { value: string }) =>
                                entry.value === option.value
                            )}
                            disabled={!editMembers}
                            onChange={(e) =>
                              toggleRight(member, option, e.target.checked)
                            }
                          />
                          <span className="text-sm">
                            <span className="font-medium text-gray-900">
                              {t(option.label)}
                            </span>
                            <span className="text-gray-600">
                              {rightHints[option.value]
                                ? ` – ${t(rightHints[option.value])}`
                                : ""}
                            </span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {!editSubmitToggle && askedInvitation === uid && (
                    <div className="mt-2 sm:ml-[52px]">
                      <Question
                        variant="danger"
                        confirm={t("Ja, zurückziehen")}
                        isBusy={isRemoving}
                        onConfirm={() => onRemoveInvitation(uid)}
                        onCancel={() => setAskedInvitation(null)}
                      >
                        {t(
                          `Einladung an ${memberInfo(uid)?.emailAddress ?? "diese Person"} zurückziehen? Die Person ist dann nicht mehr dabei.`
                        )}
                      </Question>
                    </div>
                  )}
                  {!editSubmitToggle &&
                    showInvitations &&
                    askedInvitation !== uid &&
                    isPending(member.userUid) && (
                      <div className="mt-2 flex flex-wrap gap-2 sm:ml-[52px]">
                        <button
                          type="button"
                          disabled={isResending || isRemoving}
                          onClick={() => onResendInvitation(uid)}
                          className={buttonClasses("secondary", "!px-3")}
                        >
                          {t("Einladung erneut senden")}
                        </button>
                        <button
                          type="button"
                          disabled={isResending || isRemoving}
                          onClick={() => setAskedInvitation(uid)}
                          className={buttonClasses("danger", "!px-3")}
                        >
                          {t("Einladung zurückziehen")}
                        </button>
                      </div>
                    )}
                  {editMembers && mayRemove(member.userUid) && (
                    <div className="mt-2 sm:ml-[52px]">
                      <button
                        type="button"
                        onClick={() => removeMember(member)}
                        className={buttonClasses("danger", "!px-3")}
                      >
                        {t("Aus der Liste entfernen")}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {editMembers &&
          !editSubmit.members?.some(
            (member: any) => member.userUid === "default"
          ) && (
            <button
              type="button"
              className={buttonClasses("secondary", "mt-2")}
              onClick={addDefaultMember}
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("Person hinzufügen")}
            </button>
          )}
        {invitationNotice && (
          <p
            role="status"
            className={`mt-2 text-sm ${
              invitationNotice.ok ? "text-green-800" : "text-red-700"
            }`}
          >
            {t(invitationNotice.text)}
          </p>
        )}
      </section>
      {editSubmitToggle && actions}
      {showInvitations && (
        <SubmitInvite submitId={submitId} disabled={editSubmitToggle} />
      )}
    </div>
  );
};

export default SumbitMembersRights;
