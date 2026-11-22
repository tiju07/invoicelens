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
import { Kbd, Logo, Skeleton, ThemeToggle, cn } from "@/design-system";
import { backend } from "@/lib/api/impl";
import { PRODUCT_NAME } from "@/lib/brand";
import { useMe, type Me } from "@/lib/hooks/use-me";

import { DemoBanner, OfflineBanner } from "./banners";
import { CommandMenu } from "./command-menu";
import { navItems, type NavItem } from "./nav";

/* Foundry app shell: 216 px quiet sidebar, 48 px top bar, dense content. On phones the sidebar
 * becomes a sheet behind the menu button. */

function isActive(pathname: string, href: string) {
  return pathname.startsWith(href) || (href === "/app/queue" && pathname.startsWith("/app/review"));
}

function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="grid gap-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors duration-100 lg:h-8",
                active ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <item.icon aria-hidden className="size-4 opacity-80" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function UserMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const name = me.is_demo ? "Demo reviewer" : me.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 max-w-56 gap-2 px-2 lg:h-8">
          <span
            aria-hidden
            className="border-line-strong bg-surface-2 text-fg grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-medium"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="sr-only truncate text-[13px] sm:not-sr-only">{name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="text-fg block text-[13px]">{name}</span>
          <span className="text-fg-muted block text-xs capitalize">{me.role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DemoIdentity() {
  return (
    <span className="text-fg-muted hidden items-center gap-2 text-[13px] sm:inline-flex">
      <span
        aria-hidden
        className="border-line-strong bg-surface-2 text-fg grid size-6 place-items-center rounded-full border text-[11px] font-medium"
      >
        D
      </span>
      Demo reviewer
    </span>
  );
}

function Loading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading your workspace"
      className="grid gap-4 p-5"
    >
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const auth = backend.auth;

  useEffect(() => {
    if (me.data === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me.data, pathname, router]);

  async function signOut() {
    await auth?.signOut();
    queryClient.clear();
    router.replace("/login");
  }

  const items = me.data ? navItems(me.data) : [];
  const brand = (
    <Link
      href="/"
      className="focus-visible:outline-accent rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
      aria-label={`${PRODUCT_NAME} home`}
    >
      <Logo name={PRODUCT_NAME} className="text-[15px]" />
    </Link>
  );

  return (
    <div className="app-text bg-bg text-fg-2 flex min-h-dvh flex-col lg:h-dvh lg:flex-row lg:overflow-hidden">
      <aside className="border-line bg-bg-subtle hidden w-[216px] shrink-0 flex-col gap-5 border-r px-3 py-4 lg:flex">
        <div className="px-2">{brand}</div>
        <nav aria-label="App">{me.data && <NavLinks items={items} />}</nav>
        <p className="text-fg-muted mt-auto px-2 text-xs">
          <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> to jump anywhere
        </p>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="border-line bg-bg sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b px-3 sm:px-4 lg:static">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon-lg"
                className="size-11 lg:hidden"
                aria-label="Open menu"
              >
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <SheetHeader className="p-0">
                <SheetTitle asChild>
                  <div>{brand}</div>
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="App" className="mt-4">
                <NavLinks items={items} onNavigate={() => setMenuOpen(false)} />
              </nav>
            </SheetContent>
          </Sheet>
          <div className="lg:hidden">{brand}</div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {me.data && auth ? (
              <UserMenu me={me.data} onSignOut={() => void signOut()} />
            ) : me.data ? (
              <DemoIdentity />
            ) : null}
          </div>
        </header>
        <OfflineBanner />
        {me.data && <DemoBanner me={me.data} />}
        <main id="main" tabIndex={-1} className="min-h-0 flex-1 outline-none lg:overflow-y-auto">
          {me.isError ? (
            <div role="alert" className="flex flex-col items-start gap-3 p-5">
              <p>{me.error.message}</p>
              <Button variant="outline" onClick={() => void me.refetch()}>
                Try again
              </Button>
            </div>
          ) : me.data ? (
            children
          ) : (
            <Loading />
          )}
        </main>
        {me.data && <CommandMenu items={items} onSignOut={auth ? () => void signOut() : null} />}
      </div>
    </div>
  );
}

/** Page header used by every app screen: Foundry title, one-line description, actions. */
export function ScreenHeader({
  title,
  description,
  actions,
  badge,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-fg text-xl font-medium tracking-[-0.02em]">{title}</h1>
          {badge}
        </div>
        {description ? (
          <p className="text-fg-muted mt-1 max-w-prose text-sm text-pretty">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
