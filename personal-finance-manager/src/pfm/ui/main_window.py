"""Finestra principale: menu a sinistra, pagina scelta a destra."""

from pathlib import Path

from PySide6.QtWidgets import QHBoxLayout, QListWidget, QMainWindow, QStackedWidget, QWidget

from pfm import __version__
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService
from pfm.ui.pages.accounts_page import AccountsPage
from pfm.ui.pages.categories_page import CategoriesPage


class MainWindow(QMainWindow):
    def __init__(
        self,
        accounts: AccountService,
        categories: CategoryService,
        database: Path,
        schema_version: int,
    ) -> None:
        super().__init__()
        self.setWindowTitle(f"Personal Finance Manager {__version__}")
        self.resize(1000, 650)

        self.accounts_page = AccountsPage(accounts)
        self.categories_page = CategoriesPage(categories)

        self.menu = QListWidget()
        self.menu.setFixedWidth(160)
        self.pages = QStackedWidget()
        for title, page in (("Conti", self.accounts_page), ("Categorie", self.categories_page)):
            self.menu.addItem(title)
            self.pages.addWidget(page)
        self.menu.currentRowChanged.connect(self.pages.setCurrentIndex)
        self.menu.setCurrentRow(0)

        central = QWidget()
        layout = QHBoxLayout(central)
        layout.addWidget(self.menu)
        layout.addWidget(self.pages)
        self.setCentralWidget(central)

        self.statusBar().showMessage(f"Dati: {database}  |  schema {schema_version}")
