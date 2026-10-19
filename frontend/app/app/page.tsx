"use client";

import { useMe } from "@/lib/hooks/use-me";

export default function WorkspacePage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <section className="flex max-w-prose flex-col gap-2">
      <h1 className="text-xl font-semibold">Your workspace</h1>
      <p>
        Signed in as <span className="font-mono">{me.email}</span> with the{" "}
        <strong>{me.role}</strong> role.
      </p>
      {me.is_demo && (
        <p className="text-muted-foreground">
          This is a private demo sandbox. It and anything you upload are deleted after an hour, and
          demo uploads are never used for training.
        </p>
      )}
    </section>
  );
}
