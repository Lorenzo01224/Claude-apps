"""Piccole funzioni usate da più schermate."""

from collections.abc import Callable

from PySide6.QtWidgets import QMessageBox, QWidget

from pfm.domain.errors import ValidationError


def try_action(parent: QWidget, action: Callable[[], object]) -> bool:
    """Esegue un'operazione; se una regola la vieta, mostra il motivo."""
    try:
        action()
    except ValidationError as error:
        QMessageBox.warning(parent, "Operazione non possibile", str(error))
        return False
    return True


def confirm(parent: QWidget, question: str) -> bool:
    answer = QMessageBox.question(
        parent,
        "Conferma",
        question,
        QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        QMessageBox.StandardButton.No,  # «No» è la scelta predefinita
    )
    return answer == QMessageBox.StandardButton.Yes
