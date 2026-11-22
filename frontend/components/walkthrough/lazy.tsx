"use client";

import dynamic from "next/dynamic";

/* The walkthrough and its fixture data load after the hero, so the headline and buttons render
 * first. The placeholder reserves the same box (window plus controls) to avoid layout shift. */

function Placeholder() {
  return (
    <div aria-hidden className="grid gap-4">
      <div className="border-line-strong bg-bg-subtle aspect-[420/700] w-full rounded-xl border min-[600px]:aspect-[1120/680]" />
      <div className="h-[132px] md:h-[104px]" />
    </div>
  );
}

export const WalkthroughLazy = dynamic(
  () => import("./walkthrough").then((m) => m.ProductWalkthrough),
  {
    ssr: false,
    loading: Placeholder,
  },
);
