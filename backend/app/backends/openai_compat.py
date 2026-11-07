"""Backends that speak the OpenAI chat API with JSON-schema structured outputs: Azure OpenAI and
the self-hosted vLLM server (where the schema drives guided decoding)."""

from decimal import Decimal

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
from app.schemas.draft import Extraction


class OpenAICompatibleVLM:
    name = "openai_compatible"
    client: openai.AsyncOpenAI
    model: str

    def cost(
        self, model: str, input_tokens: int, output_tokens: int, latency_ms: int
    ) -> Decimal | None:
        return None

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
                    model=self.model,
                    messages=messages,  # type: ignore[arg-type]
                    response_format=Extraction,
                )
        except (
            openai.RateLimitError,
            openai.APITimeoutError,
            openai.APIConnectionError,
            openai.InternalServerError,
        ) as e:
            raise BackendTransientError(str(e)) from e
        except openai.AuthenticationError as e:
            raise BackendUnavailableError(f"{self.name}: the API key was rejected") from e
        msg = resp.choices[0].message
        u = resp.usage
        tokens_in = u.prompt_tokens if u else 0
        tokens_out = u.completion_tokens if u else 0
        return BackendResult(
            extraction=msg.parsed,
            model=resp.model,
            input_tokens=tokens_in,
            output_tokens=tokens_out,
            cost_usd=self.cost(resp.model, tokens_in, tokens_out, sw.ms),
            latency_ms=sw.ms,
            notes=["refused"] if msg.refusal else [],
        )
