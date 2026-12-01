"use client";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { api } from "@/lib/api-client.utility";
import { adminLoginSchema } from "@/validations/schemas.utility";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/form-controls";

export function AdminLoginForm() {
  const router = useRouter();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminLoginSchema), defaultValues: { identifier: "", password: "" } });
  const onSubmit = async (v) => {
    try {
      await api("/api/admin/login", { method: "POST", body: v, admin: true });
      router.replace("/admin/dashboard");
      router.refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="dark space-y-4" noValidate>
      <Field label="Username" htmlFor="identifier" error={errors.identifier?.message}>
        <Input id="identifier" autoComplete="username" {...register("identifier")} />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <PasswordInput id="password" autoComplete="current-password" {...register("password")} />
      </Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
    </form>
  );
}
