"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api/client";
import { useMe, type Me } from "@/lib/hooks/use-me";
import { cn } from "@/lib/utils";

import { DemoBanner, OfflineBanner } from "./banners";
import { CommandMenu } from "./command-menu";
import { navItems, type NavItem } from "./nav";
import { ThemeToggle } from "./theme-toggle";
import { Wordmark } from "./wordmark";

function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const active =
          pathname.startsWith(item.href) ||
          (item.href === "/app/queue" && pathname.startsWith("/app/review"));
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium",
                active
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon aria-hidden className="size-4" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function UserMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="relative min-h-11 max-w-56 shrink justify-start gap-2 px-2"
        >
          <span
            aria-hidden
            className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold"
          >
            {me.is_demo ? "D" : me.email.slice(0, 1).toUpperCase()}
          </span>
          {/* Phones show only the avatar; the name stays in the accessible name. */}
          <span className="sr-only truncate text-sm sm:not-sr-only">
            {me.is_demo ? "Demo reviewer" : me.email}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm">{me.is_demo ? "Demo reviewer" : me.email}</span>
          <span className="text-muted-foreground block text-xs capitalize">{me.role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (me.data === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me.data, pathname, router]);

  async function signOut() {
    await api.POST("/api/auth/logout");
    queryClient.clear();
    router.replace("/login");
  }

  const items = me.data ? navItems(me.data) : [];

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:flex-row lg:overflow-hidden">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="bg-sidebar hidden w-60 shrink-0 flex-col gap-6 border-r p-4 lg:flex">
        <Wordmark href="/app/upload" />
        <nav aria-label="Main">{me.data && <NavLinks items={items} />}</nav>
        <p className="text-muted-foreground mt-auto text-xs">
          Press <kbd className="bg-muted rounded px-1 font-mono">⌘K</kbd> to jump anywhere.
        </p>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="bg-card flex h-14 items-center gap-2 border-b px-2 sm:px-4">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon-lg" className="lg:hidden" aria-label="Open menu">
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <SheetHeader className="p-0">
                <SheetTitle asChild>
                  <div>
                    <Wordmark href="/app/upload" />
                  </div>
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="Main" className="mt-4">
                <NavLinks items={items} onNavigate={() => setMenuOpen(false)} />
              </nav>
            </SheetContent>
          </Sheet>
          <div className="lg:hidden">
            <Wordmark href="/app/upload" />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            {me.data && <UserMenu me={me.data} onSignOut={() => void signOut()} />}
          </div>
        </header>
        <OfflineBanner />
        {me.data && <DemoBanner me={me.data} />}
        <main id="main" tabIndex={-1} className="min-h-0 flex-1 outline-none lg:overflow-y-auto">
          {me.isError ? (
            <div role="alert" className="flex flex-col items-start gap-3 p-6">
              <p>{me.error.message}</p>
              <Button variant="outline" onClick={() => void me.refetch()}>
                Try again
              </Button>
            </div>
          ) : me.data ? (
            children
          ) : (
            <div
              aria-busy="true"
              aria-label="Loading your workspace"
              className="flex flex-col gap-4 p-6"
            >
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-64 w-full" />
            </div>
          )}
        </main>
        {me.data && <CommandMenu items={items} onSignOut={() => void signOut()} />}
      </div>
    </div>
  );
}
