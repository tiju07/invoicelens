import type { PipelineEvent } from "@/lib/api/backend";

/* Plain-English text for each pipeline event. Shared by the live stage list and the walkthrough. */

const BACKEND_NAMES: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "the fine-tuned model",
  fake: "the offline demo model",
};

export function describe(e: PipelineEvent): string {
  const d = e.data;
  switch (e.event) {
    case "stage":
      if (d.stage === "rendering") return "Rendering pages";
      if (d.stage === "extracting" && d.backend === "vllm_vlm")
        return "Reading the invoice with the fine-tuned model (if it was idle, it starts up first, so this step takes longer)";
      if (d.stage === "extracting")
        return `Reading the invoice with ${BACKEND_NAMES[String(d.backend)] ?? d.backend}`;
      if (d.stage === "repairing")
        return `Asking the model to fix ${d.failed_checks} problem${d.failed_checks === 1 ? "" : "s"}`;
      if (d.stage === "cross-checking") return "Cross-checking with a second model";
      return String(d.stage);
    case "extracted":
      return d.qr_found ? "Read the invoice and found a signed e-invoice QR" : "Read the invoice";
    case "validated":
      return d.errors
        ? `Checked: ${d.errors} problem${d.errors === 1 ? "" : "s"} found`
        : "Checked: everything adds up";
    case "repaired":
      return d.kept ? "Fixed the flagged values" : "The retry did not fix it; a reviewer will";
    case "routed":
      return d.status === "approved" ? "Approved automatically" : "Ready for review";
    case "error":
      return String(d.message ?? "Processing failed");
    default:
      return e.event;
  }
}
