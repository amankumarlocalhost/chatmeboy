import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export default async function Home() {
  const jar = await cookies();
  redirect(jar.get("cw_session") ? "/chat" : "/login");
}
