"""The fine-tuned open VLM, served by vLLM (OpenAI-compatible) on a scale-to-zero GPU.

The JSON schema goes in as `response_format`, which vLLM enforces with guided decoding, so the
output always parses. The first request after the endpoint scales to zero waits for a cold start,
hence the long timeout.
"""

from decimal import Decimal

import openai

from app.backends.base import BackendUnavailableError
from app.backends.openai_compat import OpenAICompatibleVLM
from app.config import get_settings


class VllmVLM(OpenAICompatibleVLM):
    name = "vllm_vlm"

    def __init__(self) -> None:
        s = get_settings()
        if not (s.vllm_base_url and s.vllm_model):
            raise BackendUnavailableError("VLLM_BASE_URL or VLLM_MODEL is not set")
        self.model = s.vllm_model
        self.gpu_usd_per_s = s.vllm_gpu_usd_per_hour / 3600
        self.client = openai.AsyncOpenAI(
            base_url=f"{s.vllm_base_url.rstrip('/')}/v1",
            api_key=s.vllm_api_key.get_secret_value() if s.vllm_api_key else "none",
            timeout=15 * 60,  # cold start: container start + model load
            max_retries=1,
        )

    def cost(
        self, model: str, input_tokens: int, output_tokens: int, latency_ms: int
    ) -> Decimal | None:
        # Per-request upper bound: the GPU's price for this request's wall time at concurrency 1.
        # The benchmark reports cost from measured throughput instead (serving/bench.py).
        return (self.gpu_usd_per_s * Decimal(latency_ms) / 1000).quantize(Decimal("0.000001"))
