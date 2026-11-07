# Training without Modal

Any Linux machine with one NVIDIA GPU and SSH works: RunPod, Lambda, Vast.ai or your own box.
For the 2B LoRA config, use 48 GB (L40S, A6000). For the 9B QLoRA config, use 80 GB (A100, H100).
Rent it yourself, check that provider's price, and stop it when you are done. Nothing here
creates or deletes cloud resources.

```bash
# Local: build the dataset, then copy code + data (only the images the dataset references)
make dataset
rsync -aR --exclude __pycache__ --exclude .venv training evals backend/app gpu:invoicelens/
cd data && jq -r '.images[]' train/synth-v1/*.jsonl | sort -u > files.txt
ls train/synth-v1/*.jsonl >> files.txt
rsync -a --files-from=files.txt . gpu:invoicelens/data/ && rm files.txt

# On the GPU box (Python 3.12 + uv)
cd invoicelens/training && uv sync
uv run python train.py configs/qwen35-2b-lora.yaml --calibrate   # ~10 steps
uv run python train.py configs/qwen35-2b-lora.yaml
uv run python merge_quantize.py configs/qwen35-2b-lora.yaml --fp8

# Serve on the same box (or any GPU host) with the pinned vLLM image
docker build -f ../serving/vllm.Dockerfile -t invoicelens-vllm ../serving
docker run --gpus all -p 8001:8000 -e VLLM_API_KEY=... \
  -v $PWD/../data/models/qwen35-2b-lora-synth-v1/merged-fp8:/model invoicelens-vllm
```

Then set `VLLM_BASE_URL`, `VLLM_API_KEY` and `VLLM_MODEL=invoicelens` in `.env`, and set
`VLLM_GPU_USD_PER_HOUR` to what the box costs, so per-document cost is reported correctly.

Copy `data/models/<run>/` (adapter, run.json, `mlruns` if you use a local MLflow) back before you
release the machine.
