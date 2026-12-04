"""Collega i pezzi: cartelle, database, finestra."""

import logging
import sys

from PySide6.QtCore import QLibraryInfo, QLocale, QTranslator
from PySide6.QtWidgets import QApplication, QMessageBox

from pfm.db.connection import connect
from pfm.db.migrator import backup_database, migrate
from pfm.paths import AppPaths, default_paths
from pfm.repositories.accounts import AccountRepository
from pfm.repositories.categories import CategoryRepository
from pfm.repositories.transactions import TransactionRepository
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService
from pfm.services.importing import ImportService
from pfm.services.transactions import TransactionService
from pfm.ui.main_window import MainWindow


def prepare_database(paths: AppPaths) -> int:
    """Crea cartelle e database se mancano. Restituisce la versione dello schema."""
    paths.create_folders()
    connection = connect(paths.database)
    try:
        return migrate(connection, paths.backups)
    finally:
        connection.close()


def use_italian(application: QApplication) -> None:
    """Traduce i pulsanti standard di Qt (Salva, Annulla, Sì, No)."""
    QLocale.setDefault(QLocale(QLocale.Language.Italian, QLocale.Country.Italy))
    translator = QTranslator(application)
    folder = QLibraryInfo.path(QLibraryInfo.LibraryPath.TranslationsPath)
    if translator.load("qtbase_it", folder):
        application.installTranslator(translator)


def show_unexpected_error(kind, error, traceback) -> None:
    """Ultima rete di sicurezza: registra l'errore e avvisa l'utente."""
    logging.error("Errore imprevisto", exc_info=(kind, error, traceback))
    QMessageBox.critical(None, "Errore imprevisto", f"{kind.__name__}: {error}")


def main() -> int:
    # «--verifica»: avvia tutto, poi esce subito senza mostrare finestre.
    # Serve a verifica.bat per controllare che l'eseguibile parta davvero.
    self_check = "--verifica" in sys.argv
    application = QApplication(sys.argv)
    use_italian(application)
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
        if self_check:
            return 1  # nessun messaggio a video: nessuno può chiuderlo
        QMessageBox.critical(None, "Impossibile avviare il programma", str(error))
        return 1

    sys.excepthook = show_unexpected_error
    connection = connect(paths.database)
    try:
        accounts = AccountService(AccountRepository(connection))
        categories = CategoryRepository(connection)
        transactions = TransactionRepository(connection)
        window = MainWindow(
            accounts,
            CategoryService(categories),
            TransactionService(transactions, categories),
            ImportService(
                accounts, transactions, categories,
                backup=lambda: backup_database(connection, paths.backups),
            ),
            paths.database,
            schema_version,
        )
        if self_check:
            return 0
        window.show()
        return application.exec()
    finally:
        connection.close()
