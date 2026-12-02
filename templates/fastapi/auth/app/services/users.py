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
