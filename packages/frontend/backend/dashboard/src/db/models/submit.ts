import mongoose, { Schema, Document } from "mongoose";
import { defineModel } from "../utils/defineModel";
import { KEEP_RULES, type KeepRule } from "../../assistant/keeping";
import { MembersRights } from "@com.synergy/frontend-backend-dashboard/membersTypes";
import {
  MANUAL_SUBMIT_SOURCES,
  ManualSubmitEntry,
} from "../../submits/manualSubmit";
import type { QuestionnaireRef } from "../../submits/newSubmit";
import { SUBMIT_SOURCES, SubmitSource } from "../../submits/submitSources";
import type { SubmitService } from "../../services/ofProject";

interface Option {
  text: string;
  type: string;
  uid: string;
  title: string;
  disabled: boolean;
  span: number;
  description: string;
  addQuestion?: string;
  addForm?: string;
  icon?: {
    src: string;
    alt: string;
  };
}

interface Message {
  text: string;
  type: string;
  requiredMessage?: string;
  successMessage?: string;
  checkPreviousFormsMessage?: string;
  errorMessage?: string;
  loadingMessage?: string;
}

interface ExtractionMetadata {
  source?: string;
  confidence?: number;
  tier?: string;
  sourceQuote?: string | null;
  sourcePage?: number | null;
  fieldKey?: string;
  documentName?: string;
  fileUid?: string;
  label?: string;
  userModified?: boolean;
  userReviewed?: boolean;
}

export interface Form {
  order: number;
  uid: string;
  type: string;
  multiple?: boolean;
  required: boolean;
  defaultVisible: boolean;
  title: string;
  description: string;
  from: string[];
  localStorage?: boolean;
  span: number;
  message: Message;
  options?: Record<string, Option>;
  extraction?: ExtractionMetadata | null;
  selected?: {
    questionTitle: string;
    selectedOptions?: string[];
    selectedOptionsUid?: string[];
    selectedValue?: number;
    inputValue?: string;
    rangeValue?: number;
    selectedFiles?: any[];
    scheduledEvent?: {
      event: { uri: string };
      invitee: { uri: string };
    };
  };
}

export interface QuestionElement {
  title: string;
  description: string;
  from: string[];
  uid: string;
  version: string;
  form: Record<string, Form>;
}

export interface SubmitStatusInterface {
  code: string;
  message: string;
  color: string;
}

export interface AssetInterface {
  name: string;
  size: number;
  type: string;
  filePath: string;
  status: string;
  createdAt: Date;
}

export interface GetSubmitsInterface {
  success: boolean;
  data: SubmitInterface[];
}

export interface GetSubmitInterface {
  success: boolean;
  data: SubmitInterface & {
    company?: ProjectCompanyView;
    /** Belongs to the company that is the customer, and counts as them. */
    isForCustomer?: true;
  };
}

/** Whose project it is, for the pages of the project. */
export interface ProjectCompanyView {
  id: string;
  name: string;
  /** How to reach its office; null for SYNERGIE, which stands in the page. */
  contact: { name: string; phone: string; email: string } | null;
}

export interface SubmitInterface extends Document<string> {
  title: string;
  data: Record<string, QuestionElement>;
  /**
   * The customer's address; with it they see the Anfrage after logging in.
   * Always set by the funnel; an Anfrage entered by hand may have none.
   */
  emailAddress?: string;
  /**
   * What the office typed for an Anfrage entered by hand (WhatsApp, e-mail,
   * in person); missing for funnel Anfragen. See submits/manualSubmit.ts.
   */
  manual?: ManualSubmitEntry | null;
  /**
   * Where the Anfrage came from (Funnel, PV-Konfigurator, entered by hand).
   * Missing on old Anfragen: read it with submitSourceOf.
   */
  source?: SubmitSource;
  /** The own questionnaire and its version, if it came from one. */
  questionnaire?: QuestionnaireRef | null;
  /**
   * „Leistungen“ it is about, with their names as they were then. Missing:
   * nobody has chosen any, see services/ofProject.ts.
   */
  services?: SubmitService[];
  createdAt: Date;
  assets?: AssetInterface[];
  status: SubmitStatusInterface;
  /**
   * The step the Anfrage is at right now; its title is the status of the
   * Anfrage (see getSubmitStatusView in the dashboard UI). `status` above is
   * the old free-text status: still stored on old Anfragen, but no longer
   * written or shown.
   */
  currentStepId?: mongoose.Types.ObjectId | null;
  visibility: string;
  members?: MembersRights[];
  /**
   * The sample project of a new company (portal/sampleProject.ts): invented
   * data, counts nowhere and never sends mails.
   */
  isSample?: boolean;
  /** „Kontakte“: whose Anfrage it is (daily/contactStore.ts). */
  contactId?: mongoose.Types.ObjectId | null;
  /** The import that created it (dataImport/); it is no news then. */
  importId?: mongoose.Types.ObjectId;
  /** „Suche“: missing while something in it is not found yet. */
  searchIndexedAt?: Date | null;
  /**
   * How long conversations with the assistant about it are kept, if not as
   * the company says (assistant/keeping.ts).
   */
  assistantKeep?: KeepRule | null;
  /**
   * Files of the questionnaire that stay as long as the Anfrage does, because
   * the visitor was told so (storage/uploadNotice.ts). Only the server writes
   * it, when the Anfrage arrives.
   */
  keptUploads?: string[];
}

