"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileUp, Lock } from "lucide-react";
import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";

import { Progress, cn } from "@/design-system";
import { backend } from "@/lib/api/impl";
import { useLimits } from "@/lib/hooks/use-me";

import { StageList } from "./stage-list";

type Item = {
  key: string;
  name: string;
  size: number;
  progress: number;
  documentId?: string;
  duplicate?: boolean;
  error?: string;
};

const ACCEPT = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
};

function rejectionMessage(r: FileRejection, maxMb: number): string {
  const code = r.errors[0]?.code;
  if (code === "file-too-large") return `${r.file.name} is larger than ${maxMb} MB.`;
  if (code === "file-invalid-type") return `${r.file.name} is not a PDF, JPEG or PNG.`;
  return `${r.file.name}: ${r.errors[0]?.message ?? "cannot be uploaded."}`;
}

function formatSize(bytes: number) {
  return bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

/** The static demo has no model to read an arbitrary file, so uploading is turned off there. */
function UploadsOff() {
  return (
    <div className="border-line-strong bg-bg-subtle grid min-h-40 place-items-center gap-3 rounded-lg border border-dashed p-6 text-center">
      <span className="border-line bg-surface-2 text-fg-muted grid size-10 place-items-center rounded-lg border">
        <Lock aria-hidden className="size-5" />
      </span>
      <div className="grid max-w-md gap-1">
        <p className="text-fg font-medium">Uploads are turned off in this demo</p>
        <p className="text-fg-muted text-sm text-pretty">
          There is no model behind the static demo to read a new file. Run one of the samples below
          instead: each one replays the real pipeline&apos;s recorded run.
        </p>
      </div>
      <a
        href="#samples"
        className="text-accent-ink text-sm font-medium underline-offset-4 hover:underline"
      >
        Go to the samples
      </a>
    </div>
  );
}

export function Dropzone() {
  return backend.mode === "static" ? <UploadsOff /> : <LiveDropzone />;
}

function LiveDropzone() {
  const limits = useLimits();
  const maxMb = limits.data?.max_upload_mb ?? 10;
  const queryClient = useQueryClient();
  const [items, setItems] = useState<Item[]>([]);
  const [rejections, setRejections] = useState<string[]>([]);

  const update = (key: string, patch: Partial<Item>) =>
    setItems((all) => all.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const onDrop = (accepted: File[], rejected: FileRejection[]) => {
    setRejections(rejected.map((r) => rejectionMessage(r, maxMb)));
    for (const file of accepted) {
      const key = `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`;
      setItems((all) => [{ key, name: file.name, size: file.size, progress: 0 }, ...all]);
      backend
        .upload(file, (p) => update(key, { progress: p }))
        .then((res) => {
          update(key, { progress: 1, documentId: res.document.id, duplicate: res.duplicate });
          void queryClient.invalidateQueries({ queryKey: ["documents"] });
        })
        .catch((e: Error) => update(key, { error: e.message }));
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPT,
    maxSize: maxMb * 1024 * 1024,
    multiple: true,
  });

  return (
    <div className="flex flex-col gap-4">
      <div
        {...getRootProps({
          "aria-describedby": "dropzone-help",
          className: cn(
            "flex min-h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-bg-subtle p-6 text-center transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            isDragActive ? "border-accent bg-accent-soft" : "hover:border-fg-faint",
          ),
        })}
      >
        <input {...getInputProps({ "aria-label": "Choose invoice files" })} />
        <span className="border-line bg-surface text-fg-2 grid size-10 place-items-center rounded-lg border">
          <FileUp aria-hidden className="size-5" />
        </span>
        <p className="text-fg font-medium">
          {isDragActive ? "Drop to upload" : "Drop invoices here, or choose files"}
        </p>
        <p id="dropzone-help" className="text-fg-muted text-sm">
          PDF, JPEG or PNG, up to {maxMb} MB and {limits.data?.max_pages ?? 5} pages each. Phone
          photos work too.
        </p>
      </div>
      {rejections.length > 0 && (
        <ul role="alert" className="text-danger flex flex-col gap-1 text-sm">
          {rejections.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <ul aria-label="Uploads" className="flex flex-col gap-3">
          {items.map((it) => (
            <li key={it.key} className="border-line bg-surface rounded-lg border p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{it.name}</span>
                <span className="text-fg-muted tabular shrink-0 text-xs">
                  {formatSize(it.size)}
                </span>
              </div>
              {it.error ? (
                <p role="alert" className="text-danger mt-2 text-sm">
                  {it.error}
                </p>
              ) : it.documentId ? (
                <div className="mt-3">
                  {it.duplicate && (
                    <p className="text-fg-muted mb-2 text-sm">
                      Already uploaded; showing the earlier result.
                    </p>
                  )}
                  <StageList documentId={it.documentId} />
                </div>
              ) : (
                <Progress
                  value={it.progress * 100}
                  className="mt-3"
                  label={`Uploading ${it.name}`}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
