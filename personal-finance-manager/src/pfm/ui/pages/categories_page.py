from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QCheckBox, QHBoxLayout, QPushButton, QTreeWidget, QTreeWidgetItem, QVBoxLayout, QWidget,
)

from pfm.domain.models import CATEGORY_KINDS, Category
from pfm.services.categories import CategoryService
from pfm.ui.dialogs.category_dialog import CategoryDialog
from pfm.ui.helpers import confirm, try_action

ID_ROLE = Qt.ItemDataRole.UserRole


class CategoriesPage(QWidget):
    def __init__(self, service: CategoryService, parent=None) -> None:
        super().__init__(parent)
        self.service = service

        self.tree = QTreeWidget()
        self.tree.setHeaderLabels(["Categoria"])
        self.tree.itemSelectionChanged.connect(self._update_buttons)

        self.new_button = QPushButton("Nuova categoria")
        self.sub_button = QPushButton("Nuova sottocategoria")
        self.rename_button = QPushButton("Rinomina")
        self.archive_button = QPushButton("Archivia")
        self.delete_button = QPushButton("Elimina")
        self.new_button.clicked.connect(self.new)
        self.sub_button.clicked.connect(self.new_sub)
        self.rename_button.clicked.connect(self.rename)
        self.archive_button.clicked.connect(self.toggle_archived)
        self.delete_button.clicked.connect(self.delete)
        self.show_archived = QCheckBox("Mostra archiviate")
        self.show_archived.toggled.connect(self.refresh)

        toolbar = QHBoxLayout()
        for button in (
            self.new_button, self.sub_button, self.rename_button,
            self.archive_button, self.delete_button,
        ):
            toolbar.addWidget(button)
        toolbar.addStretch()
        toolbar.addWidget(self.show_archived)

        layout = QVBoxLayout(self)
        layout.addLayout(toolbar)
        layout.addWidget(self.tree)
        self.refresh()

    def refresh(self) -> None:
        categories = self.service.get_all(self.show_archived.isChecked())
        self.tree.clear()
        groups = {}
        for kind, label in CATEGORY_KINDS.items():
            groups[kind] = QTreeWidgetItem(self.tree, [label])
            groups[kind].setFlags(Qt.ItemFlag.ItemIsEnabled)  # i gruppi non si selezionano
        items = {}
        # Prima le categorie principali, poi le sottocategorie.
        for category in sorted(categories, key=lambda c: (c.parent_id is not None, c.id)):
            owner = items.get(category.parent_id) or groups[category.kind]
            text = category.name + ("  (archiviata)" if category.archived else "")
            item = QTreeWidgetItem(owner, [text])
            item.setData(0, ID_ROLE, category.id)
            items[category.id] = item
        self.tree.expandAll()
        self._update_buttons()

    def selected(self) -> Category | None:
        items = self.tree.selectedItems()
        if not items or items[0].data(0, ID_ROLE) is None:
            return None
        return self.service.get(items[0].data(0, ID_ROLE))

    def new(self) -> None:
        category = self.selected()
        kind = category.kind if category else "expense"
        if CategoryDialog(self.service, kind=kind, parent=self).exec():
            self.refresh()

    def new_sub(self) -> None:
        category = self.selected()
        if category and CategoryDialog(self.service, parent_category=category, parent=self).exec():
            self.refresh()

    def rename(self) -> None:
        category = self.selected()
        if category and CategoryDialog(self.service, category=category, parent=self).exec():
            self.refresh()

    def toggle_archived(self) -> None:
        category = self.selected()
        if category:
            action = self.service.restore if category.archived else self.service.archive
            try_action(self, lambda: action(category.id))
            self.refresh()

    def delete(self) -> None:
        category = self.selected()
        if category and confirm(self, f"Eliminare definitivamente «{category.name}»?"):
            try_action(self, lambda: self.service.delete(category.id))
            self.refresh()

    def _update_buttons(self) -> None:
        category = self.selected()
        for button in (self.rename_button, self.archive_button, self.delete_button):
            button.setEnabled(category is not None)
        self.sub_button.setEnabled(
            category is not None and category.parent_id is None and not category.archived
        )
        self.archive_button.setText("Ripristina" if category and category.archived else "Archivia")
