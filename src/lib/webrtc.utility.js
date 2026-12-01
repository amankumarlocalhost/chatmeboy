"use client";
import { toast } from "sonner";
import { useCallStore } from "@/store/use-call-store.hook";
import { api } from "./api-client.utility";
import { emitAck, getSocket } from "./socket-client.utility";
import { startRingtone, stopRingtone } from "./sound.utility";

/**
 * Browser-to-browser calls. Socket.IO only carries signaling (SDP offer/answer
 * and ICE candidates); audio/video flows over WebRTC (peer-to-peer, or relayed
 * through TURN when NAT traversal requires it).
 */
let pc = null;
let pendingRemoteIce = [];
let pendingLocalIce = [];
let incomingOffer = null;
let iceServersCache = null;
let currentVideoDeviceId = null;

const cs = () => useCallStore.getState();

async function getIceServers() {
  if (iceServersCache) return iceServersCache;
  try {
    iceServersCache = await api("/api/calls/ice-servers");
  } catch {
    iceServersCache = [{ urls: "stun:stun.l.google.com:19302" }];
  }
  return iceServersCache;
}

async function getMedia(type) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Your browser doesn't support calls (needs HTTPS and a modern browser).");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: type === "video" ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } : false,
    });
    currentVideoDeviceId = stream.getVideoTracks()[0]?.getSettings().deviceId || null;
    if (type === "video") {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      cs().setCanSwitchCamera(devices.filter((d) => d.kind === "videoinput").length > 1);
    }
    return stream;
  } catch (e) {
    if (e.name === "NotAllowedError") throw new Error("Microphone/camera permission was denied. Allow it in your browser settings.");
    if (e.name === "NotFoundError") throw new Error(type === "video" ? "No camera or microphone found." : "No microphone found.");
    throw new Error("Could not access your microphone/camera.");
  }
}

async function createPeer(localStream) {
  const peer = new RTCPeerConnection({ iceServers: await getIceServers() });
  localStream.getTracks().forEach((t) => peer.addTrack(t, localStream));
  const remote = new MediaStream();
  cs().setStreams({ remoteStream: remote });
  peer.ontrack = (e) => {
    e.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
    cs().setStreams({ remoteStream: new MediaStream(remote.getTracks()) });
  };
  peer.onicecandidate = (e) => {
    if (!e.candidate) return;
    const callId = cs().call?.callId;
    const candidate = e.candidate.toJSON();
    if (callId) getSocket().emit("call:ice-candidate", { callId, candidate }, () => {});
    else pendingLocalIce.push(candidate);
  };
  peer.onconnectionstatechange = () => {
    const st = peer.connectionState;
    if (st === "connected") cs().patchCall({ state: "active", startedAt: cs().call?.startedAt || Date.now() });
    if (st === "failed") {
      toast.error("Call connection failed. A TURN server may be required on this network.");
      endCall("failed");
    }
  };
  return peer;
}

function flushRemoteIce() {
  const list = pendingRemoteIce;
  pendingRemoteIce = [];
  list.forEach((c) => pc?.addIceCandidate(c).catch(() => {}));
}

function teardown(reason) {
  stopRingtone();
  const { localStream } = cs();
  localStream?.getTracks().forEach((t) => t.stop());
  pc?.close();
  pc = null;
  pendingRemoteIce = [];
  pendingLocalIce = [];
  incomingOffer = null;
  if (cs().call) {
    cs().patchCall({ state: "ended", endReason: reason });
    setTimeout(() => {
      if (cs().call?.state === "ended") cs().clear();
    }, 1600);
  }
}

