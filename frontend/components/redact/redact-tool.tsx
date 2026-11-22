"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, EyeOff, FileImage, ImageUp, Plus, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/design-system";
import { backend } from "@/lib/api/impl";

/** A synthetic sample page to try the tool on (same-origin static file in the demo build). */
const SAMPLE_PAGE = "/demo/pages/sample-04-p1.webp";

type Box = { id: number; x: number; y: number; w: number; h: number }; // image pixels

/**
 * Redact in the browser: the original image never leaves this tab. The exported PNG is redrawn
 * from scratch, so boxes are burned in and EXIF (location, device) is dropped.
 */
export function RedactTool() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [name, setName] = useState("");
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const nextId = useRef(1);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !image) return;
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    for (const b of [...boxes, ...(draft ? [draft] : [])]) {
      ctx.fillStyle = "#000";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      if (b.id === selected) {
        ctx.strokeStyle = "#0f766e";
        ctx.lineWidth = Math.max(3, image.naturalWidth / 400);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }
    }
  }, [image, boxes, draft, selected]);

  const toImage = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const scale = (image?.naturalWidth ?? 1) / r.width;
    return { x: (e.clientX - r.left) * scale, y: (e.clientY - r.top) * scale };
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png)$/.test(file.type)) {
      toast.error("Choose a JPEG or PNG. For PDFs, use the command-line redaction script.");
      return;
    }
    loadUrl(URL.createObjectURL(file), file.name.replace(/\.[^.]+$/, ""));
  };

  const loadUrl = (url: string, label: string) => {
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setBoxes([]);
      setSelected(null);
      setName(label);
    };
    img.src = url;
  };

  const exportBlob = () =>
    new Promise<Blob>((resolve, reject) =>
      canvas.current?.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Export failed"))),
        "image/png",
      ),
    );

  const moveSelected = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (selected === null || !image) return;
    const step = (e.altKey ? 2 : 20) * (image.naturalWidth / 1000);
    const d = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!d) return;
    e.preventDefault();
    setBoxes((all) =>
      all.map((b) =>
        b.id !== selected
          ? b
          : e.shiftKey
            ? { ...b, w: Math.max(10, b.w + d[0]!), h: Math.max(10, b.h + d[1]!) }
            : { ...b, x: b.x + d[0]!, y: b.y + d[1]! },
      ),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-11 cursor-pointer sm:h-9">
          <label>
            <ImageUp aria-hidden /> Open an image
            <input
              type="file"
              accept="image/jpeg,image/png"
              className="sr-only"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </label>
        </Button>
        <Button
          variant="ghost"
          className="h-11 sm:h-9"
          onClick={() => loadUrl(SAMPLE_PAGE, "sample-04-phone-photo")}
        >
          <FileImage aria-hidden /> Use a synthetic sample
        </Button>
        {image && (
          <>
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              onClick={() => {
                const id = nextId.current++;
                const w = image.naturalWidth / 4;
                setBoxes((all) => [
                  ...all,
                  {
                    id,
                    x: image.naturalWidth / 2 - w / 2,
                    y: image.naturalHeight / 2 - w / 8,
                    w,
                    h: w / 4,
                  },
                ]);
                setSelected(id);
                canvas.current?.focus();
              }}
            >
              <Plus aria-hidden /> Add box
            </Button>
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              onClick={async () => {
                const blob = await exportBlob();
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `${name}-redacted.png`;
                a.click();
              }}
            >
              <Download aria-hidden /> Download redacted PNG
            </Button>
            {backend.mode === "live" && (
              <Button
                className="h-11 sm:h-9"
                onClick={async () => {
                  try {
                    const blob = await exportBlob();
                    const res = await backend.upload(
                      new File([blob], `${name}-redacted.png`, { type: "image/png" }),
                      () => undefined,
                    );
                    void queryClient.invalidateQueries({ queryKey: ["documents"] });
                    toast.success("Uploaded", {
                      action: {
                        label: "Review",
                        onClick: () => router.push(`/app/review/${res.document.id}`),
                      },
                    });
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Upload failed.");
                  }
                }}
              >
                <Upload aria-hidden /> Upload redacted
              </Button>
            )}
          </>
        )}
      </div>
      {image ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
          <canvas
            ref={canvas}
            tabIndex={0}
            role="img"
            aria-label={`${name}, with ${boxes.length} redaction box${boxes.length === 1 ? "" : "es"}. Arrow keys move the selected box; Shift with arrows resizes it.`}
            className="border-line bg-surface-2 h-auto w-full cursor-crosshair touch-none rounded-lg border"
            onKeyDown={moveSelected}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = toImage(e);
            }}
            onPointerMove={(e) => {
              if (!start.current) return;
              const p = toImage(e);
              const s = start.current;
              setDraft({
                id: 0,
                x: Math.min(s.x, p.x),
                y: Math.min(s.y, p.y),
                w: Math.abs(p.x - s.x),
                h: Math.abs(p.y - s.y),
              });
            }}
            onPointerUp={() => {
              if (draft && draft.w > 4 && draft.h > 4) {
                const id = nextId.current++;
                setBoxes((all) => [...all, { ...draft, id }]);
                setSelected(id);
              }
              start.current = null;
              setDraft(null);
            }}
          />
          <section aria-labelledby="boxes-title" className="flex flex-col gap-2">
            <h2 id="boxes-title" className="text-fg text-sm font-medium">
              Redaction boxes
            </h2>
            {boxes.length === 0 ? (
              <p className="text-fg-muted text-sm">
                Drag across names, phone numbers, addresses and account numbers, or use Add box.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {boxes.map((b, i) => (
                  <li key={b.id} className="flex items-center gap-2">
                    <Button
                      variant={b.id === selected ? "secondary" : "ghost"}
                      className="h-11 flex-1 justify-start sm:h-9"
                      onClick={() => setSelected(b.id)}
                      aria-pressed={b.id === selected}
                    >
                      Box {i + 1}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`Remove box ${i + 1}`}
                      onClick={() => setBoxes((all) => all.filter((x) => x.id !== b.id))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <EmptyState
          icon={<EyeOff className="size-5" aria-hidden />}
          title="Open an invoice image"
          description={
            backend.mode === "static"
              ? "Open a JPEG or PNG, or use a synthetic sample. Everything happens in this browser tab; nothing is uploaded. For PDFs and batches, the repository has backend/scripts/redact.py."
              : "Open a JPEG or PNG. Everything happens in this browser tab until you choose to upload the redacted copy. For PDFs and batches, use backend/scripts/redact.py, which also finds phone numbers, e-mail addresses and account numbers."
          }
        />
      )}
    </div>
  );
}
