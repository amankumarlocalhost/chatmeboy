"use client";
import { useEffect, useRef, useState } from "react";

/** Debounce a changing value. */
export function useDebounce(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** Media query match (SSR-safe). */
export function useMediaQuery(query) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    setMatch(m.matches);
    const fn = (e) => setMatch(e.matches);
    m.addEventListener("change", fn);
    return () => m.removeEventListener("change", fn);
  }, [query]);
  return match;
}

/** Apply theme (light/dark/system) to <html> and remember it for the pre-paint script. */
export function useTheme(theme) {
  useEffect(() => {
    if (!theme) return;
    try {
      localStorage.setItem("cw-theme", theme);
    } catch {
      /* ignore */
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && mq.matches));
    apply();
    if (theme !== "system") return;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

/** Seconds elapsed since a timestamp, ticking every second. */
export function useElapsed(startedAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? Math.floor((now - startedAt) / 1000) : 0;
}

/**
 * Voice-note recorder using MediaRecorder + an AnalyserNode for a live waveform.
 * Returns { state, seconds, levels, start, stop, cancel }.
 * stop() resolves to { blob, duration, waveform(0..1)[] }.
 */
export function useVoiceRecorder() {
  const [state, setState] = useState("idle"); // idle | recording
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState([]);
  const ref = useRef({});

  const cleanup = () => {
    const r = ref.current;
    clearInterval(r.timer);
    cancelAnimationFrame(r.raf);
    r.stream?.getTracks().forEach((t) => t.stop());
    r.ctx?.close().catch(() => {});
    ref.current = {};
    setState("idle");
    setSeconds(0);
    setLevels([]);
  };

  useEffect(() => cleanup, []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Voice recording isn't supported in this browser.");
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      throw new Error(e.name === "NotAllowedError" ? "Microphone permission denied." : "No microphone available.");
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const samples = [];
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += Math.abs(v - 128);
      const lvl = Math.min(1, (sum / data.length) / 40);
      samples.push(lvl);
      setLevels((l) => [...l.slice(-39), lvl]);
      ref.current.raf = requestAnimationFrame(tick);
    };
    ref.current = { stream, rec, chunks, ctx, samples, startedAt: Date.now(), mime: rec.mimeType || mime || "audio/webm" };
    ref.current.timer = setInterval(() => setSeconds(Math.floor((Date.now() - ref.current.startedAt) / 1000)), 250);
    rec.start(250);
    tick();
    setState("recording");
  };

  const stop = () =>
    new Promise((resolve) => {
      const r = ref.current;
      if (!r.rec) return resolve(null);
      r.rec.onstop = () => {
        const duration = Math.max(1, Math.round((Date.now() - r.startedAt) / 1000));
        const blob = new Blob(r.chunks, { type: r.mime.split(";")[0] });
        // Downsample to 48 bars for the stored waveform.
        const bars = 48;
        const step = Math.max(1, Math.floor(r.samples.length / bars));
        const waveform = Array.from({ length: Math.min(bars, r.samples.length) }, (_, i) => {
          const slice = r.samples.slice(i * step, i * step + step);
          return Math.round((Math.max(...slice, 0.05) || 0.05) * 100) / 100;
        });
        cleanup();
        resolve({ blob, duration, waveform });
      };
      r.rec.stop();
    });

  const cancel = () => {
    const r = ref.current;
    if (r.rec && r.rec.state !== "inactive") {
      r.rec.onstop = null;
      r.rec.stop();
    }
    cleanup();
  };

  return { state, seconds, levels, start, stop, cancel };
}
