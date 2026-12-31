import { randomBytes } from "node:crypto";
import { Schema, Types } from "mongoose";
import {
  COMPANY_KINDS,
  COMPANY_STATES,
  type CompanyKind,
  type CompanyState,
} from "../../platform/companyRules";
import {
  type CompanySignIn,
  NEWCOMER_ROLES,
  SIGN_IN_PROVIDERS,
} from "../../portal/signInRules";
import { defineModel } from "../utils/defineModel";

export const DOMAIN_PURPOSES = ["dashboard", "website"] as const;
export type DomainPurpose = (typeof DOMAIN_PURPOSES)[number];

/** Only an "active" domain leads to the company. */
export const DOMAIN_STATES = ["pending", "active"] as const;
export type DomainState = (typeof DOMAIN_STATES)[number];

export interface CompanyDomain {
  /** „kunden.example.com“, in lower case, without port. */
  host: string;
  purpose: DomainPurpose;
  state: DomainState;
}

/** An admin wants the company closed for good (companies/closing.ts). */
export interface StoredClosing {
  askedAt: Date;
  /** Mongo `User._id`. */
  askedBy: Types.ObjectId;
  reason: string;
  /** Until then they can think again; from then on the operator deletes. */
  deleteFrom: Date;
}

/** The operator deleted it (companies/deletion.ts); the name stays. */
export interface StoredDeletion {
  startedAt: Date;
  /** Null as long as pieces of it are left. */
  finishedAt: Date | null;
  /** „YYYY-MM-DD“: until then its invoices are kept. Null: nothing is. */
  keptUntil: string | null;
  /** When the storage was empty. */
  filesGoneAt: Date | null;
}

/**
 * A company with its own area. The operator exists without a document
 * (`OPERATOR_COMPANY` in platform/companyRules.ts); one with the `_id`
 * „synergie“ only changes its name and look.
 *
 * Not to be mixed up with `CompanySettings`: that is the letterhead, one per
 * company.
 */
export interface CompanyInterface {
  _id: string;
  name: string;
  kind: CompanyKind;
  state: CompanyState;
  /** `<slug>.synergie.cc`; the operator has none. */
  slug?: string;
  /** Slugs from before that still lead here for a while. */
  formerSlugs?: { slug: string; until: Date }[];
  domains: CompanyDomain[];
  look: { logo: string; color: string; accentColor: string };
  /**
   * The picture behind `look.logo`, which is its name. Only read when asked
   * for by name („+logoFile“): it would be in every request otherwise.
   */
  logoFile?: { type: string; bytes: Buffer } | null;
  /** When somebody of the company last worked here, to the hour. */
  lastActiveAt?: Date | null;
  /** Set up by `createdBy` for themselves, not by the operator. */
  signedUp?: boolean;
  /** Signed up; read-only until the operator lets it in. */
  awaitsRelease?: boolean;
  /**
   * The organization at Clerk, only there with „Anmelden mit dem
   * Firmenkonto“ (portal/signInStore.ts). It holds the connection and who
   * came through it; rights stay in `CompanyMember`.
   */
  clerkOrganizationId?: string | null;
  signIn?: CompanySignIn | null;
  closing?: StoredClosing | null;
  deletion?: StoredDeletion | null;
  /** Mongo `User._id`. */
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Text, but written like the ids of other documents (24 hex digits), so that
 * the Änderungsprotokoll can name a company. Part of file paths and other ids.
 */
export const newCompanyId = (): string => randomBytes(12).toString("hex");

const color = {
  type: String,
  default: "",
  match: /^(#[0-9a-fA-F]{6})?$/,
};

const CompanySchema = new Schema<CompanyInterface>(
  {
    _id: { type: String, default: newCompanyId, match: /^[A-Za-z0-9]{1,64}$/ },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: COMPANY_KINDS, required: true },
    state: { type: String, enum: COMPANY_STATES, default: "active" },
    slug: { type: String, required: false, lowercase: true },
    formerSlugs: {
      type: [
        new Schema(
          {
            slug: { type: String, required: true, lowercase: true },
            until: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    domains: {
      type: [
        new Schema<CompanyDomain>(
          {
            host: { type: String, required: true, lowercase: true },
            purpose: { type: String, enum: DOMAIN_PURPOSES, required: true },
            state: { type: String, enum: DOMAIN_STATES, default: "pending" },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    look: {
      type: new Schema(
        {
          logo: { type: String, default: "", maxlength: 500 },
          color,
          accentColor: color,
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    logoFile: {
      type: new Schema(
        {
          type: { type: String, required: true },
          bytes: { type: Buffer, required: true },
        },
        { _id: false }
      ),
      default: undefined,
      select: false,
    },
    lastActiveAt: { type: Date, default: null },
    signedUp: { type: Boolean, required: false },
    awaitsRelease: { type: Boolean, required: false },
    clerkOrganizationId: { type: String, required: false },
    signIn: {
      type: new Schema<CompanySignIn>(
        {
          domain: { type: String, required: true, lowercase: true },
          token: { type: String, required: true },
          provenAt: { type: Date, default: null },
          provider: {
            type: String,
            enum: [...Object.keys(SIGN_IN_PROVIDERS), null],
            default: null,
          },
          connectionId: { type: String, default: null },
          acsUrl: { type: String, default: "" },
          entityId: { type: String, default: "" },
          metadataUrl: { type: String, default: "", maxlength: 1_000 },
          hasMetadata: { type: Boolean, default: false },
          isActive: { type: Boolean, default: false },
          role: { type: String, enum: NEWCOMER_ROLES, default: "installer" },
          only: { type: Boolean, default: false },
          emergencyIds: { type: [Schema.Types.ObjectId], default: [] },
        },
        { _id: false }
      ),
      required: false,
    },
    closing: {
      type: new Schema<StoredClosing>(
        {
          askedAt: { type: Date, required: true },
          askedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
          reason: { type: String, default: "", maxlength: 1_000 },
          deleteFrom: { type: Date, required: true },
        },
        { _id: false }
      ),
      required: false,
    },
    deletion: {
      type: new Schema<StoredDeletion>(
        {
          startedAt: { type: Date, required: true },
          finishedAt: { type: Date, default: null },
          keptUntil: { type: String, default: null },
          filesGoneAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      required: false,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// Two companies never share an address.
CompanySchema.index(
  { slug: 1 },
  { unique: true, partialFilterExpression: { slug: { $type: "string" } } }
);
CompanySchema.index({ "formerSlugs.slug": 1 });
CompanySchema.index(
  { "domains.host": 1 },
  {
    unique: true,
    partialFilterExpression: { "domains.host": { $type: "string" } },
  }
);

CompanySchema.index(
  { clerkOrganizationId: 1 },
  {
    unique: true,
    partialFilterExpression: { clerkOrganizationId: { $type: "string" } },
  }
);
// Whoever proved a domain has it alone; typing one keeps nobody away.
CompanySchema.index(
  { "signIn.domain": 1 },
  {
    unique: true,
    partialFilterExpression: { "signIn.provenAt": { $type: "date" } },
  }
);

export default defineModel<CompanyInterface>(
  "Company",
  "everyone",
  CompanySchema,
  "companies"
);
