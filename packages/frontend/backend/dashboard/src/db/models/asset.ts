import mongoose, { Document } from "mongoose";
import { defineModel } from "../utils/defineModel";
// import User from "@com.synergy/frontend-backend-dashboard/user";
import Submit from "./submit";
import { AssetInterface as SingleAssetInterface } from "./step";
import "./user"; // registers "User" for populate()

export interface GetAssetsInterface {
  success: boolean;
  data: {
    submit: {
      emailAddress: string;
    };
    assets: AssetPopulatedUser[];
  };
}

interface AssetPopulatedUser extends Document<string> {
  createdByUserId: {
    firstName: string;
    lastName: string;
    emailAddress: string;
  };
  submitId: mongoose.Types.ObjectId;
  description?: string;
  asset: SingleAssetInterface;
  createdAt: Date;
}

export interface AssetInterface extends Document<string> {
  createdByUserId: mongoose.Types.ObjectId;
  submitId: mongoose.Types.ObjectId;
  description?: string;
  asset: SingleAssetInterface;
  stepId?: mongoose.Types.ObjectId;
  vaultId: mongoose.Types.ObjectId;
  /** Came as the answer to this „Anforderung“ and goes if it is replaced. */
  requestId?: mongoose.Types.ObjectId;
}

const AssetSchema = new mongoose.Schema<AssetInterface>({
  createdByUserId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "User",
  },
  submitId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Submit",
  },
  description: { type: String, required: false },
  asset: { type: Object, required: true },
  stepId: {
    type: mongoose.Schema.Types.ObjectId,
    required: false,
    ref: "Step",
  },
  vaultId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Chat",
  },
  requestId: {
    type: mongoose.Schema.Types.ObjectId,
    required: false,
    ref: "ProjectRequest",
  },
});

AssetSchema.index({ submitId: 1 });
AssetSchema.index({ vaultId: 1, createdAt: 1 });

export default defineModel("Asset", "company", AssetSchema);
