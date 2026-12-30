import AccessRequest from "../db/models/accessRequest";
import Asset from "../db/models/asset";
import Chat from "../db/models/chat";
import Invitation from "../db/models/invitation";
import Message from "../db/models/message";
import Step from "../db/models/step";
import Vault from "../db/models/vault";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/** The content of an Anfrage: nobody could open it any more. */
export const SUBMIT_DELETION: readonly DeletionStep[] = [
  deleteBy(Step),
  deleteBy(Chat),
  deleteBy(Message),
  deleteBy(Vault),
  deleteBy(Asset),
  deleteBy(Invitation),
  // Requests for access to it have nothing left to decide.
  deleteBy(AccessRequest),
];
