import type { Metadata } from "next";

import { SignUpPanel } from "@/components/auth/panels";
import { AuthLayout } from "@/components/layout/site";

export const metadata: Metadata = {
  title: "Create an account",
  alternates: { canonical: "/signup/" },
};

export default function SignupPage() {
  return (
    <AuthLayout>
      <SignUpPanel />
    </AuthLayout>
  );
}
