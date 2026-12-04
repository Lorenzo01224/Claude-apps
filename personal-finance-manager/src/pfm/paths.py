"""Dove il programma salva i dati dell'utente.

I dati stanno fuori dalla cartella del programma: così aggiornare o
cancellare il programma non li tocca.
"""

import os
from dataclasses import dataclass
from pathlib import Path

APP_FOLDER = "PersonalFinanceManager"


@dataclass(frozen=True)
class AppPaths:
    root: Path

    @property
    def database(self) -> Path:
        return self.root / "data" / "pfm.db"

    @property
    def backups(self) -> Path:
        return self.root / "backups"

    @property
    def logs(self) -> Path:
        return self.root / "logs"

    def create_folders(self) -> None:
        for folder in (self.database.parent, self.backups, self.logs):
            folder.mkdir(parents=True, exist_ok=True)


def default_paths() -> AppPaths:
    """Restituisce le cartelle da usare.

    La variabile d'ambiente PFM_DATA_DIR permette di fare prove con una
    cartella separata, senza toccare i dati veri.
    """
    override = os.environ.get("PFM_DATA_DIR")
    if override:
        return AppPaths(Path(override))
    local_app_data = os.environ.get("LOCALAPPDATA")
    base = Path(local_app_data) if local_app_data else Path.home() / ".local" / "share"
    return AppPaths(base / APP_FOLDER)
