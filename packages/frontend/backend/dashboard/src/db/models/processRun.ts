import { Schema, Types } from "mongoose";
import type { Block } from "../../processes/blocks";
import {
  CARD_STATES,
  type CardState,
  RUN_STATES,
  type RunFacts,
  type RunState,
  type RunWait,
} from "../../processes/run";
import type { Act } from "../../processes/acts";
import { defineModel } from "../utils/defineModel";

/** What the assistant may not do by itself and the office decides. */
export interface ProcessCard {
  id: string;
  blockId: string;
  act: Act;
  /** In one sentence, by the assistant. */
  why: string;
  state: CardState;
  /** What became of it. */
  text: string;
  at: Date;
  byUserId: Types.ObjectId | null;
  decidedAt: Date | null;
}

/**
 * One „Ablauf“ on its way through a project. Everything that is needed to go
 * on stands here, with the version it began with: a restart loses nothing.
 * What it did, block by block, is ProcessStep.
 *
 * Two indexes keep it from running twice: one per occasion, and one for what
 * is going on in the same project right now.
 */
export interface ProcessRunInterface {
  _id: Types.ObjectId;
  tenantId: string;
  processId: string;
  name: string;
  version: number;
  blocks: Block[];
  /** What set it off, e.g. „offerSent:<id>“. */
  occasion: string;
  /** „<process>:<project>“ while it is going on, else missing. */
  liveKey?: string;
  /** Null: about the company, not about one Anfrage. */
  submitId: Types.ObjectId | null;
  /** Who pressed the button; null: it began by itself. */
  startedBy: Types.ObjectId | null;
  /** Rules and processes that led here, the first one first. */
  chain: string[];
  state: RunState;
  /** The block it is at; null at the end. */
  blockId: string | null;
  wait: RunWait | null;
  /** When the hourly run has to look; null: only an event or a person. */
  dueAt: Date | null;
  /** Somebody is at it until then. */
  busyUntil: Date | null;
  lease: string;
  facts: RunFacts;
  cards: ProcessCard[];
  /** What the assistant has cost here, in tenths of a cent. */
  cost: number;
  /** Began when the project was closed already, so that does not end it. */
  isAfterClosing: boolean;
  /** Why it stands still or has ended. */
  note: string;
  startedAt: Date;
  endedAt: Date | null;
}

const person = { type: Schema.Types.ObjectId, ref: "User", default: null };

const ProcessRunSchema = new Schema<ProcessRunInterface>(
  {
    processId: { type: String, required: true },
    name: { type: String, required: true },
    version: { type: Number, required: true },
    blocks: { type: [Schema.Types.Mixed], required: true } as never,
    occasion: { type: String, required: true },
    liveKey: { type: String },
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
    startedBy: person,
    chain: { type: [String], default: [] },
    state: { type: String, enum: Object.keys(RUN_STATES), required: true },
    blockId: { type: String, default: null },
    wait: { type: Schema.Types.Mixed, default: null },
    dueAt: { type: Date, default: null },
    busyUntil: { type: Date, default: null },
    lease: { type: String, default: "" },
    facts: { type: Schema.Types.Mixed, required: true },
    cards: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            blockId: { type: String, required: true },
            act: { type: Schema.Types.Mixed, required: true },
            why: { type: String, default: "" },
            state: {
              type: String,
              enum: Object.keys(CARD_STATES),
              required: true,
            },
            text: { type: String, default: "" },
            at: { type: Date, required: true },
            byUserId: person,
            decidedAt: { type: Date, default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    cost: { type: Number, default: 0 },
    isAfterClosing: { type: Boolean, default: false },
    note: { type: String, default: "" },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
  },
  { minimize: false }
);

ProcessRunSchema.index(
  { tenantId: 1, processId: 1, occasion: 1 },
  { unique: true }
);
ProcessRunSchema.index(
  { tenantId: 1, liveKey: 1 },
  { unique: true, partialFilterExpression: { liveKey: { $gt: "" } } }
);
ProcessRunSchema.index({ tenantId: 1, state: 1, dueAt: 1 });
ProcessRunSchema.index({ tenantId: 1, startedAt: -1 });
ProcessRunSchema.index({ submitId: 1, startedAt: -1 });
// Half a year after it has ended; what is going on has no end yet.
ProcessRunSchema.index(
  { endedAt: 1 },
  { expireAfterSeconds: 180 * 24 * 60 * 60 }
);

export default defineModel<ProcessRunInterface>(
  "ProcessRun",
  "company",
  ProcessRunSchema,
  "processRuns"
);
