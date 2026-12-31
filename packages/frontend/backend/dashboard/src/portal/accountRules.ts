/**
 * „Konto löschen“ — pure: whether somebody may go, and what they are told
 * before. The work is in api/dashboard/_accountDeletion.ts.
 */

/** Instead of a name, wherever something of somebody who is gone stays. */
export const DELETED_ACCOUNT = "Gelöschtes Konto";

export interface AccountCompany {
  id: string;
  name: string;
  /** Nobody else could look after the company. */
  isLastAdmin: boolean;
  /** Its admins asked for it to be deleted. */
  isClosing: boolean;
}

export interface AccountPage {
  emailAddress: string;
  companies: AccountCompany[];
  /** So many projects lose them as a participant. */
  projects: number;
}

/** Companies they have to hand over or close first. */
export const needsSuccessor = (
  companies: readonly AccountCompany[]
): AccountCompany[] =>
  companies.filter(({ isLastAdmin, isClosing }) => isLastAdmin && !isClosing);
