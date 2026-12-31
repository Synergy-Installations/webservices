/** „Personen“ in the settings: who can be invited as what. Pure. */
import {
  RIGHTS_TEMPLATES,
  type RightsTemplateKey,
} from "../auth/rightsTemplates";
import { normalizeEmailAddress } from "../auth/emailAddress";
import { isDocumentId, isObject, readText } from "../platform/inputs";

export interface CompanyPerson {
  _id: string;
  firstName: string | null;
  lastName: string | null;
  emailAddress: string;
  accessRights: string[];
  montageTeamId: string | null;
  /** False: invited, but has never signed in. */
  hasAccount: boolean;
}

export interface PersonInvitation {
  emailAddress: string;
  firstName: string | null;
  lastName: string | null;
  template: RightsTemplateKey;
  accessRights: string[];
  montageTeamId: string | null;
}

export type PersonErrors = Partial<
  Record<
    "emailAddress" | "firstName" | "lastName" | "template" | "montageTeamId",
    string
  >
>;

const MAX_NAME_LENGTH = 80;

/** The checked invitation, or a German sentence for each wrong field. */
export function parsePersonInvitation(
  body: unknown,
  /** At SYNERGIE only somebody with a right or a team belongs to it. */
  isOperator: boolean
): { value: PersonInvitation } | { errors: PersonErrors } {
  const input = isObject(body) ? body : {};
  const errors: PersonErrors = {};

  const emailAddress = normalizeEmailAddress(input.emailAddress);
  if (!emailAddress) {
    errors.emailAddress = "Das ist keine richtige E-Mail-Adresse.";
  }
  const readName = (field: "firstName" | "lastName"): string | null => {
    const name = readText(input[field]).replace(/\s+/g, " ");
    if (name.length > MAX_NAME_LENGTH) {
      errors[field] = `Bitte höchstens ${MAX_NAME_LENGTH} Zeichen.`;
    }
    return name || null;
  };
  const firstName = readName("firstName");
  const lastName = readName("lastName");

  const typed = readText(input.template);
  const isKnown = Object.prototype.hasOwnProperty.call(RIGHTS_TEMPLATES, typed);
  const template = typed as RightsTemplateKey;
  if (!isKnown) {
    errors.template = "Bitte wählen, was die Person tun darf.";
  } else if (isOperator && template === "subcontractor") {
    errors.template =
      "Eine Subfirma laden Sie direkt im Projekt unter „Personen“ ein.";
  }

  const team = input.montageTeamId || null;
  if (team !== null && !isDocumentId(team)) {
    errors.montageTeamId = "Dieses Team gibt es nicht mehr.";
  } else if (isOperator && template === "installer" && !team) {
    errors.montageTeamId = "Bitte das Team wählen.";
  }

  return Object.keys(errors).length || !emailAddress
    ? { errors }
    : {
        value: {
          emailAddress,
          firstName,
          lastName,
          template,
          accessRights: [...RIGHTS_TEMPLATES[template].rights],
          montageTeamId: team as string | null,
        },
      };
}
