from fastapi import APIRouter, Depends, Request, Response

from app.api.dependencies import DB, Actor, check_origin, limit_login, read_cookie
from app.api.encryption import ChallengeInput, EncryptedRequest, decrypt_payload, issue_challenge
from app.core.config import COOKIE_NAME, Settings
from app.core.errors import AppError
from app.modules.auth import service
from app.modules.auth.schemas import LoginInput, PasswordChange, ProfileUpdate, SessionUserView
from app.security.rate_limit import limit_requests

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/password-challenge", dependencies=[Depends(check_origin)])
def password_challenge(payload: ChallengeInput, request: Request) -> dict[str, str | int]:
    limit_login(request, "password_challenge")
    return issue_challenge(payload.path, request)


@router.post("/login", response_model=SessionUserView, dependencies=[Depends(check_origin)])
def login(
    envelope: EncryptedRequest, request: Request, response: Response, db: DB
) -> SessionUserView:
    limit_login(request)
    payload = decrypt_payload(envelope, request, LoginInput)
    user, token = service.login(payload, read_cookie(request), db)
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=service.SESSION_SECONDS,
        httponly=True,
        secure=Settings().auth_cookie_secure,
        samesite="lax",
        path="/api",
    )
    return user


@router.get("/me", response_model=SessionUserView)
def me(user: Actor) -> SessionUserView:
    return SessionUserView.model_validate(user)


@router.patch("/me", response_model=SessionUserView, dependencies=[Depends(check_origin)])
def update_profile(
    payload: ProfileUpdate, request: Request, user: Actor, db: DB
) -> SessionUserView:
    limit_requests(str(user.id), "update_profile")
    return service.update_profile(user.id, read_cookie(request), payload, db)


@router.get("/me/avatar")
def avatar(user: Actor) -> Response:
    if user.avatar_image is None:
        raise AppError(404, "avatar_not_found")
    return Response(
        user.avatar_image,
        media_type="image/webp",
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.post("/me/password", dependencies=[Depends(check_origin)])
def change_password(
    envelope: EncryptedRequest, request: Request, response: Response, user: Actor, db: DB
) -> dict[str, bool]:
    limit_login(request, "change_password")
    limit_requests(str(user.id), "change_password_user")
    payload = decrypt_payload(envelope, request, PasswordChange)
    service.change_password(user.id, read_cookie(request), payload, db)
    clear_session_cookie(response)
    return {"changed": True}


@router.post("/logout", status_code=204, dependencies=[Depends(check_origin)])
def logout(request: Request, response: Response, db: DB) -> None:
    service.logout(read_cookie(request), db)
    clear_session_cookie(response)


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE_NAME,
        path="/api",
        httponly=True,
        secure=Settings().auth_cookie_secure,
        samesite="lax",
    )
