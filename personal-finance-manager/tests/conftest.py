"""Preparazione comune ai test: ognuno usa un database nuovo e temporaneo."""

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")  # nessuna finestra a video

from pfm.app import prepare_database
from pfm.db.connection import connect
from pfm.paths import AppPaths
from pfm.repositories.accounts import AccountRepository
from pfm.repositories.categories import CategoryRepository
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService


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
