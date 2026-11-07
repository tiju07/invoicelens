import Link from "next/link";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Wordmark } from "@/components/layout/wordmark";
import { Button } from "@/components/ui/button";

export const GITHUB_URL = "https://github.com/tiju07/Invoice-Extraction-Bot";

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-3 py-4 sm:px-6">
      <Wordmark />
      <nav aria-label="Site" className="ml-auto flex items-center gap-0.5 text-sm sm:gap-1">
        <Button asChild variant="ghost" className="min-h-11 px-2 sm:px-3">
          <Link href="/benchmarks">Benchmark</Link>
        </Button>
        <Button asChild variant="ghost" className="hidden min-h-11 sm:inline-flex">
          <a href={GITHUB_URL}>Source</a>
        </Button>
        <Button asChild variant="outline" className="min-h-11 px-3">
          <Link href="/login">Sign in</Link>
        </Button>
        {/* Below 640 px the theme follows the system setting; the toggle doesn't fit at 320 px. */}
        <div className="hidden sm:block">
          <ThemeToggle />
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-8 text-sm sm:px-6">
        <p>All invoices shown here are synthetic. Companies, GSTINs and amounts are made up.</p>
        <p className="flex gap-4">
          <a className="underline underline-offset-4" href={GITHUB_URL}>
            Source on GitHub
          </a>
          <a className="underline underline-offset-4" href={`${GITHUB_URL}/tree/v1.0.0`}>
            Version 1
          </a>
        </p>
      </div>
    </footer>
  );
}
