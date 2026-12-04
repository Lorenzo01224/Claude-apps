"""Aggiornamento della struttura del database.

Ogni file NNN_nome.sql in `migrations` porta il database dalla versione
NNN-1 alla versione NNN. La versione attuale è scritta nel database stesso
(PRAGMA user_version).
"""

import sqlite3
from datetime import datetime
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


class MigrationError(Exception):
    """Il database non può essere portato alla versione richiesta."""


def current_version(connection: sqlite3.Connection) -> int:
    return connection.execute("PRAGMA user_version").fetchone()[0]


def load_migrations(folder: Path = MIGRATIONS_DIR) -> list[tuple[int, Path]]:
    """Elenca le migrazioni in ordine e controlla che non ne manchino."""
    migrations = sorted((int(f.name.split("_")[0]), f) for f in folder.glob("*.sql"))
    numbers = [number for number, _ in migrations]
    if not numbers or numbers != list(range(1, len(numbers) + 1)):
        raise MigrationError(f"Migrazioni mancanti o non in sequenza in {folder}")
    return migrations


def backup_database(connection: sqlite3.Connection, backups: Path) -> Path:
    """Copia il database con la funzione di backup di SQLite."""
    backups.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    target = backups / f"pfm-v{current_version(connection)}-{stamp}.db"
    copy = sqlite3.connect(target)
    try:
        connection.backup(copy)
    finally:
        copy.close()
    return target


def migrate(
    connection: sqlite3.Connection,
    backups: Path,
    folder: Path = MIGRATIONS_DIR,
) -> int:
    """Applica le migrazioni mancanti e restituisce la versione finale.

    O riescono tutte, o il database resta com'era.
    """
    migrations = load_migrations(folder)
    latest = migrations[-1][0]
    version = current_version(connection)

    if version > latest:
        raise MigrationError(
            f"Il database è alla versione {version}, questo programma arriva alla "
            f"{latest}. Usa una versione più recente del programma."
        )
    if version == latest:
        return version
    if version > 0:  # un database appena creato non ha nulla da salvare
        backup_database(connection, backups)

    script = ["BEGIN;"]
    for number, path in migrations:
        if number > version:
            script.append(path.read_text(encoding="utf-8"))
            script.append(f"PRAGMA user_version = {number};")
    script.append("COMMIT;")

    try:
        connection.executescript("\n".join(script))
    except sqlite3.Error as error:
        if connection.in_transaction:
            connection.execute("ROLLBACK")
        raise MigrationError(f"Aggiornamento del database fallito: {error}") from error
    return latest
