import re
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

LOGIN_NAME_PATTERN = r"[a-z0-9][a-z0-9_.-]{2,63}"
MAX_AVATAR_BYTES = 2 * 1024 * 1024
MAX_AVATAR_BASE64_LENGTH = 4 * ((MAX_AVATAR_BYTES + 2) // 3)


class LoginInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    login_name: str = Field(min_length=3, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=128)

    @field_validator("login_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(LOGIN_NAME_PATTERN, value):
            raise ValueError("invalid_login_name")
        return value


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    login_name: str
    display_name: str
    platform_role: str


class SessionUserView(UserView):
    updated_at: datetime
    has_avatar: bool

    @field_validator("updated_at")
    @classmethod
    def utc_version(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)


class ProfileFields(BaseModel):
    model_config = ConfigDict(extra="forbid")
    login_name: str = Field(min_length=3, max_length=64)
    display_name: str = Field(min_length=1, max_length=80)

    @field_validator("login_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return LoginInput.normalize_name(value)

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str) -> str:
        value = value.strip()
        if not value or "\0" in value:
            raise ValueError("invalid_display_name")
        return value


class ProfileUpdate(BaseModel):
    """Self service never changes login_name; only administrators can rename an account."""

    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(min_length=1, max_length=80)
    updated_at: datetime
    avatar_base64: str | None = Field(
        default=None, min_length=4, max_length=MAX_AVATAR_BASE64_LENGTH
    )

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str) -> str:
        return ProfileFields.normalize_display_name(value)


class PasswordInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def matching_passwords(self) -> "PasswordInput":
        value = self.password.get_secret_value()
        if value.isspace() or value != self.confirm_password.get_secret_value():
            raise ValueError("password_mismatch")
        value.encode("utf-8")
        return self


class PasswordChange(PasswordInput):
    current_password: SecretStr = Field(min_length=1, max_length=128)
