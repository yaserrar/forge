---
name: fastapi-backend
description: Create or extend a production-grade FastAPI backend in Python 3.12 (async SQLAlchemy 2 + PostgreSQL, Alembic, Pydantic v2, cookie/JWT auth, pytest on a real database, Ruff, strict mypy, Docker, GitHub Actions). Use it to start a new Python API, add a feature to one, or review one. It covers folder structure, libraries, layer rules, security, testing, the API contract with a frontend, and optional add-ons (Claude/LLM streaming, RAG with pgvector, RabbitMQ workers, S3 files).
---

# FastAPI backend

This skill is self-contained. It describes one way of building FastAPI services, taken from a production RAG app (FastAPI + RabbitMQ workers + pgvector + Claude) and tightened. Every code block in sections 4–7 was run together on Python 3.12 / FastAPI 0.165 / SQLAlchemy 2.1 / PostgreSQL 16. With it, the test suite passed with warnings treated as errors, and `ruff check`, `ruff format --check` and `mypy --strict` were clean.

## 0. How to work

1. **Ask only what you cannot default.** You need the project name, the domain, and its first resources. Ask about auth only if unclear: a browser app on the same domain gets a **cookie session** (the default), a machine API gets **Bearer tokens**, and both work at once. Also ask which add-ons it needs (§10). Everything else has a default below.
2. **Build in this order.** Scaffold (§2), then core (§4), then **one** resource end to end with its tests (§5–§6). Then add the other resources following the same pattern. Never write five routers before the first one is tested.
3. **Library versions move.** Install the latest release of the major versions below. If an API looks different from this file, read the installed package's source or its docs rather than guessing. Run `python -W error::DeprecationWarning` (pytest already does) and fix every deprecation you trigger.
4. **Definition of done** (run all of these before saying something is finished):
   `uv run ruff check . && uv run ruff format --check . && uv run mypy app tests && uv run pytest && uv run alembic check`

## 1. Stack

| Concern | Choice | Notes |
|---|---|---|
| Runtime | **Python 3.12** | 3.13 is fine. Don't use 3.13+-only syntax unless the project pins it. |
| Package manager | **uv** (`pyproject.toml` + `uv.lock`) | If `uv` is missing, ask before installing it (`brew install uv` or the official installer). |
| Web | **FastAPI 0.16x**, Starlette 1.x, **Uvicorn** (`uvicorn[standard]`) | |
| Validation / settings | **Pydantic 2.1x**, **pydantic-settings** | |
| Database | **PostgreSQL 16+**, **SQLAlchemy 2.x async** (`sqlalchemy[asyncio]`) + **asyncpg** | `sqlalchemy[asyncio]` brings greenlet, which async SQLAlchemy needs. |
| Migrations | **Alembic** (async template) | |
| Auth | **PyJWT** (HS256), **pwdlib[argon2]** (Argon2id) | Use secrets of 32+ bytes. PyJWT 2.11+ warns on shorter HS256 keys. |
| HTTP client | **httpx** (async) | Used for outbound calls and for tests. |
| Forms / uploads | **python-multipart** | |
| Tests | **pytest 9** + AnyIO's pytest plugin (ships with AnyIO; no pytest-asyncio needed) | Tests run on a **real PostgreSQL** test database. |
| Lint / format | **Ruff** | |
| Types | **mypy --strict** + the `pydantic.mypy` plugin | |

Don't use these:
- `@app.on_event` → use `lifespan`.
- `Query(regex=)` → use `pattern=`.
- `status.HTTP_422_UNPROCESSABLE_ENTITY` → use `HTTP_422_UNPROCESSABLE_CONTENT`.
- `datetime.utcnow()` → use `datetime.now(UTC)`.
- `ORJSONResponse`.
- passlib/bcrypt for new code → use pwdlib + Argon2.
- `requests` in async code → use httpx.
- `BackgroundTasks` for work that must not be lost → use a queue (§10.3).

## 2. Scaffold

```bash
mkdir api && cd api
uv init --no-package --python 3.12          # an app, not a library (no src/ layout)
rm -f main.py hello.py
uv add fastapi "uvicorn[standard]" pydantic-settings "sqlalchemy[asyncio]" asyncpg alembic \
       pyjwt "pwdlib[argon2]" python-multipart email-validator httpx
uv add --dev pytest ruff mypy
uv run alembic init -t async alembic        # then edit alembic/env.py (§7)
mkdir -p app/{core,models,schemas,services,routers} tests
touch app/__init__.py app/{core,services,routers}/__init__.py app/schemas/__init__.py tests/__init__.py
```

Run it:
```bash
createdb app_dev && createdb app_test        # or docker compose up -d db (§9)
cp .env.example .env                         # fill in
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000     # docs at http://localhost:8000/api/docs
```

## 3. Structure

