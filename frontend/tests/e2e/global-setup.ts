import { execFileSync } from "node:child_process";

export const OWNER = { email: "e2e-owner@example.com", password: "e2e-owner-password-1" };

/** Make sure an owner account exists on the stack under test. */
export default function globalSetup() {
  if (process.env.E2E_SKIP_SEED) return;
  execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "-e",
      `SEED_OWNER_EMAIL=${OWNER.email}`,
      "-e",
      `SEED_OWNER_PASSWORD=${OWNER.password}`,
      "api",
      "python",
      "-m",
      "scripts.seed",
    ],
    { cwd: "..", stdio: "inherit" },
  );
}
