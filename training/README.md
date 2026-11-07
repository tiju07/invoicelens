# Fine-tuning an open VLM

Fine-tune a small open vision-language model on the synthetic invoices. It then serves as the
`vllm_vlm` backend: same prompt, same schema and same validators as the Claude backends.

Every paid step prints its cost and asks first. GPU prices come from https://modal.com/pricing
(read 2026-11-07), per GPU-second: L4 $0.000222, L40S $0.000542, A100-80GB $0.000694.

## Steps

| Step | Command | Cost |
| --- | --- | --- |
| 1. Build the dataset (2,000 train, 200 val) | `make dataset` | free |
| 2. Check the training code on CPU with a tiny model | `make train-smoke` | free |
| 3. Measure throughput: 10 steps on the real GPU | `make train-calibrate` | capped at 20 min (L40S ≤ $0.65) |
| 4. Full run; the estimate uses step 3's measured samples/s | `make train` | printed before it starts |
| 5. Merge the adapter, quantise to FP8 | `make train-merge` | minutes of L40S |
| 6. Point the endpoint at the model, deploy | `uv run python promote.py <run>/merged-fp8`, `make serve-deploy` | idle = $0 |
| 7. Benchmark (cold start, concurrency 1/4/16) | `make serve-bench` | asks first |
| 8. Accuracy on the same test sets as every backend | `cd evals && uv run python run.py --backend vllm_vlm --estimate` | asks first |

Pass another config with `CONFIG=configs/qwen35-9b-qlora.yaml` (QLoRA on one A100 80 GB).

## Choices

- **Base models.** `Qwen/Qwen3.5-2B` with LoRA (bf16), and `Qwen/Qwen3.5-9B` with QLoRA (4-bit
  NF4) for comparison. Both are Apache-2.0. vLLM lists `Qwen3_5ForConditionalGeneration` with image
  input. A zero-shot pilot of the base models first tells us how much fine-tuning adds:
  `promote.py hf:Qwen/Qwen3.5-2B`, then deploy and evaluate.
- **Target.** The completion is the exact `Extraction` JSON the API backends return, with amounts
  as JSON numbers. vLLM's guided decoding enforces that schema at inference.
- **Images.** Up to 1,280 visual tokens per page (`max_pixels`): enough for 8 pt text on an A4
  page sent at 1,568 px, the same size the other backends get.
- **Evaluation during training.** After each epoch, the trainer generates on 40 validation
  documents and scores them with `evals/metrics.py`, the benchmark's own field F1. Early stopping
  uses validation loss. The seed is fixed.
- **Data hygiene.** Train and validation use seen templates only. `manifests/<name>.jsonl`
  records every image hash. `evals/check_leakage.py` fails CI if any of them appears in a test
  set. Real invoices are never written here.
- **Tracking.** Runs log to MLflow. On Modal they log to a file store on the models volume:
  `modal volume get invoicelens-models mlruns ./mlruns`, then `mlflow ui --backend-store-uri ./mlruns`.
- **Registering.** After evaluation, `python -m scripts.register model <run.json> --quantization
  fp8 --eval <summary.json>` (in the api container) adds the run to the Models page.

No GPU at Modal? See [runpod.md](runpod.md) for any SSH-able GPU box.