```
api/
├── pyproject.toml · uv.lock · .python-version · alembic.ini
├── .env.example                 # every variable, documented, no real values (.env is gitignored)
├── Dockerfile · .dockerignore
├── alembic/
│   ├── env.py                   # URL from settings, Base.metadata, compare_type
│   └── versions/                # one file per migration, reviewed by hand
├── app/
│   ├── main.py                  # create_app(): lifespan, middleware, handlers, routers
│   ├── dependencies.py          # Annotated deps: SessionDep, CurrentUser, Owned<Resource>, rate_limit
│   ├── core/                    # cross-cutting, no business rules
│   │   ├── config.py            # Settings (pydantic-settings) + cached get_settings()
│   │   ├── db.py                # engine, SessionLocal, Base (+ naming convention), TimestampMixin, get_session
│   │   ├── errors.py            # AppError hierarchy + exception handler
│   │   ├── security.py          # password hashing, tokens
│   │   ├── rate_limit.py        # in-memory limiter (Redis once you run several instances)
│   │   └── logging.py
│   ├── models/<resource>.py     # SQLAlchemy models; models/__init__.py imports them all
│   ├── schemas/<resource>.py    # Pydantic: <R>Create, <R>Update, <R>Read (+ common.py: Page, PageParams)
│   ├── services/<resources>.py  # business rules + queries; raise AppError, never HTTPException
│   ├── routers/<resources>.py   # thin HTTP layer; routers/api.py mounts them all under /api
│   └── workers/ · evals/        # optional (§10)
└── tests/
    ├── conftest.py              # test DB, per-test rollback, client fixtures
    ├── test_<resources>.py      # API tests through HTTP
    └── unit/test_<module>.py    # pure logic, no DB
```

**One resource = one file per layer, same name everywhere.**
- `models/project.py`, `schemas/project.py` (singular)
- `services/projects.py`, `routers/projects.py`, `tests/test_projects.py` (plural)

**Layer rules**
- **Routers** parse input (Pydantic does it from type hints), call **one** service function, and return. They hold no queries and no business rules. Status codes and response models live here.
- **Services** hold every rule and every query. They take an `AsyncSession` and plain values or schemas. They raise `AppError` subclasses, and **they commit**. They know nothing about HTTP, so a worker or a CLI script can call them too.
- **Dependencies** (`dependencies.py`) load the current user and owned resources. They are reused across routers through `Annotated` aliases.
- **Schemas never touch the DB. Models never get returned raw**: `response_model` filters them through a `<R>Read` schema, so `password_hash` can never leak.
- Add a `repositories/` layer only when the same queries are reused across several services. Until then it's ceremony.

## 4. Core files

### `app/core/config.py`
```python
from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Every setting comes from the environment (or .env). Required ones fail the boot with a clear error."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    log_level: str = "INFO"

    database_url: str  # postgresql+asyncpg://user:pass@localhost:5432/app_dev
    sql_echo: bool = False

    # 32+ random bytes: python -c "import secrets; print(secrets.token_urlsafe(48))"
    secret_key: SecretStr
    access_token_minutes: int = 60 * 24 * 7
    session_cookie_name: str = "session"
    cookie_secure: bool = False  # true behind HTTPS

    # Only needed when the browser calls the API from another origin (prefer a same-origin /api proxy)
    cors_allow_origins: list[str] = []


@lru_cache
def get_settings() -> Settings:
    return Settings()
```
Notes:
- `SecretStr` keeps secrets out of logs and reprs.
- List values in `.env` are JSON: `CORS_ALLOW_ORIGINS=["http://localhost:3000"]`.

### `app/core/db.py`
```python
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from sqlalchemy import DateTime, MetaData, func
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.core.config import get_settings

# Stable constraint names, so Alembic can drop/alter them later
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def utc_now() -> datetime:
    return datetime.now(UTC)


class TimestampMixin:
    # Python-side values: known after a flush without a round trip (a server-side onupdate would expire
    # the attribute, and reading it later in async code raises MissingGreenlet)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, server_default=func.now()
    )


settings = get_settings()
engine = create_async_engine(settings.database_url, echo=settings.sql_echo, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """One session per request. Commits happen in services, never after the yield."""
    async with SessionLocal() as session:
        yield session
```
Rules:
- `expire_on_commit=False` is required in async code. Without it, reading an attribute after a commit would lazy-load.
- Always use `DateTime(timezone=True)`, so the API sends `...Z` or `+00:00` and browsers show the right time.
- UUID primary keys (`default=uuid.uuid4`) are safe to expose in URLs.

### `app/core/errors.py`
```python
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    """A domain error. Services raise these (never HTTPException), the handler turns them into JSON."""

    status_code = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class NotFound(AppError):
    status_code = 404
    code = "NOT_FOUND"

    def __init__(self, what: str) -> None:
        super().__init__(f"{what} not found")


class Conflict(AppError):
    status_code = 409
    code = "CONFLICT"


class Unauthorized(AppError):
    status_code = 401
    code = "UNAUTHORIZED"

    def __init__(self, message: str = "Not authenticated") -> None:
        super().__init__(message)


class Forbidden(AppError):
    status_code = 403
    code = "FORBIDDEN"

    def __init__(self, message: str = "Not allowed") -> None:
        super().__init__(message)


class TooManyRequests(AppError):
    status_code = 429
    code = "RATE_LIMITED"


def register_exception_handlers(app: FastAPI) -> None:
    # Same shape as FastAPI's own errors ({"detail": ...}) plus a machine-readable code
    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse({"detail": exc.message, "code": exc.code}, status_code=exc.status_code)
```
**Error contract** (the frontend relies on it):
- Domain errors: `{"detail": "<human message>", "code": "<MACHINE_CODE>"}`.
- Validation errors: FastAPI's 422 `{"detail": [{"type", "loc": ["body", "name"], "msg", "input"}]}`. `loc[0]` says where the value came from (`body`, `query`, `path`).
- Never return stack traces. Unhandled errors become a plain 500, and the details go to the logs.

