import { Boxes, EyeOff, FileStack, ListChecks, Upload, type LucideIcon } from "lucide-react";

import type { Me } from "@/lib/hooks/use-me";

export type NavItem = { href: string; label: string; icon: LucideIcon; shortcut: string };

export function navItems(me: Me): NavItem[] {
  const items: NavItem[] = [
    { href: "/app/upload", label: "Upload", icon: Upload, shortcut: "g u" },
    { href: "/app/documents", label: "Documents", icon: FileStack, shortcut: "g d" },
    { href: "/app/queue", label: "Review queue", icon: ListChecks, shortcut: "g q" },
  ];
  if (me.role === "owner") {
    items.push({ href: "/app/redact", label: "Redact", icon: EyeOff, shortcut: "g r" });
    items.push({ href: "/app/models", label: "Models", icon: Boxes, shortcut: "g m" });
  }
  return items;
}
