-- Migrazione 001: conti, categorie, movimenti, importazioni, trasferimenti.
-- Non modificare dopo il rilascio: ogni cambiamento va in un nuovo file 002_*.sql.

CREATE TABLE accounts (
    id                    INTEGER PRIMARY KEY,
    name                  TEXT    NOT NULL UNIQUE,
    institution           TEXT,
    account_type          TEXT    NOT NULL
                          CHECK (account_type IN ('checking','savings','cash','card','broker','other')),
    currency              TEXT    NOT NULL DEFAULT 'EUR',
    opening_balance_cents INTEGER NOT NULL DEFAULT 0,
    opening_date          TEXT    NOT NULL,
    archived              INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
    created_at            TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
    id        INTEGER PRIMARY KEY,
    parent_id INTEGER REFERENCES categories(id),
    name      TEXT    NOT NULL,
    kind      TEXT    NOT NULL CHECK (kind IN ('income','expense','investment_income')),
    archived  INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1))
);
CREATE UNIQUE INDEX ux_categories_name ON categories (IFNULL(parent_id,0), kind, name);

CREATE TABLE import_profiles (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL UNIQUE,
    config_json TEXT    NOT NULL,
    builtin     INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0,1))
);

CREATE TABLE import_batches (
    id          INTEGER PRIMARY KEY,
    account_id  INTEGER NOT NULL REFERENCES accounts(id),
    profile_id  INTEGER REFERENCES import_profiles(id),
    file_name   TEXT    NOT NULL,
    file_sha256 TEXT    NOT NULL,
    imported_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transfers (
    id         INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transactions (
    id                 INTEGER PRIMARY KEY,
    account_id         INTEGER NOT NULL REFERENCES accounts(id),
    booking_date       TEXT    NOT NULL,
    value_date         TEXT,
    amount_cents       INTEGER NOT NULL,
    kind               TEXT    NOT NULL
                       CHECK (kind IN ('income','expense','transfer','investment',
                                       'investment_income','adjustment')),
    category_id        INTEGER REFERENCES categories(id),
    transfer_id        INTEGER REFERENCES transfers(id),
    description        TEXT    NOT NULL DEFAULT '',
    counterparty       TEXT,
    notes              TEXT,
    original_amount    TEXT,
    original_currency  TEXT,
    source             TEXT    NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','import')),
    import_batch_id    INTEGER REFERENCES import_batches(id),
    external_id        TEXT,
    fingerprint        TEXT,
    raw_data_json      TEXT,
    created_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at         TEXT
);
CREATE INDEX ix_tx_account_date ON transactions (account_id, booking_date);
CREATE INDEX ix_tx_category     ON transactions (category_id);
CREATE INDEX ix_tx_fingerprint  ON transactions (account_id, fingerprint);
CREATE UNIQUE INDEX ux_tx_external ON transactions (account_id, external_id)
    WHERE external_id IS NOT NULL;
