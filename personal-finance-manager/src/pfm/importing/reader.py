"""Apre il file e riconosce da quale banca arriva."""

import csv
from pathlib import Path

import openpyxl

from pfm.domain.errors import ValidationError
from pfm.importing import fineco, trade_republic
from pfm.importing.rows import ParsedFile


def read_file(path: Path) -> ParsedFile:
    suffix = path.suffix.lower()
    try:
        if suffix == ".xlsx":
            workbook = openpyxl.load_workbook(path, data_only=True)
            rows = list(workbook.active.iter_rows(values_only=True))
            workbook.close()
            if fineco.find_header(rows) is not None:
                return fineco.parse(rows)
        elif suffix == ".csv":
            with open(path, encoding="utf-8-sig", newline="") as file:
                reader = csv.DictReader(file)
                if trade_republic.REQUIRED <= set(reader.fieldnames or []):
                    return trade_republic.parse(list(reader))
    except ValidationError:
        raise
    except Exception as error:  # file rovinato, bloccato o non leggibile
        raise ValidationError(f"Non riesco a leggere il file: {error}") from error
    raise ValidationError(
        "Formato non riconosciuto. Per ora leggo la lista movimenti Fineco (.xlsx) "
        "e l'esportazione operazioni di Trade Republic (.csv), non modificate."
    )
