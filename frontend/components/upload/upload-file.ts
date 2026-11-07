import type { UploadResult } from "./types";

/** XHR rather than fetch: fetch still can't report upload progress. */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as UploadResult);
      else {
        const detail = (xhr.response as { detail?: unknown } | null)?.detail;
        reject(
          new Error(typeof detail === "string" ? detail : `Upload failed (HTTP ${xhr.status}).`),
        );
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed: check your connection and try again."));
    const body = new FormData();
    body.append("file", file);
    xhr.send(body);
  });
}
