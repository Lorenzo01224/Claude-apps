"""«O tutto o niente»: più scritture nel database come una sola operazione."""

import sqlite3
from contextlib import contextmanager


@contextmanager
def atomic(connection: sqlite3.Connection):
    connection.execute("BEGIN")
    try:
        yield
    except BaseException:
        connection.execute("ROLLBACK")
        raise
    connection.execute("COMMIT")
