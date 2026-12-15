import { Tooltip } from "flowbite-react";
import {
  useGetUserQuery,
  useSearchUsersQuery,
} from "@com.synergy/frontend-backend-dashboard/userApi";
import { useEffect, useState } from "react";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import { IsUpdateSubmitLoadingState } from "../../steps/StepsSubmit";
import { Types } from "mongoose";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import Select, { ActionMeta, StylesConfig } from "react-select";
import makeAnimated from "react-select/animated";
import { li } from "framer-motion/client";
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
import SubmitInvite from "./SubmitInvite";

/* eslint-disable-next-line */
export interface SumbitMembersRightsProps {
  params: { id: string; chatId?: string; vaultId?: string; stepId?: string };
  submit: any;
  updateSubmit(props: any): any;
  isGetSubmitLoading: boolean;
  saveSubmitToggle: boolean;
  isUpdateSubmitMutationLoading: boolean;
  setSaveSubmitToggle: (saveSubmitToggle: boolean) => void;
  editSubmitToggle: boolean;
  setEditSubmitToggle: (editSubmitToggle: boolean) => void;
  isUpdateSubmitLoading: { membersRights?: boolean };
  setIsUpdateSubmitLoading: React.Dispatch<
    React.SetStateAction<{ membersRights?: boolean }>
  >;
  styles?: {
    containerClassName: string;
  };
}

const rulesOption = [
  { value: "read", label: "Lesen" },
  { value: "write", label: "Schreiben" },
  { value: "assignRights", label: "Rechte Zuteilen" },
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

const colourStyles: StylesConfig<any, true> = {
  control: (styles) => ({ ...styles, backgroundColor: "white" }),
  option: (styles, { data, isDisabled, isFocused, isSelected }) => {
    // const color = chroma(data.color);
    return {
      ...styles,
      // backgroundColor: isDisabled
      //   ? undefined
      //   : isSelected
      //     ? data.color
      //     : isFocused
      //       ? color.alpha(0.1).css()
      //       : undefined,
      // color: isDisabled
      //   ? "#ccc"
      //   : isSelected
      //     ? chroma.contrast(color, "white") > 2
      //       ? "white"
      //       : "black"
      //     : data.color,
      // cursor: isDisabled ? "not-allowed" : "default",

      // ":active": {
      //   ...styles[":active"],
      //   backgroundColor: !isDisabled
      //     ? isSelected
      //       ? data.color
      //       : color.alpha(0.3).css()
      //     : undefined,
      // },
    };
  },
  multiValue: (styles, { data }) => {
    // const color = chroma(data.color);
    return {
      ...styles,
      // backgroundColor: color.alpha(0.1).css(),
    };
  },
  multiValueLabel: (styles, { data }) => ({
    ...styles,
    // color: data.color,
  }),
  multiValueRemove: (styles, { data }) => ({
    ...styles,
    // color: data.color,
    // ":hover": {
    //   backgroundColor: data.color,
    //   color: "white",
    // },
  }),
};

/**
 * Name and e-mail of a member, from the member list of the project
 * (…/submits/[id]/members). Someone just picked in the search is not saved
 * yet: only the office can search, so only the office looks them up.
 */
const RenderUser = ({
  userUid,
  submitId,
}: {
  userUid: string;
  submitId: string;
}): JSX.Element => {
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
      <div className="animate-pulse">
        <div className="h-5 bg-gray-300 dark:bg-gray-600 rounded w-40"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <span className="text-red-500 dark:text-red-400">
        Fehler: Unbekanntes Mitglied
      </span>
    );
  }

  const lastSentAt = member?.invitation?.lastSentAt;

  return (
    <span className="text-gray-900 dark:text-gray-300">
      <span className="">
        {user.firstName == null && user.lastName == null ? (
          <span className="italic">Unbekannter Name</span>
        ) : (
          `${user.firstName != null ? `${user.firstName}` : ""}${user.lastName != null ? ` + ${user.lastName}` : ""}`
        )}
      </span>{" "}
      <span className="text-sm text-gray-500 dark:text-gray-400 truncate">
        {user.emailAddress}
      </span>
      {member && !member.hasAccount && (
        <span className="block text-xs text-amber-700 dark:text-amber-400">
          Eingeladen, noch nicht angemeldet
          {lastSentAt
            ? ` (E-Mail vom ${new Date(lastSentAt).toLocaleDateString("de-AT")})`
            : ""}
        </span>
      )}
    </span>
  );
};

