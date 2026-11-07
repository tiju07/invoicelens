"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";

/** Starts a private demo session and lands on the sample picker: no account, no real documents. */
export function DemoButton({
  children,
  variant = "default",
}: {
  children: React.ReactNode;
  variant?: "default" | "outline";
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="lg"
      variant={variant}
      className="min-h-12 px-5 text-base"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          const { response } = await api.POST("/api/auth/demo");
          if (!response.ok) throw new Error("The demo is unavailable right now.");
          await queryClient.invalidateQueries({ queryKey: ["me"] });
          router.push("/app/upload#samples");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The demo is unavailable right now.");
          setPending(false);
        }
      }}
    >
      {children}
    </Button>
  );
}
