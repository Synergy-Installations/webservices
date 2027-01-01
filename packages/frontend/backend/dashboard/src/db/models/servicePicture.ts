import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * „So sieht ein gutes Foto aus“: an example for a requirement of a service
 * (services/definition.ts). It stays when a requirement goes, because an
 * older version of the settings may still show it.
 */
export interface ServicePictureInterface {
  _id: Types.ObjectId;
  tenantId: string;
  file: {
    name: string;
    type: string;
    /** Only read when asked for by name („+file.bytes“). */
    bytes: Buffer;
  };
  createdAt: Date;
}

const ServicePictureSchema = new Schema<ServicePictureInterface>({
  file: {
    type: new Schema(
      {
        name: { type: String, required: true, maxlength: 200 },
        type: { type: String, required: true },
        bytes: { type: Buffer, required: true, select: false },
      },
      { _id: false }
    ),
    required: true,
  },
  createdAt: { type: Date, default: Date.now, required: true },
});

ServicePictureSchema.index({ tenantId: 1, createdAt: -1 });

export default defineModel<ServicePictureInterface>(
  "ServicePicture",
  "company",
  ServicePictureSchema,
  "servicePictures"
);
