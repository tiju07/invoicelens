"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { PRODUCT_NAME } from "@/lib/brand";
import { safeNext } from "@/lib/safe-next";

export function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function finish(request: Promise<{ response: Response }>, failure: string) {
    setPending(true);
    setError(null);
    try {
      const { response } = await request;
      if (!response.ok) {
        setError(response.status === 401 ? "Wrong email or password." : failure);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      router.replace(next);
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void finish(
      api.POST("/api/auth/login", {
        body: { email: String(form.get("email")), password: String(form.get("password")) },
      }),
      "Sign-in failed. Please try again.",
    );
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>
          <h1>Sign in to {PRODUCT_NAME}</h1>
        </CardTitle>
        <CardDescription>
          Or try the demo: a private sandbox that is deleted after an hour.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <form onSubmit={onSubmit} className="flex flex-col gap-4" aria-describedby="login-error">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          <p id="login-error" role="alert" className="text-destructive min-h-5 text-sm">
            {error}
          </p>
          <Button type="submit" size="lg" disabled={pending}>
            Sign in
          </Button>
        </form>
        <Button
          variant="outline"
          size="lg"
          disabled={pending}
          onClick={() =>
            void finish(api.POST("/api/auth/demo"), "The demo is unavailable right now.")
          }
        >
          Try the demo
        </Button>
      </CardContent>
    </Card>
  );
}
