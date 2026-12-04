"""Finestra principale."""

from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QLabel, QMainWindow

from pfm import __version__


class MainWindow(QMainWindow):
    def __init__(self, database: Path, schema_version: int) -> None:
        super().__init__()
        self.setWindowTitle(f"Personal Finance Manager {__version__}")
        self.resize(900, 600)

        message = QLabel(
            "Database pronto.\n\n"
            "Le funzioni (conti, movimenti, importazione) arriveranno "
            "nelle prossime versioni."
        )
        message.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setCentralWidget(message)

        self.statusBar().showMessage(f"Dati: {database}  |  schema {schema_version}")
