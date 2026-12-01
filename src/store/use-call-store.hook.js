"use client";
import { create } from "zustand";

/**
 * call: { callId, conversationId, peer, type: "audio"|"video", direction: "outgoing"|"incoming",
 *         state: "outgoing"|"ringing"|"connecting"|"active"|"ended", startedAt, endReason }
 */
export const useCallStore = create((set) => ({
  call: null,
  localStream: null,
  remoteStream: null,
  muted: false,
  cameraOff: false,
  canSwitchCamera: false,
  setCall: (call) => set({ call }),
  patchCall: (patch) => set((s) => (s.call ? { call: { ...s.call, ...patch } } : {})),
  setStreams: (streams) => set(streams),
  setMuted: (muted) => set({ muted }),
  setCameraOff: (cameraOff) => set({ cameraOff }),
  setCanSwitchCamera: (canSwitchCamera) => set({ canSwitchCamera }),
  clear: () => set({ call: null, localStream: null, remoteStream: null, muted: false, cameraOff: false, canSwitchCamera: false }),
}));
