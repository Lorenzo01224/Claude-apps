"""Regole comuni sui nomi."""

from collections.abc import Iterable

from pfm.domain.errors import ValidationError


def clean_name(name: str) -> str:
    """Toglie gli spazi in più e rifiuta i nomi vuoti."""
    cleaned = " ".join(name.split())
    if not cleaned:
        raise ValidationError("Il nome è obbligatorio.")
    return cleaned


def ensure_free(name: str, existing: Iterable[str]) -> None:
    """«Banca» e «banca» sono lo stesso nome."""
    if name.casefold() in {other.casefold() for other in existing}:
        raise ValidationError(
            f"Esiste già «{name}» (controlla anche tra gli elementi archiviati)."
        )
