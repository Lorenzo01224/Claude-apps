"""Collega i pezzi: cartelle, database, finestra."""

import logging
import sys

from PySide6.QtWidgets import QApplication, QMessageBox

from pfm.db.connection import connect
from pfm.db.migrator import migrate
from pfm.paths import AppPaths, default_paths
from pfm.ui.main_window import MainWindow


def prepare_database(paths: AppPaths) -> int:
    """Crea cartelle e database se mancano. Restituisce la versione dello schema."""
    paths.create_folders()
    connection = connect(paths.database)
    try:
        return migrate(connection, paths.backups)
    finally:
        connection.close()


def main() -> int:
    application = QApplication(sys.argv)
    paths = default_paths()
    try:
        paths.create_folders()
        logging.basicConfig(
            filename=paths.logs / "pfm.log",
            encoding="utf-8",
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(message)s",
        )
        schema_version = prepare_database(paths)
    except Exception as error:  # senza console l'errore va mostrato a video
        logging.exception("Avvio fallito")
        QMessageBox.critical(None, "Impossibile avviare il programma", str(error))
        return 1

    window = MainWindow(paths.database, schema_version)
    window.show()
    return application.exec()
