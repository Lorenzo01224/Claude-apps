"""Preparazione comune ai test: ognuno usa un database nuovo e temporaneo."""

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")  # nessuna finestra a video

from pfm.app import prepare_database
from pfm.db.connection import connect
from pfm.paths import AppPaths
from pfm.repositories.accounts import AccountRepository
from pfm.repositories.categories import CategoryRepository
from pfm.repositories.transactions import TransactionRepository
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService
from pfm.services.importing import ImportService
from pfm.services.transactions import TransactionService


@pytest.fixture
def connection(tmp_path):
    paths = AppPaths(tmp_path)
    prepare_database(paths)
    connection = connect(paths.database)
    yield connection
    connection.close()


@pytest.fixture
def accounts(connection):
    return AccountService(AccountRepository(connection))


@pytest.fixture
def categories(connection):
    return CategoryService(CategoryRepository(connection))


@pytest.fixture
def transactions(connection):
    return TransactionService(TransactionRepository(connection), CategoryRepository(connection))


@pytest.fixture
def backups():
    return []


@pytest.fixture
def importing(connection, accounts, backups):
    return ImportService(
        accounts,
        TransactionRepository(connection),
        CategoryRepository(connection),
        backup=lambda: backups.append(True),
    )
