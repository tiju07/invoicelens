"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/design-system";

// react-zoom-pan-pinch inserts a <style> into <head> as soon as its module runs. Loaded eagerly,
// that can happen before React hydrates the head and causes a hydration error (#418) on slow
// devices. Loading the viewer on demand runs it after hydration.
export const PageViewer = dynamic(() => import("./page-viewer").then((m) => m.PageViewer), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-64 w-full" />,
});
