"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client.utility";
import { forgotPasswordSchema, resetPasswordSchema, verifyOtpSchema } from "@/validations/schemas.utility";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/form-controls";

function useAuthConfig() {
  const [cfg, setCfg] = useState(null);
  useEffect(() => {
    api("/api/auth/config").then(setCfg).catch(() => setCfg({ otpAvailable: false }));
  }, []);
  return cfg;
}

function ProviderMissing() {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        SMS verification isn&apos;t configured on this server, so codes can&apos;t be sent. The administrator needs to set an SMS provider (see
        README → OTP). Signed-in users can still change their password in Settings.
      </p>
    </div>
  );
}

function useCooldown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, () => setLeft(60)];
}

export function VerifyForm() {
  const router = useRouter();
  const params = useSearchParams();
  const cfg = useAuthConfig();
  const [cooldown, startCooldown] = useCooldown();
  const [sending, setSending] = useState(false);
  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(verifyOtpSchema), defaultValues: { phone: params.get("phone") || "", code: "" } });

  useEffect(() => {
    if (params.get("sent") === "1") startCooldown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resend = async () => {
    setSending(true);
    try {
      await api("/api/auth/request-otp", { method: "POST", body: { phone: getValues("phone"), purpose: "verify" } });
      toast.success("Code sent");
      startCooldown();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  };

  const onSubmit = async (values) => {
    try {
      await api("/api/auth/verify-otp", { method: "POST", body: values });
      toast.success("Phone number verified");
      router.replace("/chat");
      router.refresh();
    } catch (e) {
      setError("code", { message: e.message });
    }
  };

  if (cfg && !cfg.otpAvailable) return <ProviderMissing />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field label="Phone number" htmlFor="phone" error={errors.phone?.message}>
        <Input id="phone" type="tel" {...register("phone")} />
      </Field>
      <Field label="6-digit code" htmlFor="code" error={errors.code?.message}>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          className="text-center text-lg tracking-[0.5em]"
          aria-invalid={!!errors.code}
          {...register("code")}
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        Verify
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={resend} loading={sending} disabled={cooldown > 0}>
        {cooldown > 0 ? `Resend code in ${cooldown}s` : "Send code"}
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const router = useRouter();
  const cfg = useAuthConfig();
  const [phone, setPhone] = useState(null);
  const [cooldown, startCooldown] = useCooldown();

  const step1 = useForm({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { phone: "" } });
  const step2 = useForm({ resolver: zodResolver(resetPasswordSchema), defaultValues: { phone: "", code: "", password: "", confirmPassword: "" } });

  const requestCode = async ({ phone: p }) => {
    try {
      const msg = await api("/api/auth/forgot-password", { method: "POST", body: { phone: p } });
      void msg;
      toast.success("If that number is registered, a code is on its way.");
      setPhone(p);
      step2.setValue("phone", p);
      startCooldown();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const reset = async (values) => {
    try {
      await api("/api/auth/reset-password", { method: "POST", body: values });
      toast.success("Password updated. Sign in with your new password.");
      router.replace("/login");
    } catch (e) {
      step2.setError("code", { message: e.message });
    }
  };

  if (cfg && !cfg.otpAvailable) return <ProviderMissing />;

  if (!phone) {
    const {
      register,
      handleSubmit,
      formState: { errors, isSubmitting },
    } = step1;
    return (
      <form onSubmit={handleSubmit(requestCode)} className="space-y-4" noValidate>
        <Field label="Phone number" htmlFor="phone" error={errors.phone?.message}>
          <Input id="phone" type="tel" placeholder="+1 415 555 2671" {...register("phone")} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Send reset code
        </Button>
      </form>
    );
  }

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = step2;
  return (
    <form onSubmit={handleSubmit(reset)} className="space-y-4" noValidate>
      <div className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800 dark:bg-ink-800 dark:text-brand-300">
        <CheckCircle2 className="h-4 w-4" /> Code requested for {phone}
      </div>
      <Field label="6-digit code" htmlFor="code" error={errors.code?.message}>
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-lg tracking-[0.5em]" {...register("code")} />
      </Field>
      <Field label="New password" htmlFor="password" error={errors.password?.message}>
        <PasswordInput id="password" autoComplete="new-password" {...register("password")} />
      </Field>
      <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
        <PasswordInput id="confirmPassword" autoComplete="new-password" {...register("confirmPassword")} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        Reset password
      </Button>
      <Button type="button" variant="ghost" className="w-full" disabled={cooldown > 0} onClick={() => requestCode({ phone })}>
        {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
      </Button>
      <p className="text-center text-xs">
        <Link href="/login" className="text-brand-600 hover:underline dark:text-brand-400">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
