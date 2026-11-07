"""Azure OpenAI vision backend (v1's provider), with strict JSON-schema structured outputs."""

from decimal import Decimal

import openai

from app.backends.base import BackendUnavailableError
from app.backends.openai_compat import OpenAICompatibleVLM
from app.config import get_settings
from app.pricing import cost_usd


class AzureOpenAIVLM(OpenAICompatibleVLM):
    name = "azure_openai_vlm"

    def __init__(self) -> None:
        s = get_settings()
        if not (s.azure_openai_endpoint and s.azure_openai_api_key and s.azure_openai_deployment):
            raise BackendUnavailableError("Azure OpenAI endpoint, key or deployment is not set")
        self.model = s.azure_openai_deployment
        self.client = openai.AsyncAzureOpenAI(
            azure_endpoint=s.azure_openai_endpoint,
            api_key=s.azure_openai_api_key.get_secret_value(),
            api_version=s.azure_openai_api_version,
        )

    def cost(
        self, model: str, input_tokens: int, output_tokens: int, latency_ms: int
    ) -> Decimal | None:
        # Azure prices depend on the deployment's model and region; None until one is on file.
        return cost_usd(model, input_tokens, output_tokens)
