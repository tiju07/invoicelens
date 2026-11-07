"""API prices used to compute cost per extraction. Never invent a number here: every entry cites
its official source and the date it was read. Unknown models cost `None` (shown as "n/a").
"""

from dataclasses import dataclass
from decimal import Decimal

MTOK = Decimal(1_000_000)


@dataclass(frozen=True)
class Price:
    input: Decimal
    output: Decimal
    cache_write_5m: Decimal
    cache_read: Decimal
    source: str
    retrieved: str


_ANTHROPIC = "https://platform.claude.com/docs/en/about-claude/pricing"

PRICES: dict[str, Price] = {
    "claude-sonnet-5-5": Price(
        Decimal("2"), Decimal("10"), Decimal("2.50"), Decimal("0.10"), _ANTHROPIC, "2026-10-20"
    ),
    # Prompts up to 100K tokens; invoice prompts are far below that threshold.
    "claude-haiku-5-5": Price(
        Decimal("0.10"),
        Decimal("0.50"),
        Decimal("0.125"),
        Decimal("0.01"),
        _ANTHROPIC,
        "2026-10-20",
    ),
}


def cost_usd(
    model: str,
    input_tokens: int,
    output_tokens: int,
    cache_write_tokens: int = 0,
    cache_read_tokens: int = 0,
) -> Decimal | None:
    p = PRICES.get(model)
    if p is None:
        return None
    return (
        input_tokens * p.input
        + output_tokens * p.output
        + cache_write_tokens * p.cache_write_5m
        + cache_read_tokens * p.cache_read
    ) / MTOK
