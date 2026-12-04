"""Prove dell'interfaccia senza mostrare finestre."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from PySide6.QtWidgets import QApplication, QDialogButtonBox, QMessageBox

from pfm import __version__
from pfm.app import use_italian
from pfm.ui.dialogs.account_dialog import AccountDialog
from pfm.ui.dialogs.category_dialog import CategoryDialog
from pfm.ui.main_window import MainWindow


@pytest.fixture(scope="session")
def application():
    return QApplication.instance() or QApplication([])


@pytest.fixture
def window(application, accounts, categories, tmp_path):
    window = MainWindow(accounts, categories, tmp_path / "pfm.db", 2)
    yield window
    window.close()


@pytest.fixture
def warnings(monkeypatch):
    messages = []
    monkeypatch.setattr(QMessageBox, "warning", lambda _p, _t, text: messages.append(text))
    return messages


def test_window_and_menu(window):
    assert __version__ in window.windowTitle()
    assert [window.menu.item(i).text() for i in range(window.menu.count())] == ["Conti", "Categorie"]
    window.menu.setCurrentRow(1)
    assert window.pages.currentWidget() is window.categories_page


def test_account_dialog_stays_open_on_error_then_saves(window, accounts, warnings):
    dialog = AccountDialog(accounts)
    dialog.name.setText("Prova")
    dialog.balance.setText("12.50")
    dialog.accept()
    assert warnings and accounts.get_all() == [] and dialog.result() == 0

    dialog.balance.setText("1.234,50")
    dialog.accept()
    assert dialog.result() == 1
    assert accounts.get_all()[0].opening_balance_cents == 123450

    page = window.accounts_page
    page.refresh()
    assert page.table.item(0, 3).text() == "1.234,50 €"
    assert not page.edit_button.isEnabled()
    page.table.selectRow(0)
    assert page.edit_button.isEnabled()
    page.toggle_archived()
    assert page.table.rowCount() == 0
    page.show_archived.setChecked(True)
    assert page.table.item(0, 5).text() == "Archiviato"


def test_editing_without_changes_keeps_the_account(application, accounts):
    dialog = AccountDialog(accounts)
    dialog.name.setText("Prova")
    dialog.balance.setText("-1.000,01")
    dialog.accept()
    before = accounts.get_all()
    AccountDialog(accounts, before[0]).accept()
    assert accounts.get_all() == before


def test_category_page_and_dialog(window, categories):
    page = window.categories_page
    expenses = page.tree.topLevelItem(0)
    assert (expenses.text(0), expenses.childCount()) == ("Uscite", 11)
    assert not page.rename_button.isEnabled()
    expenses.child(0).setSelected(True)
    assert page.sub_button.isEnabled()

    dialog = CategoryDialog(categories, parent_category=page.selected())
    dialog.name.setText("Affitto")
    dialog.accept()
    page.refresh()
    assert page.tree.topLevelItem(0).child(0).child(0).text(0) == "Affitto"


def test_standard_buttons_are_italian(application):
    use_italian(application)
    box = QDialogButtonBox(QDialogButtonBox.StandardButton.Cancel)
    assert box.button(QDialogButtonBox.StandardButton.Cancel).text().replace("&", "") == "Annulla"


def test_self_check_starts_the_whole_program_and_exits(tmp_path):
    source = Path(__file__).parent.parent / "src"
    environment = os.environ | {
        "PFM_DATA_DIR": str(tmp_path),
        "PYTHONPATH": str(source),
        "QT_QPA_PLATFORM": "offscreen",
    }
    result = subprocess.run(
        [sys.executable, "-m", "pfm", "--verifica"], env=environment, timeout=60
    )
    assert result.returncode == 0
    assert (tmp_path / "data" / "pfm.db").exists()
