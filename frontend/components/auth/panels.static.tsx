import { ClosedAuthCard } from "@/design-system";
import { PRODUCT_NAME } from "@/lib/brand";

/* Static demo: sign-in and sign-up are closed. Swapped in for `panels.tsx` by next.config.ts. */

export function SignInPanel() {
  return <ClosedAuthCard product={PRODUCT_NAME} mode="signin" />;
}

export function SignUpPanel() {
  return <ClosedAuthCard product={PRODUCT_NAME} mode="signup" />;
}
