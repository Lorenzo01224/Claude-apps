from pfm.domain.errors import ValidationError
from pfm.domain.models import CATEGORY_KINDS, Category
from pfm.repositories.categories import CategoryRepository
from pfm.services.names import clean_name, ensure_free


class CategoryService:
    """Categorie su due livelli: categoria e sottocategoria."""

    def __init__(self, repository: CategoryRepository) -> None:
        self.repository = repository

    def get_all(self, include_archived: bool = False) -> list[Category]:
        return [c for c in self.repository.all() if include_archived or not c.archived]

    def get(self, category_id: int) -> Category:
        category = self.repository.get(category_id)
        if category is None:
            raise ValidationError("La categoria non esiste più.")
        return category

    def create(self, name: str, kind: str, parent_id: int | None = None) -> int:
        name = clean_name(name)
        if kind not in CATEGORY_KINDS:
            raise ValidationError("Gruppo di categoria non valido.")
        if parent_id is not None:
            parent = self.get(parent_id)
            if parent.parent_id is not None:
                raise ValidationError("Una sottocategoria non può averne altre.")
            if parent.archived:
                raise ValidationError("La categoria principale è archiviata.")
            if parent.kind != kind:
                raise ValidationError("La sottocategoria deve stare nello stesso gruppo.")
        self._ensure_free_among_siblings(name, kind, parent_id)
        return self.repository.add(Category(name=name, kind=kind, parent_id=parent_id))

    def rename(self, category_id: int, name: str) -> None:
        category = self.get(category_id)
        name = clean_name(name)
        self._ensure_free_among_siblings(name, category.kind, category.parent_id, category_id)
        self.repository.rename(category_id, name)

    def archive(self, category_id: int) -> None:
        """Archivia la categoria e le sue sottocategorie."""
        self.get(category_id)
        self.repository.archive_with_children(category_id)

    def restore(self, category_id: int) -> None:
        category = self.get(category_id)
        if category.parent_id is not None and self.get(category.parent_id).archived:
            raise ValidationError("Ripristina prima la categoria principale.")
        self.repository.restore(category_id)

    def delete(self, category_id: int) -> None:
        category = self.get(category_id)
        if self.repository.is_used(category_id):
            raise ValidationError(
                f"«{category.name}» ha movimenti o sottocategorie: puoi solo archiviarla."
            )
        self.repository.delete(category_id)

    def _ensure_free_among_siblings(self, name, kind, parent_id, ignore_id=None) -> None:
        ensure_free(
            name,
            (
                c.name
                for c in self.repository.all()
                if c.kind == kind and c.parent_id == parent_id and c.id != ignore_id
            ),
        )
