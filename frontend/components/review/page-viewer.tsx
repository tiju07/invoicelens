"use client";

import { Maximize, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/design-system";
import { backend } from "@/lib/api/impl";

type Page = { page_no: number; width: number; height: number; kind?: string | null };

function ToolButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 lg:size-8"
          aria-label={label}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const pageSrc = (documentId: string, n: number) => backend.pageImageUrl(documentId, n);

/** Zoom, pan, rotate and page through the original. Every control is a real button, so it works by keyboard. */
export function PageViewer({
  documentId,
  pages,
  className,
}: {
  documentId: string;
  pages: Page[];
  className?: string;
}) {
  const [current, setCurrent] = useState(1);
  const [rotation, setRotation] = useState(0);
  const page = pages.find((p) => p.page_no === current) ?? pages[0];

  if (!page) {
    return (
      <div
        className={cn(
          "border-line bg-bg-subtle text-fg-muted grid place-items-center rounded-lg border p-6 text-sm",
          className,
        )}
      >
        The pages are still being rendered.
      </div>
    );
  }

  return (
    <section
      aria-label="Invoice pages"
      className={cn(
        "border-line bg-bg-subtle flex min-h-0 flex-col overflow-hidden rounded-lg border",
        className,
      )}
    >
      <TransformWrapper
        minScale={0.5}
        maxScale={6}
        centerOnInit
        wheel={{ step: 0.15 }}
        doubleClick={{ mode: "zoomIn" }}
      >
        {({ zoomIn, zoomOut, resetTransform }) => (
          <>
            <div
              className="border-line bg-surface flex flex-wrap items-center gap-1 border-b p-1.5"
              role="toolbar"
              aria-label="Page view controls"
            >
              <ToolButton label="Zoom in" onClick={() => zoomIn()}>
                <ZoomIn aria-hidden />
              </ToolButton>
              <ToolButton label="Zoom out" onClick={() => zoomOut()}>
                <ZoomOut aria-hidden />
              </ToolButton>
              <ToolButton label="Fit to view" onClick={() => resetTransform()}>
                <Maximize aria-hidden />
              </ToolButton>
              <ToolButton
                label="Rotate 90 degrees"
                onClick={() => setRotation((r) => (r + 90) % 360)}
              >
                <RotateCw aria-hidden />
              </ToolButton>
              <span className="text-fg-muted tabular ml-auto pr-2 text-xs">
                Page {page.page_no} of {pages.length}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <TransformComponent wrapperClass="!w-full !h-full" contentClass="!w-full">
                {/* Plain img: page images stream from the API with the session cookie. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pageSrc(documentId, page.page_no)}
                  alt={`Page ${page.page_no} of the uploaded invoice`}
                  width={page.width}
                  height={page.height}
                  draggable={false}
                  className="ring-line h-auto w-full bg-white shadow-sm ring-1 transition-transform"
                  style={{ transform: `rotate(${rotation}deg)` }}
                />
              </TransformComponent>
            </div>
          </>
        )}
      </TransformWrapper>
      {pages.length > 1 && (
        <ol
          className="border-line relative flex gap-2 overflow-x-auto border-t p-2"
          aria-label="Pages"
        >
          {pages.map((p) => (
            <li key={p.page_no}>
              <button
                type="button"
                onClick={() => setCurrent(p.page_no)}
                aria-current={p.page_no === page.page_no ? "page" : undefined}
                aria-label={`Show page ${p.page_no}${p.kind === "other" ? " (skipped: no invoice content)" : ""}`}
                className={cn(
                  "block w-14 shrink-0 overflow-hidden rounded-sm border-2 bg-white",
                  p.page_no === page.page_no
                    ? "border-accent"
                    : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pageSrc(documentId, p.page_no)}
                  alt=""
                  width={56}
                  height={Math.round((56 * p.height) / p.width)}
                  loading="lazy"
                />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
