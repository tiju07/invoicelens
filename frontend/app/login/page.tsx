import type { Metadata } from "next";
import { Suspense } from "react";

import { Wordmark } from "@/components/layout/wordmark";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main id="main" className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <Wordmark />
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
