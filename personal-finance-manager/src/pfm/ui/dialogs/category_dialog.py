from PySide6.QtWidgets import QComboBox, QDialog, QDialogButtonBox, QFormLayout, QLineEdit

from pfm.domain.models import CATEGORY_KINDS, Category
from pfm.services.categories import CategoryService
from pfm.ui.helpers import try_action


class CategoryDialog(QDialog):
    """Tre usi: nuova categoria, nuova sottocategoria (parent), rinomina (category)."""

    def __init__(
        self,
        service: CategoryService,
        category: Category | None = None,
        parent_category: Category | None = None,
        kind: str = "expense",
        parent=None,
    ):
        super().__init__(parent)
        self.service = service
        self.category = category
        self.parent_category = parent_category
        self.setMinimumWidth(340)
        if category:
            self.setWindowTitle("Rinomina categoria")
            kind = category.kind
        elif parent_category:
            self.setWindowTitle(f"Nuova sottocategoria di «{parent_category.name}»")
            kind = parent_category.kind
        else:
            self.setWindowTitle("Nuova categoria")

        self.name = QLineEdit(category.name if category else "")
        self.kind = QComboBox()
        for key, label in CATEGORY_KINDS.items():
            self.kind.addItem(label, key)
        self.kind.setCurrentIndex(self.kind.findData(kind))
        self.kind.setEnabled(category is None and parent_category is None)

        buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel
        )
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)

        form = QFormLayout(self)
        form.addRow("Nome", self.name)
        form.addRow("Gruppo", self.kind)
        form.addRow(buttons)

    def accept(self) -> None:
        if try_action(self, self._save):
            super().accept()

    def _save(self) -> None:
        if self.category:
            self.service.rename(self.category.id, self.name.text())
        else:
            parent_id = self.parent_category.id if self.parent_category else None
            self.service.create(self.name.text(), self.kind.currentData(), parent_id)
