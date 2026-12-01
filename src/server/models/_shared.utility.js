import mongoose from "mongoose";

/** Re-use compiled models across hot reloads and between server.js and Next bundles. */
export function getModel(name, schema) {
  return mongoose.models[name] || mongoose.model(name, schema);
}

export const PRIVACY_LEVELS = ["everyone", "contacts", "nobody"];
export const { Schema } = mongoose;
export const ObjectId = mongoose.Schema.Types.ObjectId;
