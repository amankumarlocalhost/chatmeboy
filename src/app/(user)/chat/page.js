import { Suspense } from "react";
import { ChatApp } from "@/components/layout/chat-app";
import { ErrorBoundary } from "@/components/layout/error-boundary";

export const metadata = { title: "Chats" };

export default function ChatPage() {
  return (
    <ErrorBoundary>
      <Suspense>
        <ChatApp />
      </Suspense>
    </ErrorBoundary>
  );
}
