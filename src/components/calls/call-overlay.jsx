"use client";
import { useEffect, useRef } from "react";
import { Mic, MicOff, Phone, PhoneOff, SwitchCamera, Video, VideoOff } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { useCallStore } from "@/store/use-call-store.hook";
import { useElapsed } from "@/hooks/use-utils.hook";
import { acceptCall, endCall, rejectCall, switchCamera, toggleCamera, toggleMute } from "@/lib/webrtc.utility";
import { formatDuration } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

function MediaEl({ stream, muted, className, video }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null;
  }, [stream]);
  return video ? <video ref={ref} autoPlay playsInline muted={muted} className={className} /> : <audio ref={ref} autoPlay />;
}

function RoundBtn({ onClick, label, className, children }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className={cn("flex h-14 w-14 items-center justify-center rounded-full text-white transition active:scale-95", className)}>
      {children}
    </button>
  );
}

const STATE_LABEL = {
  outgoing: "Calling…",
  ringing: "Ringing…",
  incoming: "Incoming call",
  connecting: "Connecting…",
  ended: "Call ended",
};
const END_LABEL = { rejected: "Call declined", missed: "No answer", no_answer: "No answer", failed: "Call failed", disconnected: "Connection lost", answered_elsewhere: "Answered on another device", cancelled: "Call cancelled" };

export function CallOverlay() {
  const { call, localStream, remoteStream, muted, cameraOff, canSwitchCamera } = useCallStore();
  const elapsed = useElapsed(call?.state === "active" ? call.startedAt : null);
  if (!call) return null;
  const isVideo = call.type === "video";
  const hasRemoteVideo = isVideo && remoteStream?.getVideoTracks().length > 0 && call.state === "active";
  const status = call.state === "active" ? formatDuration(elapsed) : call.state === "ended" ? END_LABEL[call.endReason] || STATE_LABEL.ended : STATE_LABEL[call.state];

  if (call.state === "incoming") {
    return (
      <div className="fixed inset-x-3 top-3 z-[70] mx-auto max-w-sm animate-pop rounded-2xl bg-ink-900 p-4 text-white shadow-2xl sm:right-4 sm:left-auto" role="alertdialog" aria-label="Incoming call">
        <div className="flex items-center gap-3">
          <Avatar src={call.peer?.avatarUrl} name={call.peer?.fullName} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{call.peer?.fullName || "Unknown"}</p>
            <p className="flex items-center gap-1 text-sm text-white/70">{isVideo ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}Incoming {call.type} call</p>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-3">
          <button onClick={rejectCall} className="flex items-center gap-2 rounded-full bg-red-600 px-5 py-2 text-sm font-medium hover:bg-red-700"><PhoneOff className="h-4 w-4" />Decline</button>
          <button onClick={acceptCall} className="flex items-center gap-2 rounded-full bg-brand-500 px-5 py-2 text-sm font-medium hover:bg-brand-600"><Phone className="h-4 w-4" />Accept</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-ink-950 text-white animate-fade" role="dialog" aria-label="Call">
      <MediaEl stream={remoteStream} video={false} />
      {hasRemoteVideo && <MediaEl stream={remoteStream} video muted className="absolute inset-0 h-full w-full object-cover" />}
      {!hasRemoteVideo && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <Avatar src={call.peer?.avatarUrl} name={call.peer?.fullName} size="xl" className={cn(call.state !== "active" && call.state !== "ended" && "animate-pulse")} />
          <p className="text-2xl font-medium">{call.peer?.fullName}</p>
          <p className="text-sm text-white/70">{status}</p>
        </div>
      )}
      {hasRemoteVideo && (
        <div className="relative z-10 bg-gradient-to-b from-black/60 to-transparent p-5">
          <p className="text-lg font-medium">{call.peer?.fullName}</p>
          <p className="text-sm text-white/80">{status}</p>
        </div>
      )}
      {isVideo && localStream && !cameraOff && (
        <MediaEl stream={localStream} video muted className="absolute bottom-28 right-4 z-10 h-40 w-28 rounded-xl object-cover shadow-xl ring-2 ring-white/20 sm:h-48 sm:w-36 [transform:scaleX(-1)]" />
      )}
      {hasRemoteVideo && <div className="flex-1" />}
      <div className="relative z-10 flex items-center justify-center gap-4 bg-gradient-to-t from-black/70 to-transparent pb-10 pt-6">
        {call.state !== "ended" && (
          <>
            <RoundBtn onClick={toggleMute} label={muted ? "Unmute" : "Mute"} className={muted ? "bg-white text-ink-900" : "bg-white/15 hover:bg-white/25"}>
              {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </RoundBtn>
            {isVideo && (
              <RoundBtn onClick={toggleCamera} label={cameraOff ? "Turn camera on" : "Turn camera off"} className={cameraOff ? "bg-white text-ink-900" : "bg-white/15 hover:bg-white/25"}>
                {cameraOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
              </RoundBtn>
            )}
            {isVideo && canSwitchCamera && (
              <RoundBtn onClick={switchCamera} label="Switch camera" className="bg-white/15 hover:bg-white/25"><SwitchCamera className="h-6 w-6" /></RoundBtn>
            )}
            <RoundBtn onClick={() => endCall()} label="End call" className="bg-red-600 hover:bg-red-700"><PhoneOff className="h-6 w-6" /></RoundBtn>
          </>
        )}
      </div>
    </div>
  );
}
