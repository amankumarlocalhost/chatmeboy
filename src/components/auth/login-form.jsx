"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { api } from "@/lib/api-client.utility";
import { loginSchema } from "@/validations/schemas.utility";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/form-controls";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { identifier: "", password: "" } });

  const onSubmit = async (values) => {
    try {
      await api("/api/auth/login", { method: "POST", body: values });
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/chat");
      router.refresh();
    } catch (err) {
      if (err.code === "NEEDS_VERIFICATION") {
        toast.info(err.message);
        const id = getValues("identifier").replace(/[\s()-]/g, "");
        router.push(id.startsWith("+") ? `/verify?phone=${encodeURIComponent(id)}` : "/verify");
        return;
      }
      if (err.code === "INVALID_CREDENTIALS") setError("password", { message: err.message });
      else toast.error(err.message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field label="Username" htmlFor="identifier" error={errors.identifier?.message} hint="You can also use your phone number with country code">
        <Input id="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="your_username" aria-invalid={!!errors.identifier} {...register("identifier")} />
      </Field>
      <Field
        label={
          <span className="flex items-center justify-between">
            Password
            <Link href="/forgot-password" className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
              Forgot password?
            </Link>
          </span>
        }
        htmlFor="password"
        error={errors.password?.message}
      >
        <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}