const OptionSchema = new Schema<Option>({
  text: { type: String, required: true },
  type: { type: String, required: true },
  uid: { type: String, required: true },
  title: { type: String, required: true },
  disabled: { type: Boolean, required: true },
  span: { type: Number, required: true },
  description: { type: String, required: true },
  addQuestion: { type: String },
  addForm: { type: String },
  icon: {
    src: { type: String },
    alt: { type: String },
  },
});

const MessageSchema = new Schema<Message>({
  text: { type: String, required: true },
  type: { type: String, required: true },
  requiredMessage: { type: String },
  successMessage: { type: String },
  checkPreviousFormsMessage: { type: String },
  errorMessage: { type: String },
  loadingMessage: { type: String },
});

const FormSchema = new Schema<Form>({
  order: { type: Number, required: true },
  uid: { type: String, required: true },
  type: { type: String, required: true },
  multiple: { type: Boolean },
  required: { type: Boolean, required: true },
  defaultVisible: { type: Boolean, required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  from: { type: [String], required: true },
  localStorage: { type: Boolean },
  span: { type: Number, required: true },
  message: { type: MessageSchema, required: true },
  options: { type: Map, of: OptionSchema },
  extraction: { type: Schema.Types.Mixed },
  selected: {
    questionTitle: { type: String },
    selectedOptions: { type: [String] },
    selectedOptionsUid: { type: [String] },
    selectedValue: { type: Number },
    inputValue: { type: String },
    rangeValue: { type: Number },
    selectedFiles: { type: [Schema.Types.Mixed] },
    scheduledEvent: {
      event: { uri: { type: String } },
      invitee: { uri: { type: String } },
    },
  },
});

const QuestionElementSchema = new Schema<QuestionElement>({
  title: { type: String, required: true },
  description: { type: String, required: true },
  from: { type: [String], required: true },
  uid: { type: String, required: true },
  version: { type: String, required: true },
  form: { type: Map, of: FormSchema, required: true },
});

const anySchema = new Schema<any>({});

const SubmitStatusSchema = new Schema<SubmitStatusInterface>({
  code: { type: String, required: true },
  message: { type: String, required: true },
  color: { type: String, required: true },
});

const ManualEntrySchema = new Schema<ManualSubmitEntry>(
  {
    firstName: { type: String, default: "" },
    lastName: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    services: { type: [String], default: [] },
    note: { type: String, default: "" },
    source: { type: String, enum: MANUAL_SUBMIT_SOURCES, required: true },
    createdBy: {
      userId: { type: String, default: "" },
      dbUserId: { type: String, default: "" },
      name: { type: String, default: "" },
    },
  },
  { _id: false }
);

const QuestionnaireRefSchema = new Schema<QuestionnaireRef>(
  {
    id: { type: String, required: true },
    version: { type: Number, required: true },
    name: { type: String, default: "" },
    visit: { type: String, default: "" },
  },
  { _id: false }
);

const SubmitServiceSchema = new Schema<SubmitService>(
  {
    key: { type: String, required: true },
    name: { type: String, default: "" },
  },
  { _id: false }
);

/** Leaves the sample project out: for everything that counts or reminds. */
export const NOT_SAMPLE = { isSample: { $ne: true } } as const;

const SubmitSchema = new Schema<SubmitInterface>({
  title: { type: String, required: false },
  data: { type: Map, of: Schema.Types.Mixed, required: true },
  // Required for funnel Anfragen by their route (POST /api/dashboard/submits).
  emailAddress: { type: String, required: false },
  manual: { type: ManualEntrySchema, required: false },
  source: { type: String, enum: SUBMIT_SOURCES, required: false },
  questionnaire: { type: QuestionnaireRefSchema, required: false },
  services: {
    type: [SubmitServiceSchema],
    required: false,
    default: undefined,
  },
  status: { type: SubmitStatusSchema, required: false },
  currentStepId: {
    type: Schema.Types.ObjectId,
    ref: "Step",
    required: false,
    default: null,
  },
  assets: { type: Array<AssetInterface>, required: false },
  createdAt: { type: Date, default: Date.now, required: true },
  visibility: { type: String, required: false, default: "private" },
  members: { type: Array<MembersRights>, required: false },
  isSample: { type: Boolean, required: false },
  contactId: { type: Schema.Types.ObjectId, required: false },
  importId: { type: Schema.Types.ObjectId, required: false },
  searchIndexedAt: { type: Date, required: false },
  assistantKeep: {
    type: String,
    enum: [...KEEP_RULES, null],
    required: false,
  },
  // Only for the nightly clean-up; no page needs it.
  keptUploads: { type: [String], default: undefined, select: false },
});

// The list of a company, and what a person takes part in anywhere.
SubmitSchema.index({ tenantId: 1, createdAt: -1 });
SubmitSchema.index({ "members.userAuthId": 1 });
SubmitSchema.index({ "members.userUid": 1 });
SubmitSchema.index({ emailAddress: 1 });
// At most one sample project per company.
SubmitSchema.index(
  { tenantId: 1, isSample: 1 },
  { unique: true, partialFilterExpression: { isSample: true } }
);
SubmitSchema.index({ tenantId: 1, contactId: 1 });
// Whether a service may be deleted.
SubmitSchema.index({ tenantId: 1, "services.key": 1 });
SubmitSchema.index({ tenantId: 1, searchIndexedAt: 1, createdAt: -1 });

export default defineModel<SubmitInterface>("Submit", "company", SubmitSchema);
