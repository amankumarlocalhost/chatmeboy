import { Suspense } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyForm } from "@/components/auth/otp-forms";

export const metadata = { title: "Verify phone" };

export default function VerifyPage() {
  return (
    <AuthShell
      title="Verify your phone"
      subtitle="Enter the 6-digit code we sent by SMS."
      footer={
        <Link href="/login" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
          Back to sign in
        </Link>
      }
    >
      <Suspense>
        <VerifyForm />
      </Suspense>
    </AuthShell>
  );
}
