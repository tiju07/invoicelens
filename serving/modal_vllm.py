"""Serve the fine-tuned model with vLLM on a Modal GPU that scales to zero.

    modal secret create invoicelens-vllm VLLM_API_KEY=<long random string>
    modal deploy serving/modal_vllm.py        # prints the endpoint URL -> VLLM_BASE_URL in .env

Which model is served: /models/active.txt on the `invoicelens-models` volume (written by
training/promote.py): a run directory such as `qwen35-2b-lora-synth-v1/merged-fp8`, or
`hf:Qwen/Qwen3.5-2B` to serve a base model for the zero-shot pilot. The OpenAI-compatible API
supports JSON-schema structured outputs, which the backend uses for guided decoding.

Cost: an idle endpoint costs nothing; each cold start pays for model loading (measured by
serving/bench.py). Price per GPU-second: https://modal.com/pricing.
"""

import subprocess
from pathlib import Path

import modal

GPU = "L4"  # 24 GB, FP8-capable; a 2B model in FP8 needs ~3 GB of weights
PORT = 8000
MINUTES = 60

image = (
    modal.Image.from_registry("nvidia/cuda:12.9.0-devel-ubuntu22.04", add_python="3.12")
    .entrypoint([])
    .uv_pip_install("vllm==0.33.0")
)
models_vol = modal.Volume.from_name("invoicelens-models", create_if_missing=True)
hf_cache = modal.Volume.from_name("huggingface-cache", create_if_missing=True)
app = modal.App("invoicelens-vllm")


@app.function(
    image=image,
    gpu=GPU,
    volumes={"/models": models_vol, "/root/.cache/huggingface": hf_cache},
    secrets=[modal.Secret.from_name("invoicelens-vllm")],
    scaledown_window=5 * MINUTES,  # stay warm briefly after the last request, then scale to zero
    timeout=20 * MINUTES,
    max_containers=1,  # the demo never needs more; caps spend
)
@modal.concurrent(max_inputs=16)
@modal.web_server(port=PORT, startup_timeout=15 * MINUTES)
def serve() -> None:
    import os

    active = Path("/models/active.txt").read_text().strip()
    # "hf:<repo>" serves a base model straight from Hugging Face (the zero-shot pilot).
    model = active[3:] if active.startswith("hf:") else str(Path("/models") / active)
    # The model path comes from our own volume; `vllm` is on the image's PATH.
    subprocess.Popen(  # noqa: S603
        [  # noqa: S607
            "vllm",
            "serve",
            model,
            "--served-model-name",
            "invoicelens",
            "--host",
            "0.0.0.0",  # noqa: S104 -- inside the container; Modal fronts it with HTTPS + our API key
            "--port",
            str(PORT),
            "--api-key",
            os.environ["VLLM_API_KEY"],
            "--max-model-len",
            "16384",
            "--limit-mm-per-prompt",
            '{"image": 5}',
            "--gpu-memory-utilization",
            "0.90",
        ]
    )