### `app/core/security.py`
```python
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

password_hash = PasswordHash.recommended()  # Argon2id
# Verified when the email is unknown, so a wrong email takes as long as a wrong password
DUMMY_HASH = password_hash.hash("dummy-password-for-timing")


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return password_hash.verify(password, hashed)


def create_access_token(user_id: UUID) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(minutes=settings.access_token_minutes)}
    return jwt.encode(payload, settings.secret_key.get_secret_value(), algorithm="HS256")


def read_access_token(token: str) -> UUID | None:
    try:
        payload = jwt.decode(token, get_settings().secret_key.get_secret_value(), algorithms=["HS256"])
        return UUID(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        return None
```
Notes:
- `algorithms=[...]` is mandatory on decode, so an attacker can't pick `none`.
- `sub` must be a string.
- Need revocation (log out everywhere, ban)? Store sessions in a table and put the session id in the token, or keep tokens short with a refresh token. Say which one you chose.

### `app/core/rate_limit.py` and `app/core/logging.py`
```python
import time
from collections import defaultdict, deque

from app.core.errors import TooManyRequests


class RateLimiter:
    """In-memory sliding window: fine for one process. Use Redis once there are several instances."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] >= window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            raise TooManyRequests("Too many requests, try again later")
        hits.append(now)


limiter = RateLimiter()
```
```python
import logging


def configure_logging(level: str) -> None:
    # Uvicorn only configures its own loggers: without this, the app's logger.info() lines vanish
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s", force=True)
```
Use `logger = logging.getLogger(__name__)` in every module, and `logger.exception(...)` inside `except` blocks. Never log passwords, tokens, cookies, request bodies or API keys.

### `app/dependencies.py`
```python
import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import APIKeyCookie, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_session
from app.core.errors import Unauthorized
from app.core.rate_limit import limiter
from app.core.security import read_access_token
from app.models import Project, User
from app.services import projects

SessionDep = Annotated[AsyncSession, Depends(get_session)]

# Browsers send the httpOnly cookie; scripts and other services send "Authorization: Bearer <token>".
# Declaring both as security schemes adds them to OpenAPI (the docs' Authorize button).
cookie_scheme = APIKeyCookie(name=get_settings().session_cookie_name, auto_error=False)
bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    session: SessionDep,
    cookie_token: Annotated[str | None, Depends(cookie_scheme)],
    bearer: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User:
    token = cookie_token or (bearer.credentials if bearer else None)
    user_id = read_access_token(token) if token else None
    user = await session.get(User, user_id) if user_id else None
    if user is None:
        raise Unauthorized()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_owned_project(project_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Project:
    return await projects.get_project(session, user.id, project_id)


OwnedProject = Annotated[Project, Depends(get_owned_project)]


def rate_limit(name: str, limit: int, window_seconds: int = 60) -> Callable[[Request], None]:
    """Per-IP limit for a route: dependencies=[Depends(rate_limit("login", 10))]."""

    def check(request: Request) -> None:
        ip = request.client.host if request.client else "unknown"
        limiter.check(f"{name}:{ip}", limit, window_seconds)

    return check
```
Notes:
- Use `Annotated[...]` aliases, never `= Depends()` defaults (Ruff FAST002 enforces it).
- FastAPI caches a dependency per request: `get_session` runs once, even when three dependencies ask for it.
- Behind a reverse proxy, run Uvicorn with `--proxy-headers --forwarded-allow-ips=...` so `request.client.host` is the real client IP.

### `app/main.py`
```python
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app.core.config import get_settings
from app.core.db import engine
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.routers import api

logger = logging.getLogger("app.request")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Startup: open long-lived clients here (queue connection, HTTP client) and keep them on app.state
    yield
    # Shutdown
    await engine.dispose()


def operation_id(route: APIRoute) -> str:
    # "projects-list_projects": readable names for generated frontend clients
    return f"{route.tags[0]}-{route.name}" if route.tags else route.name


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="Acme API",
        version="0.1.0",
        lifespan=lifespan,
        generate_unique_id_function=operation_id,
        # Interactive docs outside production only
        docs_url=None if settings.env == "production" else "/api/docs",
        redoc_url=None,
        openapi_url=None if settings.env == "production" else "/api/openapi.json",
    )
    if settings.cors_allow_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_allow_origins,  # never ["*"] with credentials
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def request_log(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex
        start = time.perf_counter()
        response = await call_next(request)
        response.headers["x-request-id"] = request_id
        ms = (time.perf_counter() - start) * 1000
        logger.info(
            "%s %s -> %s in %.0f ms [%s]", request.method, request.url.path, response.status_code, ms, request_id
        )
        return response

    register_exception_handlers(app)
    app.include_router(api.router)
    return app


app = create_app()
```

### `app/routers/api.py` and `app/routers/health.py`
```python
from fastapi import APIRouter

from app.routers import auth, health, projects

router = APIRouter(prefix="/api")
router.include_router(health.router)
router.include_router(auth.router)
router.include_router(projects.router)
```
```python
from fastapi import APIRouter
from sqlalchemy import text

from app.dependencies import SessionDep

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
async def health(session: SessionDep) -> dict[str, str]:
    await session.execute(text("SELECT 1"))
    return {"status": "ok"}
```
Everything lives under `/api`, so one reverse-proxy rule (`/api/* → API`) puts the API on the frontend's domain.

## 5. A resource end to end (the pattern to copy)

### Models: `app/models/user.py`, `app/models/project.py`, `app/models/__init__.py`
```python
import uuid

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
```
```python
import uuid

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin


class Project(TimestampMixin, Base):
    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("owner_id", "name"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
```
```python
# Import every model here: Alembic autogenerate and relationship() strings need them all registered
from app.models.project import Project
from app.models.user import User

__all__ = ["Project", "User"]
```
Model rules:
- `Mapped[str | None]` makes a column nullable, and `Mapped[str]` makes it NOT NULL.
- Index every foreign key and every column you filter or sort on.
- Use `ondelete="CASCADE"` at the database level for owned children.
- Relationships use `relationship(back_populates=...)` and `lazy="raise"` (or `raiseload("*")`), so a forgotten eager load fails loudly instead of firing N+1 queries or raising MissingGreenlet. Load related rows explicitly with `selectinload()` (for collections) or `joinedload()` (for many-to-one).

