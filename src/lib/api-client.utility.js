"use client";

export class ApiClientError extends Error {
  constructor(message, status, code, errors) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

let refreshing = null;
let onSessionLost = () => {};

/** Called when the session can't be refreshed (redirect to login). */
export function setSessionLostHandler(fn) {
  onSessionLost = fn;
}

/** Single-flight refresh shared by every caller (API + socket). */
export function refreshSession() {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" })
      .then(async (r) => {
        if (r.ok) return true;
        const j = await r.json().catch(() => ({}));
        // A parallel tab already rotated; cookies are fresh, so treat as success.
        return j?.message === "Session already refreshed";
      })
      .catch(() => false)
      .finally(() => setTimeout(() => (refreshing = null), 0));
  }
  return refreshing;
}

/**
 * JSON fetch with { success, message, data } unwrapping, one automatic refresh
 * retry on 401, and network-error normalisation.
 * @returns {Promise<any>} response `data`
 */
export async function api(path, { method = "GET", body, signal, retry = true, admin = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiClientError("You appear to be offline. Check your connection.", 0, "NETWORK");
  }
  if (res.status === 401 && retry && !admin && !path.startsWith("/api/auth/")) {
    if (await refreshSession()) return api(path, { method, body, signal, retry: false });
    onSessionLost();
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new ApiClientError(json?.message || `Request failed (${res.status})`, res.status, json?.code, json?.errors);
  }
  return json.data;
}

/**
 * Upload a file with progress reporting (XHR, since fetch has no upload progress).
 * @param {File|Blob} file
 * @param {string} kind image|video|audio|voice|document|avatar
 * @param {{ onProgress?: (pct:number)=>void, signal?: AbortSignal, name?: string }} [opts]
 */
export function uploadFile(file, kind, opts = {}) {
  const attempt = (allowRetry) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("kind", kind);
      form.append("file", file, opts.name || file.name || `${kind}.bin`);
      xhr.open("POST", "/api/media/upload");
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(Math.round((e.loaded / e.total) * 100));
      xhr.onload = async () => {
        let json = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          /* ignore */
        }
        if (xhr.status === 401 && allowRetry && (await refreshSession())) return resolve(attempt(false));
        if (xhr.status >= 200 && xhr.status < 300 && json?.success) return resolve(json.data);
        reject(new ApiClientError(json?.message || "Upload failed", xhr.status, json?.code));
      };
      xhr.onerror = () => reject(new ApiClientError("Network error during upload", 0, "NETWORK"));
      xhr.onabort = () => reject(new ApiClientError("Upload cancelled", 0, "ABORTED"));
      opts.signal?.addEventListener("abort", () => xhr.abort());
      xhr.send(form);
    });
  return attempt(true);
}
