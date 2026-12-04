import sqlite3

import pytest

from pfm.app import prepare_database
from pfm.db.connection import connect
from pfm.db.migrator import MIGRATIONS_DIR, MigrationError, current_version, migrate
from pfm.paths import AppPaths, default_paths


def tables(connection):
    rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    return {row["name"] for row in rows}


def write_migrations(folder, *scripts):
    folder.mkdir(exist_ok=True)
    for number, sql in enumerate(scripts, start=1):
        (folder / f"{number:03}_test.sql").write_text(sql, encoding="utf-8")
    return folder


def test_new_database_gets_all_tables(tmp_path):
    paths = AppPaths(tmp_path / "dati")
    assert prepare_database(paths) == 2
    connection = connect(paths.database)
    assert tables(connection) == {
        "accounts", "categories", "import_profiles",
        "import_batches", "transfers", "transactions",
    }
    connection.close()
    assert list(paths.backups.iterdir()) == []


def test_second_start_keeps_the_data(tmp_path):
    paths = AppPaths(tmp_path)
    prepare_database(paths)
    connection = connect(paths.database)
    connection.execute(
        "INSERT INTO accounts (name, account_type, opening_date) "
        "VALUES ('Prova', 'cash', '2026-01-01')"
    )
    connection.close()

    prepare_database(paths)

    connection = connect(paths.database)
    assert connection.execute("SELECT name FROM accounts").fetchone()["name"] == "Prova"
    connection.close()


def test_foreign_keys_are_enforced(tmp_path):
    paths = AppPaths(tmp_path)
    prepare_database(paths)
    connection = connect(paths.database)
    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO transactions (account_id, booking_date, amount_cents, kind) "
            "VALUES (999, '2026-01-01', -100, 'expense')"
        )
    connection.close()


def test_upgrade_makes_a_backup_of_the_old_database(tmp_path):
    folder = write_migrations(tmp_path / "m", "CREATE TABLE a (x);")
    connection = connect(tmp_path / "t.db")
    migrate(connection, tmp_path / "backup", folder)
    connection.execute("INSERT INTO a VALUES (42)")

    write_migrations(folder, "CREATE TABLE a (x);", "CREATE TABLE b (y);")
    assert migrate(connection, tmp_path / "backup", folder) == 2
    connection.close()

    [backup] = (tmp_path / "backup").iterdir()
    old = connect(backup)
    assert current_version(old) == 1
    assert tables(old) == {"a"}
    assert old.execute("SELECT x FROM a").fetchone()["x"] == 42
    old.close()


def test_failed_migration_changes_nothing(tmp_path):
    folder = write_migrations(
        tmp_path / "m", "CREATE TABLE a (x);", "CREATE TABLE b (y); ERRORE;"
    )
    connection = connect(tmp_path / "t.db")
    with pytest.raises(MigrationError):
        migrate(connection, tmp_path / "backup", folder)
    assert current_version(connection) == 0
    assert tables(connection) == set()
    connection.close()


def test_database_from_a_newer_program_is_refused(tmp_path):
    connection = connect(tmp_path / "t.db")
    connection.execute("PRAGMA user_version = 99")
    with pytest.raises(MigrationError):
        migrate(connection, tmp_path / "backup")
    assert tables(connection) == set()
    connection.close()


def test_data_folder_can_be_redirected(tmp_path, monkeypatch):
    monkeypatch.setenv("PFM_DATA_DIR", str(tmp_path))
    assert default_paths().database == tmp_path / "data" / "pfm.db"


def test_data_folder_uses_localappdata(tmp_path, monkeypatch):
    monkeypatch.delenv("PFM_DATA_DIR", raising=False)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert default_paths().root == tmp_path / "PersonalFinanceManager"


def test_upgrade_from_0_0_1_adds_default_categories_once(tmp_path):
    only_first = tmp_path / "m"
    only_first.mkdir()
    first = MIGRATIONS_DIR / "001_initial.sql"
    (only_first / first.name).write_text(first.read_text(encoding="utf-8"), encoding="utf-8")
    paths = AppPaths(tmp_path)
    paths.create_folders()
    connection = connect(paths.database)
    assert migrate(connection, paths.backups, only_first) == 1
    connection.close()

    assert prepare_database(paths) == 2
    connection = connect(paths.database)
    count = "SELECT COUNT(*) FROM categories"
    assert connection.execute(count).fetchone()[0] == 18
    connection.execute("DELETE FROM categories WHERE name = 'Altro'")
    connection.close()
    assert len(list(paths.backups.iterdir())) == 1

    prepare_database(paths)
    connection = connect(paths.database)
    assert connection.execute(count).fetchone()[0] == 17
    connection.close()
