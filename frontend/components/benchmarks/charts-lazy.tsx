"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/design-system";

// Recharts is the heaviest dependency on the page; load it after first paint.
export const LazyCharts = dynamic(() => import("./charts"), {
  ssr: false,
  loading: () => <Skeleton className="h-80 w-full" />,
});
