/**
 * ChatWave custom server: one persistent Node.js process that serves the
 * Next.js app (pages + API route handlers) and the Socket.IO server on the
 * same HTTP port. Requires a host that supports long-lived WebSocket
 * connections (VPS, Railway, Render, Fly.io…), not serverless functions.
 */
import { createServer } from "http";
import nextEnv from "@next/env";
import next from "next";

const dev = process.env.NODE_ENV !== "production";
nextEnv.loadEnvConfig(process.cwd(), dev);

const port = Number(process.env.PORT) || 3000;
const hostname = process.env.HOSTNAME || "0.0.0.0";

// Imported after env is loaded.
const { connectDB, syncIndexes } = await import("./src/server/database/db.utility.js");
const { initSocketServer } = await import("./src/server/socket/socket-server.utility.js");
const { cleanupExpiredStatuses } = await import("./src/server/services/status.service.js");

for (const key of ["MONGODB_URI", "JWT_ACCESS_SECRET", "ADMIN_JWT_SECRET"]) {
  if (!process.env[key]) {
    console.error(`\n[config] Missing ${key}. Copy .env.example to .env and fill it in.\n`);
    process.exit(1);
  }
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

await app.prepare();
try {
  await connectDB();
  await syncIndexes();
  console.log("[db] MongoDB connected");
} catch (err) {
  console.error("[db] Could not connect to MongoDB:", err.message);
  process.exit(1);
}

const httpServer = createServer((req, res) => handle(req, res));
const io = await initSocketServer(httpServer, { redisUrl: process.env.REDIS_URL || undefined });

// Remove expired statuses (and their Cloudinary media) every 10 minutes.
const cleanup = setInterval(() => {
  cleanupExpiredStatuses()
    .then((n) => n && console.log(`[status] cleaned up ${n} expired statuses`))
    .catch((e) => console.error("[status] cleanup failed:", e.message));
}, 10 * 60_000);
cleanup.unref();

httpServer.listen(port, hostname, () => {
  console.log(`> ChatWave ready on http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port} (${dev ? "development" : "production"})`);
});

async function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down…`);
  clearInterval(cleanup);
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
