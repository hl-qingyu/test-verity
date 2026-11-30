from sqlalchemy import exists, func, or_, select, update

from app.core.errors import AppError
from app.db.models import AnalysisNotification, Project, ProjectMember


def visible_to(actor):
    access = [Project.deleted_at.is_(None)]
    if actor.platform_role != "ADMIN":
        access.append(
            or_(
                Project.owner_id == actor.id,
                exists().where(
                    ProjectMember.project_id == Project.id, ProjectMember.user_id == actor.id
                ),
            )
        )
    return (
        AnalysisNotification.actor_id == actor.id,
        AnalysisNotification.project_id.in_(select(Project.id).where(*access).correlate(None)),
    )


def list_notifications(actor, db, before):
    visible = visible_to(actor)
    unread = db.scalar(
        select(func.count())
        .select_from(AnalysisNotification)
        .where(*visible, AnalysisNotification.read_at.is_(None))
    )
    query = (
        select(AnalysisNotification, Project.name)
        .join(Project, Project.id == AnalysisNotification.project_id)
        .where(*visible)
        .order_by(AnalysisNotification.id.desc())
        .limit(21)
    )
    if before is not None:
        query = query.where(AnalysisNotification.id < before)
    rows = db.execute(query).all()
    return {
        "unread": unread,
        "next_before": rows[19][0].id if len(rows) > 20 else None,
        "items": [
            {
                "id": row.id,
                "project_id": row.project_id,
                "project_name": name,
                "module": row.module,
                "record_id": row.record_id,
                "title": row.title,
                "status": row.status,
                "created_at": row.created_at,
                "read_at": row.read_at,
            }
            for row, name in rows[:20]
        ],
    }


def mark_read(actor, db, notification_id=None):
    query = update(AnalysisNotification).where(*visible_to(actor))
    if notification_id is not None:
        query = query.where(AnalysisNotification.id == notification_id)
    result = db.execute(
        query.values(read_at=func.coalesce(AnalysisNotification.read_at, func.now()))
        if notification_id is not None
        else query.where(AnalysisNotification.read_at.is_(None)).values(read_at=func.now())
    )
    if notification_id is not None and not result.rowcount:
        db.rollback()
        raise AppError(404, "notification_not_found")
    db.commit()
    return {"ok": True}
