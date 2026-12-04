import pytest

from pfm.domain.errors import ValidationError
from pfm.domain.money import format_euro, parse_euro


@pytest.mark.parametrize(
    ("text", "cents"),
    [
        ("0", 0), ("12", 1200), ("12,5", 1250), ("12,05", 1205), ("0,10", 10),
        ("1.234,56", 123456), ("1234,56", 123456), ("1.234", 123400),
        ("-45,99", -4599), ("+3", 300), (" 1.000.000,00 € ", 100000000),
    ],
)
def test_italian_amounts_are_read(text, cents):
    assert parse_euro(text) == cents


@pytest.mark.parametrize(
    "text",
    ["", "abc", "12.50", "1,234.56", "12,345", "1.23.456", "12 34", "--5", "5,", ",5",
     "99999999999999999999"],
)
def test_ambiguous_or_wrong_amounts_are_refused(text):
    with pytest.raises(ValidationError):
        parse_euro(text)


@pytest.mark.parametrize(
    ("cents", "text"),
    [(0, "0,00 €"), (5, "0,05 €"), (-5, "-0,05 €"), (123456789, "1.234.567,89 €")],
)
def test_amounts_are_written_in_italian(cents, text):
    assert format_euro(cents) == text
    assert parse_euro(text) == cents
