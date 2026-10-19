from decimal import Decimal

import pytest

from words import integer_words, rupees_in_words


@pytest.mark.parametrize(
    ("n", "words"),
    [
        (0, "Zero"),
        (15, "Fifteen"),
        (100, "One Hundred"),
        (1005, "One Thousand Five"),
        (100000, "One Lakh"),
        (2345678, "Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight"),
        (10000000, "One Crore"),
        (1234567890, "One Hundred Twenty Three Crore Forty Five Lakh Sixty Seven Thousand "
         "Eight Hundred Ninety"),
    ],
)  # fmt: skip
def test_integer_words(n: int, words: str) -> None:
    assert integer_words(n) == words


def test_rupees_with_paise() -> None:
    assert rupees_in_words(Decimal("118011.50")) == (
        "Rupees One Lakh Eighteen Thousand Eleven and Fifty Paise Only"
    )
    assert rupees_in_words(Decimal("42.00"), style=2) == "INR Forty Two Only"
