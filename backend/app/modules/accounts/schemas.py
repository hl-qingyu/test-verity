from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.modules.auth.schemas import PasswordInput, ProfileFields, UserView


class UserFields(ProfileFields):
    platform_role: Literal["ADMIN", "TEST", "DEV", "PRODUCT", "MANAGER", "USER"] = "TEST"
    status: Literal["ACTIVE", "DISABLED"] = "ACTIVE"


class UserCreate(UserFields, PasswordInput):
    pass


class UserUpdate(UserFields):
    updated_at: datetime


class AccountView(UserView):
    status: str
    created_at: datetime
    updated_at: datetime


class AccountPage(BaseModel):
    items: list[AccountView]
    total: int
