"""Merge a LoRA adapter into its base model, then optionally quantise to FP8 for vLLM.

    uv run python merge_quantize.py configs/qwen35-2b-lora.yaml             # merged bf16
    uv run python merge_quantize.py configs/qwen35-2b-lora.yaml --fp8       # + FP8 (needs a GPU)

Merging removes the adapter indirection (vLLM's LoRA support for vision towers varies by model and
version), and FP8 roughly halves weight memory. Quantisation can cost accuracy, so the quantised
model is benchmarked separately (see evals/README.md).
"""

import argparse
from pathlib import Path

import torch
from peft import PeftModel
from transformers import AutoModelForImageTextToText, AutoProcessor

from train import Config

HERE = Path(__file__).resolve().parent


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("config", type=Path)
    ap.add_argument("--output-root", type=Path, default=HERE.parent / "data" / "models")
    ap.add_argument("--fp8", action="store_true")
    args = ap.parse_args()
    cfg = Config.load(args.config)
    out = args.output_root / cfg.name
    base = AutoModelForImageTextToText.from_pretrained(cfg.base_model, dtype=torch.bfloat16)
    merged = PeftModel.from_pretrained(base, str(out / "adapter")).merge_and_unload()
    processor = AutoProcessor.from_pretrained(str(out / "adapter"))
    merged.save_pretrained(str(out / "merged"))
    processor.save_pretrained(str(out / "merged"))
    print(f"merged -> {out / 'merged'}")
    if not args.fp8:
        return
    from llmcompressor import oneshot
    from llmcompressor.modifiers.quantization import QuantizationModifier

    # Dynamic FP8 needs no calibration data. Keep the vision tower and LM head in bf16: they are
    # small and the most sensitive to quantisation.
    recipe = QuantizationModifier(
        targets="Linear", scheme="FP8_DYNAMIC", ignore=["lm_head", "re:.*visual.*", "re:.*vision.*"]
    )
    oneshot(model=merged, recipe=recipe)
    merged.save_pretrained(str(out / "merged-fp8"), save_compressed=True)
    processor.save_pretrained(str(out / "merged-fp8"))
    print(f"fp8 -> {out / 'merged-fp8'}")


if __name__ == "__main__":
    main()
