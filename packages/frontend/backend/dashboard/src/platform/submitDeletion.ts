/**
 * What goes with an Anfrage when it is deleted. Every area keeps its own list
 * in `<area>/submitDeletion.ts`: a new collection with a `submitId` is added
 * there, not here. A test finds collections that are missing.
 */
import { ADVISER_DELETION } from "../adviser/submitDeletion";
import { ASSISTANT_DELETION } from "../assistant/submitDeletion";
import { BUILDER_DELETION } from "../builder/submitDeletion";
import { CALENDAR_DELETION } from "../calendar/submitDeletion";
import { CLOSING_DELETION } from "../closing/submitDeletion";
import { DAILY_DELETION } from "../daily/submitDeletion";
import { DOCUMENT_DELETION } from "../documents/submitDeletion";
import { MATERIAL_DELETION } from "../material/submitDeletion";
import { MESSAGE_DELETION } from "../messages/submitDeletion";
import { OFFER_DELETION } from "../offers/submitDeletion";
import { ORDER_DELETION } from "../orders/submitDeletion";
import { PORTAL_DELETION } from "../portal/submitDeletion";
import { PROCESS_DELETION } from "../processes/submitDeletion";
import { REQUEST_DELETION } from "../requests/submitDeletion";
import { FILE_DELETION } from "../storage/submitDeletion";
import { SUBMIT_DELETION } from "../submits/submitDeletion";
import type { DeletionStep } from "./deletionStep";

export const SUBMIT_DELETION_STEPS: readonly DeletionStep[] = [
  ...SUBMIT_DELETION,
  ...OFFER_DELETION,
  ...MATERIAL_DELETION,
  ...ORDER_DELETION,
  ...DOCUMENT_DELETION,
  ...CALENDAR_DELETION,
  ...MESSAGE_DELETION,
  ...CLOSING_DELETION,
  ...ADVISER_DELETION,
  ...ASSISTANT_DELETION,
  ...BUILDER_DELETION,
  ...PORTAL_DELETION,
  ...DAILY_DELETION,
  ...REQUEST_DELETION,
  ...PROCESS_DELETION,
  ...FILE_DELETION,
];
