"use client";
import { io } from "socket.io-client";
import { refreshSession } from "./api-client.utility";

let socket = null;

/**
 * One shared Socket.IO connection per tab. Auth rides on the HTTP-only cookie;
 * if the access token expired, we refresh it and reconnect.
 */
export function getSocket() {
  if (socket) return socket;
  socket = io({
    path: "/socket.io",
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 8000,
    timeout: 15000,
    autoConnect: false,
  });

  let authRetries = 0;
  let transportFailures = 0;
  socket.on("connect", () => {
    authRetries = 0;
    transportFailures = 0;
    socket.io.reconnectionDelayMax(8000);
  });
  socket.on("connect_error", async (err) => {
    const code = err?.data?.code;
    // Host without WebSocket support (e.g. Vercel): back off so we don't spam it;
    // the REST polling fallback keeps the app working meanwhile.
    if (!code && ++transportFailures >= 3) socket.io.reconnectionDelayMax(60000);
    if (code === "UNAUTHORIZED" || /expired|Authentication/i.test(err.message)) {
      if (authRetries++ < 3 && (await refreshSession())) {
        setTimeout(() => socket.connect(), 300);
      } else {
        window.dispatchEvent(new CustomEvent("cw:session-lost"));
      }
    } else if (code === "SUSPENDED") {
      window.dispatchEvent(new CustomEvent("cw:session-lost", { detail: { suspended: true } }));
    }
  });
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

/**
 * Emit with acknowledgement + timeout. Resolves to `data`, rejects with Error.
 * @returns {Promise<any>}
 */
export function emitAck(event, payload, timeoutMs = 15000) {
  const s = getSocket();
  return new Promise((resolve, reject) => {
    s.timeout(timeoutMs).emit(event, payload, (err, res) => {
      if (err) return reject(Object.assign(new Error("Server did not respond. Check your connection."), { code: "TIMEOUT" }));
      if (!res?.ok) return reject(Object.assign(new Error(res?.error || "Request failed"), { code: res?.code }));
      resolve(res.data);
    });
  });
}