/* ------------------------------- Outgoing ------------------------------ */
export async function startCall({ conversationId, peer, type }) {
  if (cs().call) return toast.error("You're already in a call");
  cs().setCall({ callId: null, conversationId, peer, type, direction: "outgoing", state: "outgoing" });
  try {
    const localStream = await getMedia(type);
    cs().setStreams({ localStream });
    pc = await createPeer(localStream);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const { callId } = await emitAck("call:offer", { conversationId, type, sdp: { type: offer.type, sdp: offer.sdp } });
    cs().patchCall({ callId, state: "ringing" });
    pendingLocalIce.forEach((candidate) => getSocket().emit("call:ice-candidate", { callId, candidate }, () => {}));
    pendingLocalIce = [];
  } catch (e) {
    toast.error(e.message);
    teardown("failed");
  }
}

/* ------------------------------- Incoming ------------------------------ */
export function handleIncoming({ callId, conversationId, type, sdp, from }) {
  if (cs().call) {
    // Busy: decline the second call.
    getSocket().emit("call:reject", { callId }, () => {});
    return;
  }
  incomingOffer = sdp;
  cs().setCall({ callId, conversationId, peer: from, type, direction: "incoming", state: "incoming" });
  startRingtone();
}

export async function acceptCall() {
  const call = cs().call;
  if (!call || call.state !== "incoming") return;
  stopRingtone();
  cs().patchCall({ state: "connecting" });
  try {
    const localStream = await getMedia(call.type);
    cs().setStreams({ localStream });
    pc = await createPeer(localStream);
    await pc.setRemoteDescription(incomingOffer);
    flushRemoteIce();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await emitAck("call:answer", { callId: call.callId, sdp: { type: answer.type, sdp: answer.sdp } });
  } catch (e) {
    toast.error(e.message);
    getSocket().emit("call:end", { callId: call.callId }, () => {});
    teardown("failed");
  }
}

export function rejectCall() {
  const call = cs().call;
  if (call?.callId) getSocket().emit("call:reject", { callId: call.callId }, () => {});
  teardown("rejected");
}

export function endCall(reason = "ended") {
  const call = cs().call;
  if (call?.callId) getSocket().emit("call:end", { callId: call.callId }, () => {});
  teardown(reason);
}

/* ------------------------------ Signals in ----------------------------- */
export async function handleAccepted({ callId, sdp }) {
  if (cs().call?.callId !== callId || !pc) return;
  cs().patchCall({ state: "connecting" });
  await pc.setRemoteDescription(sdp).catch(() => endCall("failed"));
  flushRemoteIce();
}

export function handleRemoteIce({ callId, candidate }) {
  if (cs().call?.callId !== callId) return;
  if (pc?.remoteDescription) pc.addIceCandidate(candidate).catch(() => {});
  else pendingRemoteIce.push(candidate);
}

export function handleRejected({ callId }) {
  if (cs().call?.callId === callId) teardown("rejected");
}

export function handleEnded({ callId, reason }) {
  if (cs().call?.callId === callId) teardown(reason || "ended");
}

/* ------------------------------- Controls ------------------------------ */
export function toggleMute() {
  const { localStream, muted } = cs();
  localStream?.getAudioTracks().forEach((t) => (t.enabled = muted));
  cs().setMuted(!muted);
}

export function toggleCamera() {
  const { localStream, cameraOff } = cs();
  localStream?.getVideoTracks().forEach((t) => (t.enabled = cameraOff));
  cs().setCameraOff(!cameraOff);
}

export async function switchCamera() {
  const { localStream } = cs();
  if (!pc || !localStream) return;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  if (devices.length < 2) return;
  const idx = devices.findIndex((d) => d.deviceId === currentVideoDeviceId);
  const next = devices[(idx + 1) % devices.length];
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: next.deviceId } } });
    const track = s.getVideoTracks()[0];
    const sender = pc.getSenders().find((x) => x.track?.kind === "video");
    await sender?.replaceTrack(track);
    localStream.getVideoTracks().forEach((t) => {
      t.stop();
      localStream.removeTrack(t);
    });
    localStream.addTrack(track);
    currentVideoDeviceId = next.deviceId;
    cs().setStreams({ localStream: new MediaStream(localStream.getTracks()) });
  } catch {
    toast.error("Couldn't switch camera");
  }
}
