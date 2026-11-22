import { redirect } from "next/navigation";

import { IS_STATIC } from "@/lib/site";

// The live app starts at upload; the static demo opens on the populated document list.
export default function AppIndex() {
  redirect(IS_STATIC ? "/app/documents/" : "/app/upload");
}
