"""Azure OpenAI vision backend (v1's provider), with strict JSON-schema structured outputs."""

import openai

from app.backends.base import (
    BackendResult,
    BackendTransientError,
    BackendUnavailableError,
    PageImage,
    RepairRequest,
    Stopwatch,
)
from app.backends.prompt import SYSTEM_IMAGES, USER, previous_json, repair_message
from app.config import get_settings
from app.pricing import cost_usd
from app.schemas.draft import Extraction


class AzureOpenAIVLM:
    name = "azure_openai_vlm"

    def __init__(self) -> None:
        s = get_settings()
        if not (s.azure_openai_endpoint and s.azure_openai_api_key and s.azure_openai_deployment):
            raise BackendUnavailableError("Azure OpenAI endpoint, key or deployment is not set")
        self.deployment = s.azure_openai_deployment
        self.client = openai.AsyncAzureOpenAI(
            azure_endpoint=s.azure_openai_endpoint,
            api_key=s.azure_openai_api_key.get_secret_value(),
            api_version=s.azure_openai_api_version,
        )

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult:
        images = [
            {"type": "image_url", "image_url": {"url": f"data:{p.media_type};base64,{p.b64()}"}}
            for p in pages
        ]
        messages: list[dict[str, object]] = [
            {"role": "system", "content": SYSTEM_IMAGES},
            {"role": "user", "content": [*images, {"type": "text", "text": USER}]},
        ]
        if repair:
            messages += [
                {"role": "assistant", "content": previous_json(repair)},
                {"role": "user", "content": repair_message(repair)},
            ]
        try:
            with Stopwatch() as sw:
                resp = await self.client.chat.completions.parse(
                    model=self.deployment,
                    messages=messages,  # type: ignore[arg-type]
                    response_format=Extraction,
                )
        except (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError) as e:
            raise BackendTransientError(str(e)) from e
        except openai.InternalServerError as e:
            raise BackendTransientError(str(e)) from e
        except openai.AuthenticationError as e:
            raise BackendUnavailableError("Azure OpenAI key was rejected") from e
        msg = resp.choices[0].message
        u = resp.usage
        return BackendResult(
            extraction=msg.parsed,
            model=resp.model,
            input_tokens=u.prompt_tokens if u else 0,
            output_tokens=u.completion_tokens if u else 0,
            # Azure prices depend on the deployment's model and region; see pricing.py.
            cost_usd=cost_usd(resp.model, u.prompt_tokens, u.completion_tokens) if u else None,
            latency_ms=sw.ms,
            notes=["refused"] if msg.refusal else [],
        )
