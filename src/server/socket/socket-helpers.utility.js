import { ZodError } from "zod";
import { ApiError } from "../utils/errors.utility.js";
import { hit } from "../utils/rate-limit.utility.js";

/**
 * Wrap a socket event handler with: payload validation, per-user rate limit,
 * centralised error handling and a consistent ack shape { ok, data | error }.
 * @param {import('socket.io').Socket} socket
 * @param {string} event
 * @param {{ schema?: import('zod').ZodSchema, limit?: [number, number] }} opts limit = [count, windowMs]
 * @param {(payload: any) => Promise<any>} fn
 */
export function on(socket, event, opts, fn) {
  socket.on(event, async (payload, ack) => {
    const reply = typeof ack === "function" ? ack : () => {};
    try {
      const [count, windowMs] = opts.limit || [60, 10_000];
      if (!hit(`sock:${socket.data.userId}:${event}`, count, windowMs)) throw ApiError.tooMany();
      const data = opts.schema ? opts.schema.parse(payload ?? {}) : payload;
      const result = await fn(data);
      reply({ ok: true, data: result ?? null });
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof ZodError
            ? err.issues[0]?.message || "Invalid payload"
            : "Something went wrong";
      const code = err instanceof ApiError ? err.code : err instanceof ZodError ? "VALIDATION" : "INTERNAL";
      if (!(err instanceof ApiError) && !(err instanceof ZodError)) console.error(`[socket] ${event} failed:`, err);
      reply({ ok: false, error: message, code });
      if (code !== "VALIDATION" && typeof ack !== "function") socket.emit("error:event", { event, message, code });
    }
  });
}
