from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.api.dependencies import DB, Actor, check_origin
from app.modules.notifications import service

router = APIRouter(prefix="/api/notifications", tags=["notifications"])
MAX_ID = 9223372036854775807


@router.get("")
def notifications(
    actor: Actor, db: DB, before: Annotated[int | None, Query(gt=0, le=MAX_ID)] = None
):
    return service.list_notifications(actor, db, before)


@router.put("/read", dependencies=[Depends(check_origin)])
def read_all(actor: Actor, db: DB):
    return service.mark_read(actor, db)


@router.put("/{notification_id}/read", dependencies=[Depends(check_origin)])
def read_one(actor: Actor, db: DB, notification_id: Annotated[int, Path(gt=0, le=MAX_ID)]):
    return service.mark_read(actor, db, notification_id)
