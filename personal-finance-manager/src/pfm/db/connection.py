"""Apertura del database."""

import sqlite3
from pathlib import Path


def connect(database: Path | str) -> sqlite3.Connection:
    """Apre il database (se non esiste, SQLite lo crea).

    isolation_level=None significa che le transazioni le apriamo e chiudiamo
    noi, scrivendo BEGIN e COMMIT: nessun salvataggio "di nascosto".
    """
    connection = sqlite3.connect(database, isolation_level=None)
    connection.row_factory = sqlite3.Row  # righe leggibili per nome di colonna
    connection.execute("PRAGMA foreign_keys = ON")  # di default è spento
    return connection
