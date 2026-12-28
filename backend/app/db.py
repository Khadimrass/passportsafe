"""Base de données : suivis de prix, relevés, historique et modèles entraînés.

DATABASE_URL accepte une URL Postgres (ex. Neon) ou SQLite. Sans variable, une base SQLite locale est utilisée.
"""

from __future__ import annotations

import os
import secrets
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    UniqueConstraint,
    create_engine,
    inspect,
    select,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _database_url() -> str:
    url = os.environ.get("DATABASE_URL", "sqlite:///./passportsafe.db")
    # Neon / Render fournissent « postgres:// » ou « postgresql:// » : on force le pilote psycopg 3.
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


class Base(DeclarativeBase):
    pass


class Watch(Base):
    """Un suivi de prix : une route, des dates et un profil de voyageur."""

    __tablename__ = "watches"

    id: Mapped[int] = mapped_column(primary_key=True)
    token: Mapped[str] = mapped_column(String(40), unique=True, index=True, default=lambda: secrets.token_urlsafe(18))
    origin: Mapped[str] = mapped_column(String(3))
    destination: Mapped[str] = mapped_column(String(3))
    outbound_date: Mapped[str] = mapped_column(String(10))
    return_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="TRY")
    passport: Mapped[str] = mapped_column(String(2))
    residence: Mapped[str | None] = mapped_column(String(2), nullable=True)
    documents: Mapped[list] = mapped_column(JSON, default=list)
    target_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    only_safe: Mapped[bool] = mapped_column(Boolean, default=True)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    langue: Mapped[str] = mapped_column(String(2), default="fr", server_default="fr")  # langue des alertes
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_alert_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_decision: Mapped[str | None] = mapped_column(String(10), nullable=True)

    snapshots: Mapped[list[Snapshot]] = relationship(back_populates="watch", cascade="all, delete-orphan", order_by="Snapshot.checked_at")

    @property
    def route_key(self) -> str:
        return route_key(self.origin, self.destination, self.outbound_date, self.return_date, self.currency)


def route_key(origin: str, destination: str, outbound: str, ret: str | None, currency: str) -> str:
    return f"{origin}-{destination}-{outbound}-{ret or 'oneway'}-{currency}".upper()


class Snapshot(Base):
    """Un relevé quotidien pour un suivi."""

    __tablename__ = "snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    watch_id: Mapped[int] = mapped_column(ForeignKey("watches.id", ondelete="CASCADE"), index=True)
    checked_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    provider: Mapped[str] = mapped_column(String(20))
    total_count: Mapped[int] = mapped_column(Integer, default=0)
    safe_count: Mapped[int] = mapped_column(Integer, default=0)
    cheapest_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    cheapest_safe_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    best_safe: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    price_level: Mapped[str | None] = mapped_column(String(10), nullable=True)
    typical_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    typical_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    decision: Mapped[str | None] = mapped_column(String(10), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    watch: Mapped[Watch] = relationship(back_populates="snapshots")


class PricePoint(Base):
    """Point d'historique de prix pour une route et des dates (Google ou nos relevés)."""

    __tablename__ = "price_points"
    __table_args__ = (UniqueConstraint("route_key", "observed_on", "source", name="uq_point"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    route_key: Mapped[str] = mapped_column(String(64), index=True)
    departure_date: Mapped[str] = mapped_column(String(10))
    observed_on: Mapped[str] = mapped_column(String(10))  # AAAA-MM-JJ : un point par jour et par source
    price: Mapped[float] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(16))  # google | snapshot


class SearchCache(Base):
    __tablename__ = "search_cache"

    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    payload: Mapped[dict] = mapped_column(JSON)


class ApiUsage(Base):
    """Compteur mensuel d'appels aux API payantes au-delà du quota gratuit."""

    __tablename__ = "api_usage"

    month: Mapped[str] = mapped_column(String(7), primary_key=True)  # AAAA-MM
    provider: Mapped[str] = mapped_column(String(20), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0)


class TrainedModel(Base):
    __tablename__ = "trained_models"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40), index=True)
    trained_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    n_samples: Mapped[int] = mapped_column(Integer)
    metrics: Mapped[dict] = mapped_column(JSON)
    blob: Mapped[bytes] = mapped_column(LargeBinary)


_engine = None
_SessionLocal: sessionmaker | None = None


def init_db(url: str | None = None) -> None:
    global _engine, _SessionLocal
    url = url or _database_url()
    kwargs = {"connect_args": {"check_same_thread": False}} if url.startswith("sqlite") else {"pool_pre_ping": True}
    _engine = create_engine(url, **kwargs)
    _SessionLocal = sessionmaker(bind=_engine, expire_on_commit=False)
    Base.metadata.create_all(_engine)
    _add_missing_columns(_engine)


def _add_missing_columns(engine) -> None:
    """`create_all` ne touche pas aux tables existantes : les suivis créés avant l'anglais reçoivent la colonne ici."""
    if "langue" not in {c["name"] for c in inspect(engine).get_columns("watches")}:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE watches ADD COLUMN langue VARCHAR(2) NOT NULL DEFAULT 'fr'"))


def session() -> Session:
    if _SessionLocal is None:
        init_db()
    return _SessionLocal()


def get_watch(db: Session, token: str) -> Watch | None:
    return db.scalar(select(Watch).where(Watch.token == token))


def increment_usage(db: Session, provider: str) -> int:
    month = utcnow().strftime("%Y-%m")
    row = db.get(ApiUsage, (month, provider))
    if row is None:
        row = ApiUsage(month=month, provider=provider, count=0)
        db.add(row)
    row.count += 1
    db.commit()
    return row.count


def usage_this_month(db: Session, provider: str) -> int:
    row = db.get(ApiUsage, (utcnow().strftime("%Y-%m"), provider))
    return row.count if row else 0
