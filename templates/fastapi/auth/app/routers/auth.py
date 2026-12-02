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
