"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";

import { Button, Callout, Card, Field, Input, Logo, Separator } from "@/design-system";
import { ApiError } from "@/lib/api/backend";
import { backend } from "@/lib/api/impl";
import { PRODUCT_NAME } from "@/lib/brand";
import { safeNext } from "@/lib/safe-next";

/* Live mode sign-in and sign-up. The static build swaps this module for `panels.static.tsx`. */

function SignInForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function finish(request: () => Promise<void>, failure: string) {
    setPending(true);
    setError(null);
    try {
      await request();
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      router.replace(next);
    } catch (e) {
      if (e instanceof ApiError) setError(e.status === 401 ? "Wrong email or password." : failure);
      else setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { email: String(form.get("email")), password: String(form.get("password")) };
    void finish(() => backend.auth!.signIn(body), "Sign-in failed. Try again.");
  }

  return (
    <Card className="grid gap-5 p-6">
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <Field label="Email">
          {(id) => (
            <Input
              id={id}
              name="email"
              type="email"
              autoComplete="username"
              required
              className="h-10"
            />
          )}
        </Field>
        <Field label="Password" error={error ?? undefined}>
          {(id) => (
            <Input
              id={id}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              aria-invalid={error ? true : undefined}
              className="h-10"
            />
          )}
        </Field>
        <Button type="submit" disabled={pending} className="h-10 w-full">
          {pending ? "Signing in" : "Sign in"}
        </Button>
      </form>
      <Separator />
      <div className="grid gap-2">
        <Button
          variant="outline"
          disabled={pending}
          className="h-10 w-full"
          leading={<FlaskConical className="size-4" aria-hidden />}
          onClick={() =>
            void finish(() => backend.auth!.startDemo(), "The demo is unavailable right now.")
          }
        >
          Try the demo without an account
        </Button>
        <p className="text-fg-muted text-center text-xs">
          A private demo session that is deleted after an hour.
        </p>
      </div>
    </Card>
  );
}

export function SignInPanel() {
  return (
    <div className="mx-auto grid w-full max-w-sm gap-6">
      <div className="grid gap-2 text-center">
        <Logo name={PRODUCT_NAME} className="mx-auto" />
        <h1 className="text-2xl tracking-tight">Sign in</h1>
      </div>
      <Suspense>
        <SignInForm />
      </Suspense>
      <p className="text-fg-muted text-center text-sm">
        No account?{" "}
        <Link className="text-fg underline underline-offset-4" href="/signup">
          How accounts work
        </Link>
      </p>
    </div>
  );
}

export function SignUpPanel() {
  return (
    <div className="mx-auto grid w-full max-w-sm gap-6">
      <div className="grid gap-2 text-center">
        <Logo name={PRODUCT_NAME} className="mx-auto" />
        <h1 className="text-2xl tracking-tight">Create an account</h1>
      </div>
      <Callout tone="info" title="Accounts are created by the owner">
        This deployment has no public sign-up. The owner creates accounts with{" "}
        <code className="text-[13px]">make seed</code>. Anyone can try a private demo session from
        the sign-in page.
      </Callout>
      <p className="text-fg-muted text-center text-sm">
        <Link className="text-fg underline underline-offset-4" href="/login">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