### Schemas: `app/schemas/common.py`, `app/schemas/project.py`, `app/schemas/user.py`
```python
from pydantic import BaseModel, Field


class PageParams(BaseModel):
    """Query parameters of every list endpoint: ?page=1&page_size=20&q=..."""

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
    q: str | None = Field(default=None, max_length=200)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
```
```python
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)


class ProjectUpdate(BaseModel):
    """PATCH body: only the fields sent change (model_dump(exclude_unset=True))."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def name_not_null(cls, value: str | None) -> str:
        # Runs only when "name" is sent: omitting it is fine, sending null is not
        if value is None:
            raise ValueError("name cannot be null")
        return value


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime
```
```python
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    created_at: datetime
```
Schema rules:
- Inputs use `extra="forbid"`, so a client can't send `owner_id` or `role`.
- Outputs use `from_attributes=True`.
- Every string has a `max_length`.
- Use `Field(default=...)` (not `Field(...)` positional) so mypy sees the default.
- Don't put `extra="forbid"` on a query-parameter model: FastAPI would then reject the route's other query params.

### Services: `app/services/projects.py`, `app/services/users.py`
```python
import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.models import Project
from app.schemas.common import PageParams
from app.schemas.project import ProjectCreate, ProjectUpdate


async def list_projects(session: AsyncSession, owner_id: uuid.UUID, params: PageParams) -> tuple[list[Project], int]:
    where = [Project.owner_id == owner_id]  # ALWAYS scope by owner
    if params.q:
        where.append(Project.name.ilike(f"%{params.q}%"))
    total = await session.scalar(select(func.count()).select_from(Project).where(*where)) or 0
    rows = await session.scalars(
        select(Project)
        .where(*where)
        .order_by(Project.created_at.desc(), Project.id)  # a unique tiebreaker keeps pages stable
        .limit(params.page_size)
        .offset(params.offset)
    )
    return list(rows), total


async def get_project(session: AsyncSession, owner_id: uuid.UUID, project_id: uuid.UUID) -> Project:
    project = await session.scalar(select(Project).where(Project.id == project_id, Project.owner_id == owner_id))
    if project is None:
        raise NotFound("Project")  # 404, not 403: don't reveal that someone else's project exists
    return project


async def create_project(session: AsyncSession, owner_id: uuid.UUID, data: ProjectCreate) -> Project:
    project = Project(owner_id=owner_id, **data.model_dump())
    session.add(project)
    await _commit_unique(session)
    return project


async def update_project(session: AsyncSession, project: Project, data: ProjectUpdate) -> Project:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    await _commit_unique(session)
    return project


async def delete_project(session: AsyncSession, project: Project) -> None:
    await session.delete(project)
    await session.commit()


async def _commit_unique(session: AsyncSession) -> None:
    # The unique constraint is the real check (two requests at once both pass a "SELECT first")
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise Conflict("A project with this name already exists", code="PROJECT_NAME_TAKEN") from None
```
```python
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Unauthorized
from app.core.security import DUMMY_HASH, hash_password, verify_password
from app.models import User
from app.schemas.user import RegisterIn


async def register(session: AsyncSession, data: RegisterIn) -> User:
    user = User(email=data.email.lower(), name=data.name, password_hash=hash_password(data.password))
    session.add(user)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise Conflict("An account already uses this email", code="EMAIL_TAKEN") from None
    return user


async def authenticate(session: AsyncSession, email: str, password: str) -> User:
    user = await session.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        verify_password(password, DUMMY_HASH)
        raise Unauthorized("Wrong email or password")
    if not verify_password(password, user.password_hash):
        raise Unauthorized("Wrong email or password")
    return user
```
Service rules:
- Every query on owned data filters by the owner or tenant. Never trust an id from the client without re-scoping it.
- Multi-step writes go in one transaction: one commit at the end, or `async with session.begin():`.
- Rely on database constraints (unique, FK, check) and map `IntegrityError` to `Conflict`.
- Paginate every list. Order by a unique tiebreaker. Switch to keyset (cursor) pagination for large or infinite lists.

