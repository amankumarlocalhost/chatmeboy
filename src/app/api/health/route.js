import mongoose from "mongoose";
import { ok, route } from "@/server/utils/api.utility";
import { getIO } from "@/server/socket/emitter.utility";

export const GET = route(async () =>
  ok({ db: mongoose.connection.readyState === 1 ? "up" : "down", socket: getIO() ? "up" : "down", time: new Date().toISOString() })
);
