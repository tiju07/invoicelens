"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";

import { Progress } from "@/components/ui/progress";
import { useLimits } from "@/lib/hooks/use-me";
import { cn } from "@/lib/utils";

import { StageList } from "./stage-list";
import { uploadFile } from "./upload-file";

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
  if (code === "file-invalid-type") return `${r.file.name} isn't a PDF, JPEG or PNG.`;
  return `${r.file.name}: ${r.errors[0]?.message ?? "can't be uploaded."}`;
}

function formatSize(bytes: number) {
  return bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

export function Dropzone() {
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
      uploadFile(file, (p) => update(key, { progress: p }))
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
            "bg-card flex min-h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors",
            "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
            isDragActive ? "border-primary bg-accent" : "hover:border-primary/60",
          ),
        })}
      >
        <input {...getInputProps({ "aria-label": "Choose invoice files" })} />
        <FileUp aria-hidden className="text-primary size-8" />
        <p className="font-medium">
          {isDragActive ? "Drop to upload" : "Drop invoices here, or choose files"}
        </p>
        <p id="dropzone-help" className="text-muted-foreground text-sm">
          PDF, JPEG or PNG, up to {maxMb} MB and {limits.data?.max_pages ?? 5} pages each. Phone
          photos work too.
        </p>
      </div>
      {rejections.length > 0 && (
        <ul role="alert" className="text-error flex flex-col gap-1 text-sm">
          {rejections.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <ul aria-label="Uploads" className="flex flex-col gap-3">
          {items.map((it) => (
            <li key={it.key} className="bg-card rounded-lg border p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{it.name}</span>
                <span className="text-muted-foreground num shrink-0 text-xs">
                  {formatSize(it.size)}
                </span>
              </div>
              {it.error ? (
                <p role="alert" className="text-error mt-2 text-sm">
                  {it.error}
                </p>
              ) : it.documentId ? (
                <div className="mt-3">
                  {it.duplicate && (
                    <p className="text-muted-foreground mb-2 text-sm">
                      Already uploaded; showing the earlier result.
                    </p>
                  )}
                  <StageList documentId={it.documentId} />
                </div>
              ) : (
                <Progress
                  value={it.progress * 100}
                  className="mt-3"
                  aria-label={`Uploading ${it.name}`}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
