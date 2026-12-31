import mongoose from "mongoose";
import { defineModel } from "../utils/defineModel";

const ItemSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  description: String,
});

export default defineModel("Item", "company", ItemSchema);
