import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.models import UserAccount, UserSession
from app.modules.auth.avatars import normalize_avatar
from app.modules.auth.schemas import LoginInput, PasswordChange, ProfileUpdate, SessionUserView
from app.security.passwords import hash_password, token_hash, verify_password

SESSION_SECONDS = 8 * 60 * 60
LOCK_ATTEMPTS = 5
LOCK_SECONDS = 15 * 60
_dummy_password_hash = hash_password(secrets.token_urlsafe(32))


def check_password_lock(user: UserAccount, now: datetime) -> None:
    """Login and self password change share one lock so either path cannot bypass the other."""
    if user.locked_until and user.locked_until > now:
        raise AppError(429, "too_many_attempts", headers={"Retry-After": str(LOCK_SECONDS)})
    if user.locked_until:
        user.failed_login_count = 0
        user.locked_until = None


def record_password_failure(user: UserAccount, now: datetime) -> None:
    user.failed_login_count += 1
    if user.failed_login_count >= LOCK_ATTEMPTS:
        user.locked_until = now + timedelta(seconds=LOCK_SECONDS)


def authenticate(token: str | None, db: Session) -> UserAccount:
    if token is None:
        raise AppError(401, "not_authenticated")
    user = db.scalar(
        select(UserAccount)
        .join(UserSession, UserSession.user_id == UserAccount.id)
        .where(
            UserSession.token_hash == token_hash(token),
            UserSession.expires_at > datetime.now(UTC),
            UserSession.revoked_at.is_(None),
            UserAccount.status == "ACTIVE",
        )
    )
    if user is None:
        raise AppError(401, "not_authenticated")
    return user


def lock_current_account(token: str | None, user_id: int, db: Session) -> UserAccount:
    user = db.scalar(
        select(UserAccount)
        .where(UserAccount.id == user_id, UserAccount.status == "ACTIVE")
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if token is None or user is None:
        raise AppError(401, "not_authenticated")
    session_id = db.scalar(
        select(UserSession.id)
        .where(
            UserSession.user_id == user.id,
            UserSession.token_hash == token_hash(token),
            UserSession.expires_at > datetime.now(UTC),
            UserSession.revoked_at.is_(None),
        )
        .with_for_update()
    )
    if session_id is None:
        raise AppError(401, "not_authenticated")
    return user


def revoke_sessions(db: Session, user_id: int) -> None:
    db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


def commit_account(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "login_name_unavailable") from None


def update_profile(
    user_id: int, token: str | None, payload: ProfileUpdate, db: Session
) -> SessionUserView:
    avatar = normalize_avatar(payload.avatar_base64) if payload.avatar_base64 is not None else None
    user = lock_current_account(token, user_id, db)
    if user.updated_at != payload.updated_at:
        raise AppError(409, "account_changed")
    user.display_name = payload.display_name
    if "avatar_base64" in payload.model_fields_set:
        user.avatar_image = avatar
    user.updated_by = user.id
    user.updated_at = datetime.now(UTC)
    db.commit()
    return SessionUserView.model_validate(user)


def change_password(user_id: int, token: str | None, payload: PasswordChange, db: Session) -> None:
    user = lock_current_account(token, user_id, db)
    check_password_lock(user, datetime.now(UTC))
    current_password = payload.current_password.get_secret_value()
    if not verify_password(current_password, user.password_hash):
        record_password_failure(user, datetime.now(UTC))
        db.commit()
        raise AppError(422, "incorrect_current_password")
    user.password_hash = hash_password(payload.password.get_secret_value())
    user.failed_login_count = 0
    user.locked_until = None
    user.updated_by = user.id
    revoke_sessions(db, user.id)
    db.commit()


def login(
    payload: LoginInput, previous_token: str | None, db: Session
) -> tuple[SessionUserView, str]:
    user = db.scalar(
        select(UserAccount).where(UserAccount.login_name == payload.login_name).with_for_update()
    )
    now = datetime.now(UTC)
    valid = verify_password(
        payload.password.get_secret_value(),
        user.password_hash if user else _dummy_password_hash,
    )
    if user is None or user.status != "ACTIVE":
        raise AppError(401, "invalid_credentials")
    check_password_lock(user, now)
    if not valid:
        record_password_failure(user, now)
        db.commit()
        raise AppError(401, "invalid_credentials")
    user.failed_login_count = 0
    user.locked_until = None
    if previous_token:
        db.execute(
            update(UserSession)
            .where(
                UserSession.token_hash == token_hash(previous_token),
                UserSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
    token = secrets.token_urlsafe(32)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=token_hash(token),
            expires_at=now + timedelta(seconds=SESSION_SECONDS),
        )
    )
    db.commit()
    return SessionUserView.model_validate(user), token


def logout(token: str | None, db: Session) -> None:
    if token:
        db.execute(
            update(UserSession)
            .where(UserSession.token_hash == token_hash(token), UserSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        db.commit()
