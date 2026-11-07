"""Claude vision backend with structured outputs (`messages.parse` -> validated `Extraction`)."""

import anthropic
from anthropic.types.beta import BetaMessageParam, BetaTextBlockParam

from app.backends.base import (
    BackendResult,
    BackendTransientError,
    BackendUnavailableError,
    PageImage,
    RepairRequest,
    Stopwatch,
)
from app.backends.prompt import SYSTEM, USER, previous_json, repair_message
from app.config import get_settings
from app.pricing import cost_usd
from app.schemas.draft import Extraction

# Server-side refusal fallback: if the model declines (invoices should never trigger this),
# the API retries on a fallback model it picks by refusal category.
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class AnthropicVLM:
    name = "anthropic_vlm"

    def __init__(self, model: str | None = None) -> None:
        s = get_settings()
        if s.anthropic_api_key is None:
            raise BackendUnavailableError("ANTHROPIC_API_KEY is not set")
        self.model = model or s.vlm_model_frontier
        self.effort = s.anthropic_effort
        self.client = anthropic.AsyncAnthropic(api_key=s.anthropic_api_key.get_secret_value())

    def _messages(
        self, pages: list[PageImage], repair: RepairRequest | None
    ) -> list[BetaMessageParam]:
        content: list[dict[str, object]] = [
            {
                "type": "image",
                "source": {"type": "base64", "media_type": p.media_type, "data": p.b64()},
            }
            for p in pages
        ]
        content.append({"type": "text", "text": USER})
        messages: list[BetaMessageParam] = [{"role": "user", "content": content}]  # type: ignore[typeddict-item]
        if repair:
            messages.append({"role": "assistant", "content": previous_json(repair)})
            messages.append({"role": "user", "content": repair_message(repair)})
        return messages

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult:
        # Stable system prompt first with a cache breakpoint; images and repair notes vary.
        system: list[BetaTextBlockParam] = [
            {"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}
        ]
        output_config = {"effort": self.effort} if self.effort else anthropic.omit
        try:
            with Stopwatch() as sw:
                resp = await self.client.beta.messages.parse(
                    model=self.model,
                    max_tokens=16000,
                    system=system,
                    messages=self._messages(pages, repair),
                    output_format=Extraction,
                    output_config=output_config,  # type: ignore[arg-type]
                    betas=[FALLBACK_BETA],
                    fallbacks="default",
                )
        except (
            anthropic.RateLimitError,
            anthropic.APITimeoutError,
            anthropic.APIConnectionError,
        ) as e:
            raise BackendTransientError(str(e)) from e
        except anthropic.InternalServerError as e:
            raise BackendTransientError(str(e)) from e
        except anthropic.AuthenticationError as e:
            raise BackendUnavailableError("Anthropic API key was rejected") from e

        u = resp.usage
        cache_write = u.cache_creation_input_tokens or 0
        cache_read = u.cache_read_input_tokens or 0
        notes = []
        if resp.stop_reason == "refusal":
            notes.append(
                f"refused ({resp.stop_details.category if resp.stop_details else 'unknown'})"
            )
        if resp.stop_reason == "max_tokens":
            notes.append("output truncated at max_tokens")
        if resp.model != self.model:
            notes.append(f"served by fallback model {resp.model}")
        return BackendResult(
            extraction=resp.parsed_output if resp.stop_reason == "end_turn" else None,
            model=resp.model,
            input_tokens=u.input_tokens + cache_write + cache_read,
            output_tokens=u.output_tokens,
            cost_usd=cost_usd(resp.model, u.input_tokens, u.output_tokens, cache_write, cache_read),
            latency_ms=sw.ms,
            notes=notes,
        )
