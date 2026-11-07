"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main
      id="main"
      role="alert"
      className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center gap-4 p-6"
    >
      <h1 className="text-2xl font-semibold tracking-tight">This page failed to load</h1>
      <p className="text-muted-foreground">
        Something went wrong while showing this page. Your saved work is safe.
        {error.digest && <span className="block font-mono text-xs">Reference: {error.digest}</span>}
      </p>
      <Button className="self-start" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
