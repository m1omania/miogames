import os
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine, select, text

from app.database import Base
from app.models.credits import CreditWallet
from app.models.user import User
from scripts.migrate_sqlite_to_postgres import migrate

POSTGRES_URL = os.environ.get("MIOGAMES_TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not POSTGRES_URL, reason="Requires an isolated PostgreSQL test database")


def test_sqlite_migration_preserves_rows_and_advances_sequences(tmp_path):
    source = create_engine("sqlite:///" + str(tmp_path / "source.db"))
    target = create_engine(POSTGRES_URL)
    # This URL is supplied only for an isolated CI test database.
    Base.metadata.create_all(source)
    try:
        with source.begin() as conn:
            conn.execute(User.__table__.insert(), {
                "id": 42, "email": "migration@example.invalid", "display_name": "Перенос 🐸",
                "is_admin": True, "created_at": datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc),
            })
            conn.execute(CreditWallet.__table__.insert(), {
                "id": 17, "user_id": 42, "balance": 123, "solar_bonus_cents": 456,
            })
        report = migrate(source, target)
        assert report["users"]["rows"] == 1
        assert report["credit_wallets"]["rows"] == 1
        with target.begin() as conn:
            user = conn.execute(select(User.__table__)).mappings().one()
            assert user["display_name"] == "Перенос 🐸"
            assert user["is_admin"] is True
            assert user["created_at"].utcoffset().total_seconds() == 0
            assert conn.execute(select(CreditWallet.balance)).scalar_one() == 123
            assert conn.execute(User.__table__.insert().values(
                email="next@example.invalid", display_name="Next",
            ).returning(User.id)).scalar_one() > 42
            assert conn.execute(CreditWallet.__table__.insert().values(
                balance=1,
            ).returning(CreditWallet.id)).scalar_one() > 17
        with pytest.raises(ValueError, match="Destination must be empty"):
            migrate(source, target)
        with target.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM users")).scalar_one() == 2
    finally:
        Base.metadata.drop_all(target)
        source.dispose()
        target.dispose()
