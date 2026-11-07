import Link from "next/link";

import { Tick } from "@/components/common/status";
import { PRODUCT_NAME } from "@/lib/brand";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-1.5 rounded-sm font-semibold tracking-tight">
      <Tick className="size-5" title="" />
      <span>{PRODUCT_NAME}</span>
    </Link>
  );
}