### Routers: `app/routers/projects.py`, `app/routers/auth.py`
```python
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.dependencies import CurrentUser, OwnedProject, SessionDep
from app.models import Project
from app.schemas.common import Page, PageParams
from app.schemas.project import ProjectCreate, ProjectRead, ProjectUpdate
from app.services import projects

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("")
async def list_projects(
    user: CurrentUser, session: SessionDep, params: Annotated[PageParams, Query()]
) -> Page[ProjectRead]:
    items, total = await projects.list_projects(session, user.id, params)
    return Page[ProjectRead](
        items=[ProjectRead.model_validate(p) for p in items],
        total=total,
        page=params.page,
        page_size=params.page_size,
    )


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
async def create_project(data: ProjectCreate, user: CurrentUser, session: SessionDep) -> Project:
    return await projects.create_project(session, user.id, data)


@router.get("/{project_id}", response_model=ProjectRead)
async def get_project(project: OwnedProject) -> Project:
    return project


@router.patch("/{project_id}", response_model=ProjectRead)
async def update_project(data: ProjectUpdate, project: OwnedProject, session: SessionDep) -> Project:
    return await projects.update_project(session, project, data)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(project: OwnedProject, session: SessionDep) -> None:
    await projects.delete_project(session, project)
```
```python
import uuid

from fastapi import APIRouter, Depends, Response, status

from app.core.config import get_settings
from app.core.security import create_access_token
from app.dependencies import CurrentUser, SessionDep, rate_limit
from app.models import User
from app.schemas.user import LoginIn, RegisterIn, UserRead
from app.services import users

router = APIRouter(prefix="/auth", tags=["auth"])


def set_session_cookie(response: Response, user_id: uuid.UUID) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie_name,
        create_access_token(user_id),
        max_age=settings.access_token_minutes * 60,
        httponly=True,  # JavaScript can't read it (XSS can't steal it)
        secure=settings.cookie_secure,
        samesite="lax",  # not sent on cross-site POSTs (CSRF)
        path="/",
    )


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("register", 5))],
)
async def register(data: RegisterIn, session: SessionDep, response: Response) -> User:
    user = await users.register(session, data)
    set_session_cookie(response, user.id)
    return user


@router.post("/login", response_model=UserRead, dependencies=[Depends(rate_limit("login", 10))])
async def login(data: LoginIn, session: SessionDep, response: Response) -> User:
    user = await users.authenticate(session, data.email, data.password)
    set_session_cookie(response, user.id)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie(get_settings().session_cookie_name, path="/")


@router.get("/me", response_model=UserRead)
async def me(user: CurrentUser) -> User:
    return user
```
Router rules:
- `response_model=<R>Read` plus a return annotation of the ORM type keeps mypy happy and filters the output.
- REST status codes:
  - 201 + body on create, 204 on delete;
  - 200 for reads and PATCH (partial update);
  - 404 for not-found or not-yours;
  - 409 for conflicts;
  - 422 for invalid input (FastAPI's default);
  - 401 for not signed in, 403 for signed in but not allowed;
  - 429 when rate-limited.
- Use `PATCH` for partial updates and `PUT` only for full replacement.
- Plural nouns, nested by ownership: `/projects/{id}/documents`. Actions that aren't CRUD are sub-resources: `POST /conversations/{id}/ask`.
- Versioning: keep `/api` unversioned for a first-party frontend. Add `/api/v1` when third parties consume it.

## 6. Testing

Tests run against a **real PostgreSQL test database**. Postgres behaviour (constraints, `ilike`, JSONB, pgvector, transactions) is what you ship, and SQLite hides real bugs: its SAVEPOINT handling even breaks the rollback pattern below.

### `tests/conftest.py`
```python
import os
from collections.abc import AsyncIterator

# Before importing the app: settings are read at import time. TEST_DATABASE_URL must name a *_test database
# (the suite drops and recreates every table in it).
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "postgresql+asyncpg://localhost:5432/app_test")
if not TEST_DATABASE_URL.rsplit("/", 1)[-1].endswith("_test"):
    raise RuntimeError(f"Refusing to run tests on {TEST_DATABASE_URL}: the database name must end with _test")
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-for-hs256")

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.db import Base, get_session
from app.core.rate_limit import limiter
from app.main import app


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:  # every test runs on AnyIO's pytest plugin (async def tests need a marker)
        item.add_marker(pytest.mark.anyio)


@pytest.fixture(scope="session")
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture(scope="session")
async def engine() -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
async def session(engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Each test runs in a transaction that is rolled back: the database is clean for the next one.
    The app's commits become SAVEPOINT releases inside it."""
    async with engine.connect() as conn:
        transaction = await conn.begin()
        session = AsyncSession(bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            await session.close()
            await transaction.rollback()


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[AsyncClient]:
    async def override_session() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = override_session
    limiter._hits.clear()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
async def user_client(client: AsyncClient) -> AsyncClient:
    """A client signed in as a fresh user (the session cookie is kept by the client)."""
    res = await client.post(
        "/api/auth/register", json={"email": "ada@example.com", "name": "Ada", "password": "correct-horse"}
    )
    assert res.status_code == 201, res.text
    return client
```

### `tests/test_projects.py` (the kind of tests every resource gets)
```python
import uuid

from httpx import AsyncClient

from app.core.security import create_access_token


async def test_requires_auth(client: AsyncClient) -> None:
    res = await client.get("/api/projects")
    assert res.status_code == 401
    assert res.json() == {"detail": "Not authenticated", "code": "UNAUTHORIZED"}


async def test_create_list_update_delete(user_client: AsyncClient) -> None:
    res = await user_client.post("/api/projects", json={"name": "  Atlas  "})
    assert res.status_code == 201, res.text
    project = res.json()
    assert project["name"] == "Atlas"  # str_strip_whitespace

    res = await user_client.get("/api/projects", params={"page_size": 10})
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["id"] == project["id"]

    res = await user_client.patch(f"/api/projects/{project['id']}", json={"description": "Maps"})
    assert res.status_code == 200
    assert res.json()["name"] == "Atlas"
    assert res.json()["description"] == "Maps"

    res = await user_client.delete(f"/api/projects/{project['id']}")
    assert res.status_code == 204
    res = await user_client.get(f"/api/projects/{project['id']}")
    assert res.status_code == 404


async def test_duplicate_name_is_409(user_client: AsyncClient) -> None:
    assert (await user_client.post("/api/projects", json={"name": "Atlas"})).status_code == 201
    res = await user_client.post("/api/projects", json={"name": "Atlas"})
    assert res.status_code == 409
    assert res.json()["code"] == "PROJECT_NAME_TAKEN"
    # The session still works after the rollback
    assert (await user_client.get("/api/projects")).json()["total"] == 1


async def test_patch_rejects_null_name_and_unknown_fields(user_client: AsyncClient) -> None:
    pid = (await user_client.post("/api/projects", json={"name": "Atlas"})).json()["id"]
    assert (await user_client.patch(f"/api/projects/{pid}", json={"name": None})).status_code == 422
    assert (await user_client.patch(f"/api/projects/{pid}", json={"owner_id": pid})).status_code == 422


async def test_other_users_project_is_404(user_client: AsyncClient) -> None:
    pid = (await user_client.post("/api/projects", json={"name": "Atlas"})).json()["id"]
    await user_client.post("/api/auth/logout")
    await user_client.post(
        "/api/auth/register", json={"email": "bob@example.com", "name": "Bob", "password": "correct-horse"}
    )
    assert (await user_client.get(f"/api/projects/{pid}")).status_code == 404


async def test_bearer_token_works(client: AsyncClient) -> None:
    res = await client.post(
        "/api/auth/register", json={"email": "ada@example.com", "name": "Ada", "password": "correct-horse"}
    )
    token = create_access_token(uuid.UUID(res.json()["id"]))
    client.cookies.clear()
    res = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
```

**Testing rules**
- Each resource is tested on:
  - the happy path;
  - auth required (401);
  - another user's data (404);
  - validation (422);
  - conflicts (409);
  - pagination.
  Each bug fix comes with a test that fails without the fix.
- Unit-test pure logic (parsing, scoring, chunking, permissions) without the DB in `tests/unit/`.
- **External services are never called in tests.** Wrap each one (LLM, S3, email, queue) in a small module with an async function, then inject fakes:
  - with `app.dependency_overrides` when it's a dependency;
  - with `monkeypatch.setattr(module, "fn", fake)` when it's a plain function.
- `lifespan` does **not** run with `ASGITransport`. Tests that need it must use `with TestClient(app):`, or open the resource in a fixture.
- `filterwarnings = ["error"]` turns deprecations into failures. Add a targeted `ignore:` line only for a third-party warning you can't fix.
- Migrations get tested too: CI runs `alembic upgrade head` on an empty database, then `alembic check`.

## 7. Migrations (Alembic)

Edit `alembic/env.py`, which `alembic init -t async alembic` generated:
```python
# Ruff sees the local alembic/ folder as first-party, so it sorts these together (ruff check --fix)
import app.models  # noqa: F401  (registers every model on Base.metadata)
from alembic import context
from app.core.config import get_settings
from app.core.db import Base

config = context.config
# The URL comes from the app's settings, never from alembic.ini
config.set_main_option("sqlalchemy.url", get_settings().database_url)
...
target_metadata = Base.metadata
...
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
```

Workflow:
```bash
uv run alembic revision --autogenerate -m "create projects"   # then READ the file
uv run alembic upgrade head
uv run alembic downgrade -1                                    # check the downgrade works too
uv run alembic check                                           # "No new upgrade operations detected"
```

Rules:
- **Review every autogenerated file.** Autogenerate misses some things: renames (it drops and adds), server defaults, extensions, triggers and some constraint changes. Hand-written SQL goes in `op.execute(...)`.
- Never edit a migration that has run anywhere shared; add a new one.
- Ship data changes in safe steps:
  1. add a nullable column;
  2. backfill it;
  3. make it NOT NULL in a later migration.
- Extensions such as `CREATE EXTENSION IF NOT EXISTS vector` get their own migration.
- In production, migrations run before the new code takes traffic (§9).

## 8. Async rules, security and the API contract

**Async**
- Inside an `async def` route, **everything must be awaitable**:
  - Blocking libraries (boto3, pypdf, PIL, `requests`) go through `await asyncio.to_thread(fn, ...)`.
  - CPU-heavy work (embeddings of large files, PDF parsing, image processing) goes to a worker (§10.3).
- A plain `def` route runs in a thread pool (AnyIO's default limit is 40 threads). Mixing is fine, but never call blocking code from `async def`.
- Never commit after `yield` in a dependency. By default that code runs **after the response is sent**, so a failed commit would still have returned 201.
- Reuse one `httpx.AsyncClient`, created in `lifespan` and stored on `app.state`. Always pass a `timeout`.

**Security checklist**
- [ ] Every owned resource is loaded through a scoped query (`owner_id == user.id`). A resource that isn't yours is a 404.
- [ ] Inputs have `extra="forbid"`, length limits on every string, and enums or `Literal` for fixed choices.
- [ ] Passwords are hashed with Argon2id, there's a dummy-hash check for unknown emails, and login and register are rate-limited.
- [ ] Session cookies are `httponly`, `samesite=lax`, and `secure` in production. CORS only lists exact origins, never `*` with credentials.
- [ ] Uploads:
  - check type, extension, size and count;
  - store under a generated key, never the client's filename;
  - serve through short-lived presigned URLs.
- [ ] Server-side fetches of user URLs (SSRF):
  - allow only http/https;
  - resolve the name and reject non-public IPs (`ipaddress.ip_address(x).is_global`);
  - re-check after each redirect, followed by hand;
  - set a size cap and a timeout.
- [ ] Secrets come only from the environment. `.env` is gitignored, and `.env.example` documents every variable.
- [ ] Docs and OpenAPI are disabled in production unless the API is public.
- [ ] `pip-audit` (or `uv pip audit` when available) runs in CI.

**API contract with the frontend**
- The browser calls the API on its **own origin**: `/api/*` on the frontend's domain is proxied to FastAPI (Next.js `rewrites`, a Vite `server.proxy`, Traefik or nginx). Cookies are then first-party and there's no CORS.
- Datetimes are ISO 8601 with a timezone, ids are UUID strings, and money is integer cents or a Decimal-as-string, never a float.
- Errors follow §4. The frontend maps a 422's `loc[1:]` to form fields, and shows `detail` otherwise.
- **Generate the client types from OpenAPI** instead of rewriting them by hand: export the schema, then run `openapi-typescript` on the frontend:
  ```bash
  uv run python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > openapi.json
  # frontend: npx openapi-typescript ../api/openapi.json -o src/types/api.gen.ts
  ```
  Commit `openapi.json`. CI regenerates it and fails on a diff, so a breaking change is visible in review.
- Give routes `summary=` and docstrings, and give tags and fields `description=`. The docs are part of the contract.
- Breaking changes (removing or renaming a field, changing a type): add the new field first, migrate the frontend, then remove the old one.

## 9. Docker, Compose and CI

### `Dockerfile`
```dockerfile
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

FROM base AS build
# Pin this tag to the uv version you use locally (uv --version) for reproducible builds
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/venv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

FROM base AS runtime
COPY --from=build /venv /venv
ENV PATH="/venv/bin:$PATH"
RUN useradd --create-home --uid 10001 app
COPY --chown=app:app alembic.ini ./
COPY --chown=app:app alembic ./alembic
COPY --chown=app:app app ./app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
# Migrations then the server. With several replicas, run migrations as a one-off job instead.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
```
`.dockerignore`: `.venv`, `.env`, `.env.*`, `!.env.example`, `**/__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`, `tests`.

Notes:
- Only use `--forwarded-allow-ips='*'` when the container isn't reachable except through your proxy.
- For several CPU cores, run more containers rather than in-process workers.

### `docker-compose.yml` (local development)
```yaml
services:
  db:
    image: pgvector/pgvector:pg16        # plain postgres:16 if you don't need vectors
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: app, POSTGRES_DB: app_dev }
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U app"], interval: 5s, retries: 10 }
volumes:
  pgdata:
```
With this container, create the test database once: `docker compose exec db createdb -U app app_test`.

### `.github/workflows/api.yml`
```yaml
name: API
on: { push: { branches: [main] }, pull_request: {} }
jobs:
  check:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: api } }
    services:
      db:
        image: pgvector/pgvector:pg16
        env: { POSTGRES_USER: app, POSTGRES_PASSWORD: app, POSTGRES_DB: app_test }
        ports: ["5432:5432"]
        options: --health-cmd "pg_isready -U app" --health-interval 5s --health-retries 10
    env:
      TEST_DATABASE_URL: postgresql+asyncpg://app:app@localhost:5432/app_test
      DATABASE_URL: postgresql+asyncpg://app:app@localhost:5432/app_test
      SECRET_KEY: ci-secret-key-that-is-long-enough-for-hs256
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v6
      - run: uv sync --frozen
      - run: uv run ruff check . && uv run ruff format --check .
      - run: uv run mypy app tests
      - run: uv run alembic upgrade head && uv run alembic check
      - run: uv run pytest
```
Use the latest major of each action when you scaffold. Deploying means building and pushing the image (for example to GHCR), then pulling it on the server and running `docker compose up -d`. Migrations run at container start, as above.

### `pyproject.toml` tool config
```toml
[tool.ruff]
line-length = 120
target-version = "py312"
extend-exclude = ["alembic/versions"]  # generated, reviewed by hand

[tool.ruff.lint]
select = ["E", "F", "W", "I", "B", "UP", "SIM", "ASYNC", "FAST", "S", "DTZ", "PT", "RUF"]
# FAST003 misfires when a dependency (OwnedProject) reads the path parameter
ignore = ["FAST003"]

[tool.ruff.lint.per-file-ignores]
"tests/**" = ["S101", "S105", "S106"]
"tests/conftest.py" = ["E402"]  # env vars are set before the app is imported

[tool.mypy]
python_version = "3.12"
strict = true
plugins = ["pydantic.mypy"]
exclude = ["^alembic/versions/"]

[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["."]
filterwarnings = ["error"]
```

## 10. Optional add-ons

Add only what the project needs. Each add-on follows the same rule: **one module wraps the external service**, so the rest of the app calls plain async functions and tests replace them with fakes.

### 10.1 LLM answers streamed to the browser (Claude + SSE)
Add `uv add anthropic`. Add `anthropic_api_key: SecretStr | None = None` and `llm_model: str = "claude-opus-5-5"` to Settings (use the latest model id from the Anthropic docs). `services/llm.py`:
```python
from collections.abc import AsyncIterator

from anthropic import AsyncAnthropic
from anthropic.types import MessageParam

from app.core.config import get_settings


async def stream_answer(system: str, messages: list[MessageParam]) -> AsyncIterator[str]:
    settings = get_settings()
    if settings.anthropic_api_key is None:
        raise ValueError("ANTHROPIC_API_KEY is not set")
    client = AsyncAnthropic(api_key=settings.anthropic_api_key.get_secret_value())
    async with client.messages.stream(
        model=settings.llm_model, max_tokens=16000, system=system, messages=messages
    ) as stream:
        async for text in stream.text_stream:
            yield text
```
The route uses FastAPI's native SSE (FastAPI 0.135+):
```python
from collections.abc import AsyncIterator
from fastapi.sse import EventSourceResponse, ServerSentEvent

@router.post("/conversations/{conversation_id}/ask", response_class=EventSourceResponse)
async def ask(payload: AskIn, conversation: OwnedConversation, session: SessionDep) -> AsyncIterator[ServerSentEvent]:
    # Checks (owner, rate limit, validation) ran before the stream: they still return normal 4xx.
    try:
        async for piece in answers.answer(session, conversation, payload.question):
            yield ServerSentEvent(event="delta", data={"text": piece})
        yield ServerSentEvent(event="done", data=...)       # the saved message (a Read schema)
    except Exception:
        logger.exception("Answering failed")                # the status is already 200: report in-band
        yield ServerSentEvent(event="error", data={"detail": "Could not generate an answer. Try again."})
```
LLM rules:
- Save the user message before calling the model, and the answer after.
- Cap per-user messages per minute.
- Keep prompts in one module.
- Put model ids in settings.
- Never let the model's output choose SQL, URLs or file paths without validation.
- The browser reads the stream with `fetch` plus a reader (EventSource can't POST).

### 10.2 RAG with pgvector
Use `uv add pgvector`, and add a migration running `CREATE EXTENSION IF NOT EXISTS vector`.
- **Chunks table:** `content`, `embedding: Mapped[list[float]] = mapped_column(Vector(1536))`, `page_number`, `char_start/char_end`, and a generated `search_vector tsvector` with a GIN index.
- **Ingestion** (in a worker):
  1. extract the text;
  2. chunk it (~800 tokens, 10–15% overlap, keep page numbers);
  3. embed in batches;
  4. replace the document's old chunks in one transaction.
- **Retrieval:** a hybrid search, all scoped to the tenant's ready documents:
  - vector search (cosine `<=>`, an HNSW index);
  - keyword search (`ts_rank_cd`);
  - Reciprocal Rank Fusion (`1/(60+rank)`) of the two lists;
  - the top-k (5) passages go to the model.
- **Grounding:**
  - number the passages `[1]..[n]` in the prompt and require citations;
  - store the cited passages with the message;
  - when the best evidence is under a floor, answer "not in your documents" **without calling the model**.
- **Measure it:** keep a small `evals/` set of documents and questions with expected passages. A script reports hit rate, MRR and refusal rate for vector, keyword and hybrid search. Tune thresholds on a calibration split, and report a held-out split separately.

### 10.3 Background work that must not be lost (RabbitMQ workers)
`BackgroundTasks` runs in the API process: a restart loses the job, and slow work slows the API. Use a queue for anything slow or that must not be lost.
- Add `uv add aio-pika`. Declare everything in one function, `core/events.py:setup_topology(channel)`:
  - a durable **topic** exchange `<app>.events`;
  - durable queues bound by routing key (`q.ingestion ← document.uploaded`);
  - a dead-letter exchange + `q.dead` on each queue.
  The API **and** every worker call it at startup: a message published to an exchange with no bound queue is dropped silently.
- Events are an envelope `{event, version, occurred_at, data}`:
  - `data` holds ids while the row exists;
  - it holds the needed values when the row will be gone (e.g. the `storage_path` of a deleted file).
- The API publishes **after** the DB commit (persistent messages), using one connection opened in `lifespan`.
- Workers (`app/workers/<name>.py`, run as `python -m app.workers.ingestion`, same image) follow this pattern:
  - `prefetch_count=1`;
  - ack after success;
  - `reject(requeue=False)` on a crash, so the message goes to `q.dead`;
  - handlers are idempotent: processing twice gives the same result, and deleting a missing file is fine.
- Alternatives:
  - **arq** or **Celery + Redis** for plain task queues;
  - a Postgres `jobs` table with `SELECT ... FOR UPDATE SKIP LOCKED` when you don't want another service.

### 10.4 Files on S3
- `services/storage.py` is the only module that imports boto3, and its functions are called through `asyncio.to_thread`.
- The bucket is private, with keys like `projects/{project_id}/{document_id}{ext}` (one prefix per parent, so deleting the parent is one prefix delete).
- Downloads and previews use presigned URLs (~5 min). Point the S3 client at the bucket's regional endpoint, with signature v4.
- On EC2, leave the keys empty and use the instance role.
- Delete the row first, then the file asynchronously (a worker or retry), so a storage error never resurrects data.

### 10.5 Computer vision or other ML pipelines
Treat a model like any slow external service:
- it runs in a worker, or behind its own service (inference container), never inside an API request;
- the API stores the input in S3, publishes an event and returns 202 with a job id;
- the worker writes results and status (`pending → processing → ready | failed` + reason);
- the client polls or receives SSE.

Pin model versions and record them with each result.

## 11. Add a feature: checklist

1. `models/<r>.py`, then import it in `models/__init__.py`, then `alembic revision --autogenerate`. Read the generated file, then `upgrade` / `downgrade` / `upgrade`.
2. `schemas/<r>.py`: `<R>Create` (forbid extras, limits), `<R>Update` (PATCH semantics), `<R>Read` (from_attributes).
3. `services/<rs>.py`: scoped queries, rules, commit, `AppError`s.
4. `dependencies.py`: an `Owned<R>` loader if routes take an id.
5. `routers/<rs>.py` (tags, status codes, `response_model`), mounted in `routers/api.py`.
6. `tests/test_<rs>.py`: happy path, 401, 404 for another user's data, 422, 409, pagination. Unit tests for pure logic.
7. Regenerate `openapi.json` and tell the frontend what changed.
8. Definition of done (§0.4): ruff, format, mypy, pytest and `alembic check` all green.