export const SumbitMembersRights = (props: SumbitMembersRightsProps) => {
  const {
    params,
    params: { id: submitId, chatId, vaultId, stepId },
    submit,
    isGetSubmitLoading,
    updateSubmit,
    isUpdateSubmitMutationLoading,
    saveSubmitToggle,
    setSaveSubmitToggle,
    editSubmitToggle,
    setEditSubmitToggle,
    isUpdateSubmitLoading,
    setIsUpdateSubmitLoading,
    styles: { containerClassName } = { containerClassName: "" },
  } = props;

  const animatedComponents = makeAnimated();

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
        ? "diesen Chat"
        : "diese Ablage";
  const editMembers = editSubmitToggle && mayManageMembers;
  const editVisibility = editSubmitToggle && mayChangeVisibility;

  // Invitations belong to the project: who has not signed up yet gets
  // "Erneut senden" and "Entfernen" (outside of "Bearbeiten", they act at
  // once).
  const showInvitations = kind === null && mayManageMembers;
  const { data: membersData } = useGetSubmitMembersQuery(submitId, {
    skip: !submitId,
  });
  const isPending = (userUid: unknown) =>
    membersData?.data?.users.some(
      (user) => user._id === String(userUid) && !user.hasAccount
    ) ?? false;

  const [resendInvitation, { isLoading: isResending }] =
    useResendInvitationMutation();
  const [removeInvitation, { isLoading: isRemoving }] =
    useRemoveInvitationMutation();
  const [invitationNotice, setInvitationNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const onResendInvitation = async (userUid: string) => {
    setInvitationNotice(null);
    const result = await resendInvitation({ submitId, userUid });
    setInvitationNotice(
      "error" in result
        ? { ok: false, text: invitationErrorMessage(result.error) }
        : { ok: true, text: result.data?.data?.message ?? "Gesendet." }
    );
  };

  const onRemoveInvitation = async (userUid: string) => {
    const user = membersData?.data?.users.find(
      (entry) => entry._id === userUid
    );
    if (
      !window.confirm(
        `Einladung an ${user?.emailAddress ?? "diese Person"} zurückziehen? Die Person ist dann kein Mitglied mehr.`
      )
    ) {
      return;
    }
    setInvitationNotice(null);
    const result = await removeInvitation({ submitId, userUid });
    setInvitationNotice(
      "error" in result
        ? { ok: false, text: invitationErrorMessage(result.error) }
        : { ok: true, text: result.data?.data?.message ?? "Entfernt." }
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

  useEffect(() => {
    setEditSubmit((prev) => ({
      ...prev,
      visibility: submit?.visibility,
      members: submit?.members,
    }));
  }, [submit]);

  useEffect(() => {
    const handleSaveSubmitToggle = async () => {
      if (saveSubmitToggle && (mayManageMembers || mayChangeVisibility)) {
        // Set the loading state at the beginning in order to make sure we are handling the loading state
        // correctly in SubmitSingle in case other loading states from isUpdateSubmitLoading are false (due to no change)
        setIsUpdateSubmitLoading({
          ...isUpdateSubmitLoading,
          membersRights: true,
        });
        // Only send what this user may change; the rest stays as it is.
        await updateSubmit({
          _id: editSubmit._id,
          submitId: editSubmit.submitId,
          ...(mayChangeVisibility ? { visibility: editSubmit.visibility } : {}),
          ...(mayManageMembers
            ? {
                members: editSubmit.members?.filter(
                  (member: any) => member.userUid !== ("default" as unknown)
                ),
              }
            : {}),
        });
        setIsUpdateSubmitLoading({
          ...isUpdateSubmitLoading,
          membersRights: false,
        });
      } else {
        // This is done in case we do not have any changes and the SubmitSubmit useEffect
        // needs the isUpdateSubmitLoading state to be updated in order to reset the saveSubmitToggle
        // and editSubmitToggle states
        setIsUpdateSubmitLoading({
          ...isUpdateSubmitLoading,
          membersRights: false,
        });
      }
    };

    handleSaveSubmitToggle();
  }, [saveSubmitToggle]);

  // useEffect(() => {
  //   console.log(
  //     "isUpdateSubmitMutationLoadingBeforeIf",
  //     isUpdateSubmitMutationLoading,
  //     isUpdateSubmitLoading
  //   );
  //   if (isUpdateSubmitMutationLoading && !isUpdateSubmitLoading.membersRights) {
  //     console.log("isUpdateSubmitMutationLoading", isUpdateSubmitLoading);
  //     setIsUpdateSubmitLoading({
  //       ...isUpdateSubmitLoading,
  //       membersRights: true,
  //     });
  //     console.log("isUpdateSubmitMutationLoading", isUpdateSubmitLoading);
  //   } else if (
  //     !isUpdateSubmitMutationLoading &&
  //     isUpdateSubmitLoading.membersRights
  //   ) {
  //     console.log(
  //       "isUpdateSubmitMutationLoadingToFalse",
  //       isUpdateSubmitLoading
  //     );
  //     setIsUpdateSubmitLoading({
  //       ...isUpdateSubmitLoading,
  //       membersRights: false,
  //     });
  //   }
  // }, [isUpdateSubmitMutationLoading]);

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
    if (user._id === myId) return name ? `${name} (ich)` : "Ich selbst";
    return name || user.emailAddress || "Unbekannter Name";
  };
  const personNote = (user: SubmitMemberUser) =>
    user.isCustomer ? "Kunde" : !user.hasAccount ? "noch nicht angemeldet" : "";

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

  return (
    <div className={`${containerClassName}`}>
      <div className="flex flex-col gap-1">
        <h4 className="text-lg font-semibold mb-1">Sichtbarkeitsrechte</h4>
        {isGetSubmitLoading ? (
          Array.from({ length: 1 }).map((_, index) => (
            <div
              key={index}
              className="animate-pulse flex gap-2 justify-between"
            >
              <div className="h-14 bg-gray-300 dark:bg-gray-600 rounded-lg w-full"></div>
              <div className="h-14 bg-gray-300 dark:bg-gray-600 rounded-lg w-full"></div>
            </div>
          ))
        ) : kind === null ? (
          <p className="text-sm text-gray-500 dark:text-gray-400 ps-1">
            Nur die Teilnehmer, der Kunde und das Büro sehen dieses Projekt.
          </p>
        ) : (
          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center w-full ps-4 border border-gray-200 rounded-lg dark:border-gray-700">
              <input
                id="visibility-radio-public"
                type="radio"
                value="public"
                name="visibility-radio"
                checked={editSubmit.visibility === "public"}
                disabled={!editVisibility}
                onChange={(e) => {
                  setEditSubmit({
                    ...editSubmit,
                    visibility: e.target.value,
                  });
                }}
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
              />
              <label
                htmlFor="visibility-radio-public"
                className="w-full flex items-center underline decoration-dashed py-4 ms-2 text-sm font-medium text-gray-900 dark:text-gray-300 relative group"
              >
                <Tooltip
                  content={`Alle, die das Projekt sehen dürfen, sehen auch ${partName}.`}
                >
                  <span className="">Alle im Projekt</span>
                </Tooltip>
              </label>
            </div>
            <div className="flex items-center w-full ps-4 border border-gray-200 rounded-lg dark:border-gray-700">
              <input
                id="visibility-radio-private"
                type="radio"
                value="private"
                name="visibility-radio"
                checked={editSubmit.visibility === "private"}
                disabled={!editVisibility}
                onChange={(e) => {
                  setEditSubmit({
                    ...editSubmit,
                    visibility: e.target.value,
                  });
                }}
                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
              />
              <label
                htmlFor="visibility-radio-private"
                className="w-full flex items-center underline decoration-dashed py-4 ms-2 text-sm font-medium text-gray-900 dark:text-gray-300 relative group"
              >
                <Tooltip
                  content={`Nur die unten ausgewählten Mitglieder sehen ${partName}.`}
                >
                  <span className="">Nur Mitglieder</span>
                </Tooltip>
              </label>
            </div>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-col gap-2 xs:gap-1">
        <h4 className="text-lg font-semibold mb-0 xs:mb-1">Mitglieder</h4>
        {!access.isLoading && !isGetSubmitLoading && !mayManageMembers && (
          <p className="text-sm text-gray-500 dark:text-gray-400 ps-1">
            Teilnehmer und Rechte ändert der Admin des Projekts.
          </p>
        )}
        {isGetSubmitLoading ? (
          Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="animate-pulse flex gap-2 justify-between"
            >
              <div className="h-[38px] bg-gray-300 dark:bg-gray-600 rounded-lg w-full"></div>
              <div className="h-[38px] bg-gray-300 dark:bg-gray-600 rounded-lg w-full"></div>
            </div>
          ))
        ) : editSubmit?.members == undefined ||
          editSubmit.members?.length == 0 ? (
          <div className="text-sm text-gray-500 dark:text-gray-400 ps-1">
            Keine Mitglieder
          </div>
        ) : (
          editSubmit.members?.map((member: any) => (
            <div
              className="flex flex-col xs:flex-row items-center justify-between gap-1 xs:gap-2 w-full"
              key={member.userUid}
            >
              <div className="w-full h-full">
                {editMembers ? (
                  <Tooltip
                    trigger="click"
                    style="auto"
                    content={
                      <div className="relative z-[9000]">
                        <div className="flex justify-between items-center mb-2">
                          <h4 className="text-lg font-semibold">
                            {kind ? "Teilnehmer wählen" : "Mitglied suchen"}
                          </h4>
                        </div>
                        {kind ? (
                          <div className="max-w-xs">
                            <ul className="max-h-40 overflow-y-auto">
                              {pickablePeople.length === 0 ? (
                                <li className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">
                                  Alle Teilnehmer des Projekts sind schon dabei.
                                </li>
                              ) : (
                                pickablePeople.map((user) => (
                                  <li key={user._id}>
                                    <button
                                      type="button"
                                      className="px-3 py-2 flex gap-2 w-full rounded-lg justify-between text-left hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                                      onClick={() => {
                                        setEditSubmit({
                                          ...editSubmit,
                                          members: editSubmit.members?.map(
                                            (memberMap: any) =>
                                              memberMap.userUid ===
                                              member.userUid
                                                ? {
                                                    ...memberMap,
                                                    userUid: user._id,
                                                    userAuthId: undefined,
                                                    modifiedAt: new Date(),
                                                  }
                                                : memberMap
                                          ),
                                        });
                                      }}
                                    >
                                      <span className="whitespace-nowrap">
                                        {personName(user)}
                                      </span>
                                      <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                        {personNote(user)}
                                      </span>
                                    </button>
                                  </li>
                                ))
                              )}
                            </ul>
                            <Link
                              href={`/dashboard/submits/${submitId}/members`}
                              className="block mt-2 px-3 text-sm text-synergy-light-blue hover:underline"
                            >
                              Fehlt jemand? Zuerst bei „Mitglieder“ einladen
                            </Link>
                          </div>
                        ) : access.canSearchUsers ? (
                          <>
                            <input
                              type="text"
                              placeholder="Namen eingeben..."
                              className="w-full text-sm mb-2 px-3 py-2 border border-gray-300 rounded-lg dark:border-gray-700 dark:bg-gray-700 dark:text-gray-300 focus:outline-none"
                              onChange={(e) =>
                                debouncedSetSearchUsersInput(e.target.value)
                              }
                            />
                            <ul className="max-h-40 overflow-y-auto">
                              {isSearchUsersFetching ? (
                                Array.from({ length: 3 }).map((_, index) => (
                                  <li key={index} className="animate-pulse">
                                    <div className="py-2 flex gap-2 w-full rounded-lg justify-between">
                                      <div className="h-5 bg-gray-300 dark:bg-gray-600 rounded w-full"></div>
                                      <div className="h-5 bg-gray-300 dark:bg-gray-600 rounded w-1/2"></div>
                                    </div>
                                  </li>
                                ))
                              ) : users?.data.filter(
                                  (user) =>
                                    !editSubmit.members?.some(
                                      (member: any) =>
                                        member.userUid === user._id
                                    )
                                ).length == 0 ? (
                                <div className="text-synergy-dark-grey">
                                  Keine Benutzer gefunden{" "}
                                  {editSubmit.members?.filter(
                                    (member: any) =>
                                      member.userUid !== ("default" as unknown)
                                  ).length > 0 &&
                                    "oder alle sind bereits Mitglied"}
                                </div>
                              ) : (
                                users?.data
                                  .filter(
                                    (user) =>
                                      !editSubmit.members?.some(
                                        (member: any) =>
                                          member.userUid === user._id
                                      )
                                  )
                                  .map((user) => (
                                    <li key={user._id}>
                                      <button
                                        className="px-3 py-2 flex gap-1 w-full rounded-lg justify-between hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer disabled:cursor-not-allowed"
                                        disabled={editSubmit.members?.some(
                                          (memberMap: any) =>
                                            memberMap.userUid === user._id
                                        )}
                                        onClick={() => {
                                          // Check if the user is already in the members array
                                          if (
                                            editSubmit.members?.some(
                                              (memberMap: any) =>
                                                memberMap.userUid === user._id
                                            )
                                          ) {
                                            return;
                                          }

                                          setEditSubmit({
                                            ...editSubmit,
                                            members: editSubmit.members?.map(
                                              (memberMap: any) =>
                                                memberMap.userUid ===
                                                member.userUid
                                                  ? {
                                                      ...member,
                                                      userUid: user._id,
                                                      userAuthId:
                                                        user.createdUserAuthId,
                                                      modifiedAt: new Date(),
                                                    }
                                                  : memberMap
                                            ),
                                          });
                                        }}
                                      >
                                        <span className=" whitespace-nowrap">
                                          {user.firstName == null &&
                                          user.lastName == null ? (
                                            <span className="italic">
                                              Unbekannter Name
                                            </span>
                                          ) : (
                                            `${user.firstName !== null ? `${user.firstName}` : ""}${user.lastName !== null ? ` + ${user.lastName}` : ""}`
                                          )}
                                        </span>
                                        <span className="text-sm w-min text-gray-500 dark:text-gray-400 truncate">
                                          {user.emailAddress}
                                        </span>
                                      </button>
                                    </li>
                                  ))
                              )}
                            </ul>
                          </>
                        ) : (
                          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xs">
                            Benutzer suchen kann nur das Büro.
                          </p>
                        )}
                      </div>
                    }
                  >
                    <div className="w-full h-full border border-gray-200 rounded-lg dark:border-gray-700 relative group">
                      <button
                        disabled={!editSubmitToggle}
                        className="flex items-center w-full py-2 px-3 border-none focus:outline-none dark:bg-gray-700 text-sm text-gray-900 dark:text-gray-300 text-left"
                      >
                        {member.userUid === "default" ? (
                          "Mitglied hinzufügen"
                        ) : (
                          <RenderUser
                            userUid={member.userUid}
                            submitId={submitId}
                          />
                        )}
                      </button>
                    </div>
                  </Tooltip>
                ) : (
                  <div className="w-full h-full border border-gray-200 rounded-lg dark:border-gray-700 flex items-center py-2 px-3 text-sm text-left">
                    {member.userUid === "default" ? (
                      "Mitglied hinzufügen"
                    ) : (
                      <RenderUser
                        userUid={member.userUid}
                        submitId={submitId}
                      />
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center w-full h-full">
                <Select
                  closeMenuOnSelect={false}
                  components={animatedComponents}
                  isMulti
                  isDisabled={!editMembers}
                  value={rightsValue(member.rights)}
                  // defaultValue={editSubmit.members
                  // ?.find((memberMap: any) => memberMap.userUid === member)
                  // ?.rights.map((right: any) => ({
                  //   value: right,
                  //   label: rulesOption.find(
                  //     (option) => option.value === right
                  //   )?.label,
                  // }))}
                  options={rightsOptions}
                  className="w-full !border-gray-200 !rounded-lg h-full"
                  classNames={{
                    control: () =>
                      "!border-gray-200 !rounded-lg !h-full disabled:!bg-white",
                    menu: () => "text-sm !rounded-lg",
                    menuList: () => "!p-2",
                    option: () => "rounded-lg",
                    multiValue: () =>
                      "rounded-lg !bg-gray-100 dark:!bg-gray-600",
                  }}
                  onChange={(value, meta) => {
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
                  }}
                />
                {/* <input
              id="bordered-radio-2"
              type="radio"
              // value=""
              name="bordered-radio"
              className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
            />
            <label
              htmlFor="bordered-radio-2"
              className="w-full flex items-center underline decoration-dashed py-4 ms-2 text-sm font-medium text-gray-900 dark:text-gray-300 relative group"
            >
              <Tooltip content="Diese Option macht das Projekt privat. Das bedeutet, dass nur ausgewählte Mitglieder Zugriff auf das Projekt haben.">
                <span className="">Privat</span>
              </Tooltip>
            </label> */}
              </div>
              {!editSubmitToggle &&
                showInvitations &&
                isPending(member.userUid) && (
                  <div className="flex gap-1 w-full xs:w-auto">
                    <button
                      type="button"
                      disabled={isResending || isRemoving}
                      onClick={() => onResendInvitation(String(member.userUid))}
                      className="whitespace-nowrap px-3 py-2 text-sm rounded-lg bg-gray-200 hover:bg-gray-300 text-black disabled:opacity-50"
                    >
                      Erneut senden
                    </button>
                    <button
                      type="button"
                      disabled={isResending || isRemoving}
                      onClick={() => onRemoveInvitation(String(member.userUid))}
                      className="whitespace-nowrap px-3 py-2 text-sm rounded-lg bg-gray-200 hover:bg-red-600 hover:text-white text-black disabled:opacity-50"
                    >
                      Entfernen
                    </button>
                  </div>
                )}
              {editMembers && (
                <div className="w-full xs:w-auto">
                  <button
                    className="flex items-center justify-center w-8 h-8 rounded-lg bg-gray-200 hover:bg-red-600 text-black hover:text-white"
                    onClick={() => {
                      setEditSubmit({
                        ...editSubmit,
                        members: editSubmit.members?.filter(
                          (memberMap: any) =>
                            memberMap.userUid !== member.userUid
                        ),
                      });
                    }}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      stroke="currentColor"
                      className="w-4 h-4"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        {editMembers &&
          !editSubmit.members?.some(
            (member: any) => member.userUid === "default"
          ) && (
            <button
              className="inline-flex items-center justify-center w-fit gap-1 mt-0 xs:mt-2 px-4 py-2 text-sm font-medium rounded-lg text-gray-100 hover:text-white bg-synergy-light-blue dark:bg-gray-800 dark:hover:bg-gray-700 dark:hover:text-white"
              onClick={addDefaultMember}
            >
              Weiteres Mitglied hinzufügen
            </button>
          )}
        {invitationNotice && (
          <p
            className={`text-sm ps-1 ${
              invitationNotice.ok
                ? "text-green-700 dark:text-green-400"
                : "text-red-600 dark:text-red-400"
            }`}
          >
            {invitationNotice.text}
          </p>
        )}
      </div>
      {showInvitations && (
        <SubmitInvite submitId={submitId} disabled={editSubmitToggle} />
      )}
    </div>
  );
};

export default SumbitMembersRights;
