import { redirect } from "next/navigation";

/** Settings live in the chat app's side panel (WhatsApp Web style). */
export default function SettingsPage() {
  redirect("/chat?panel=settings");
}
