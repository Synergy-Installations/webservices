import { readRequest, type StoredRequest } from "../request";

/** A request as it is stored, open and asked for today. */
export const asked = (more: Partial<StoredRequest> = {}): StoredRequest => ({
  ...readRequest({ title: "Foto vom Zählerkasten" }),
  _id: "request",
  submitId: "project",
  state: "open",
  reason: "",
  answer: null,
  drafts: [],
  history: [],
  createdByUserId: "office",
  createdAt: new Date("2027-01-12T08:00:00Z"),
  askedOn: "2027-01-12",
  reminders: 0,
  remindedOn: null,
  gaveUpOn: null,
  overdueFor: null,
  revision: 0,
  ...more,
});
