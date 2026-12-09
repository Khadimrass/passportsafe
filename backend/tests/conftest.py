import os
import tempfile

import pytest

# Base SQLite isolée pour toute la session de tests (avant l'import de l'app).
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
for var in ("SERPAPI_API_KEY", "DUFFEL_ACCESS_TOKEN", "TELEGRAM_BOT_TOKEN", "JOB_SECRET"):
    os.environ.pop(var, None)

from app import db as dbm  # noqa: E402

dbm.init_db(os.environ["DATABASE_URL"])


@pytest.fixture
def db():
    s = dbm.session()
    yield s
    s.close()


@pytest.fixture(autouse=True)
def clean_tables():
    yield
    s = dbm.session()
    for table in reversed(dbm.Base.metadata.sorted_tables):
        s.execute(table.delete())
    s.commit()
    s.close()
