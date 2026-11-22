"use client";

import { Walkthrough } from "@/design-system";

import { scenes } from "./scenes";

export function ProductWalkthrough() {
  return <Walkthrough scenes={scenes} url="invoicelens.pages.dev/app" />;
}
