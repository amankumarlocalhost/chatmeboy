import mongoose from "mongoose";
import { config } from "../config.utility.js";

/** One cached connection per process, shared by API routes and Socket.IO. */
const g = globalThis;
const cache = g.__cwMongo ?? (g.__cwMongo = { conn: null, promise: null });

mongoose.set("strictQuery", true);

/**
 * @param {string} [uri] override (used by tests)
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDB(uri) {
  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn;
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri ?? config.mongoUri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10000, autoIndex: true })
      .catch((err) => {
        cache.promise = null;
        console.error("[db] MongoDB connection failed:", err.message);
        throw err;
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

/**
 * Bring indexes in line with the schemas (e.g. phone/email changed from
 * "required unique" to "unique when present"). Drops indexes that no longer
 * exist in the schema and builds new ones. Safe to run on every boot.
 */
export async function syncIndexes() {
  const { User, Admin } = await import("../models/index.model.js");
  await Promise.all([User.syncIndexes(), Admin.syncIndexes()]);
}

export async function disconnectDB() {
  await mongoose.disconnect();
  cache.conn = null;
  cache.promise = null;
}
