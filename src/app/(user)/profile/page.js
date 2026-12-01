import { redirect } from "next/navigation";

/** Profile lives in the chat app's side panel (WhatsApp Web style). */
export default function ProfilePage() {
  redirect("/chat?panel=profile");
}
