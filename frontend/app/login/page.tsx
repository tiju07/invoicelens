import type { Metadata } from "next";

import { SignInPanel } from "@/components/auth/panels";
import { AuthLayout } from "@/components/layout/site";

export const metadata: Metadata = { title: "Sign in", alternates: { canonical: "/login/" } };

export default function LoginPage() {
  return (
    <AuthLayout>
      <SignInPanel />
    </AuthLayout>
  );
}
