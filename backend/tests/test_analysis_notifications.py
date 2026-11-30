import importlib.util
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.models import AnalysisNotification
from app.db.session import get_engine
from app.modules.notifications.service import list_notifications, mark_read


@unittest.skipUnless(os.environ.get("RUN_AUTH_DB_TESTS") == "1", "requires PostgreSQL opt-in")
class AnalysisNotificationTests(unittest.TestCase):
    def test_task_terminal_notifications_are_transactional_and_private(self):
        path = (
            Path(__file__).resolve().parents[1]
            / "migrations/versions/20261130_48_analysis_notifications.py"
        )
        spec = importlib.util.spec_from_file_location("analysis_notification_migration", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)
        schema = f"verity_notification_test_{uuid4().hex}"
        actor = SimpleNamespace(id=1, platform_role="TEST")
        owner = SimpleNamespace(id=2, platform_role="ADMIN")

        with get_engine().connect() as connection, connection.begin() as transaction:
            connection.execute(text(f"CREATE SCHEMA {schema}"))
            connection.execute(text(f"SET LOCAL search_path TO {schema}"))
            connection.execute(text("CREATE TABLE user_account (id bigint PRIMARY KEY)"))
            connection.execute(text("INSERT INTO user_account VALUES (1),(2)"))
            connection.execute(
                text(
                    "CREATE TABLE project (id bigint PRIMARY KEY, name text, owner_id bigint, "
                    "deleted_at timestamptz)"
                )
            )
            connection.execute(text("INSERT INTO project VALUES (1, '测试项目', 2, NULL)"))
            connection.execute(
                text("CREATE TABLE project_member (project_id bigint, user_id bigint)")
            )
            connection.execute(text("INSERT INTO project_member VALUES (1, 1)"))
            for table, _ in migration.TASK_TABLES:
                connection.execute(
                    text(
                        f"CREATE TABLE {table} (id bigint PRIMARY KEY, actor_id bigint, "
                        "project_id bigint, title text, status text)"
                    )
                )
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
            inspector = inspect(connection)
            assert inspector.get_table_comment("analysis_notification", schema=schema)["text"] == (
                AnalysisNotification.__table__.comment
            )
            assert {
                col["name"]: col["comment"]
                for col in inspector.get_columns("analysis_notification", schema=schema)
            } == {col.name: col.comment for col in AnalysisNotification.__table__.columns}

            statuses = ["COMPLETED", "FAILED", "CANCELLED", "COMPLETED", "FAILED"]
            for (table, _), status in zip(migration.TASK_TABLES, statuses, strict=True):
                connection.execute(text(f"INSERT INTO {table} VALUES (1,1,1,'任务','RUNNING')"))
                connection.execute(text(f"UPDATE {table} SET status=:status"), {"status": status})
                connection.execute(text(f"UPDATE {table} SET status=:status"), {"status": status})
                connection.execute(text(f"INSERT INTO {table} VALUES (2,1,1,'导入','COMPLETED')"))

            with Session(connection, join_transaction_mode="create_savepoint") as db:
                page = list_notifications(actor, db, None)
                assert page["unread"] == 5
                assert [item["status"] for item in reversed(page["items"])] == statuses
                assert list_notifications(owner, db, None)["items"] == []
                with self.assertRaises(AppError) as forbidden:
                    mark_read(owner, db, page["items"][0]["id"])
                self.assertEqual(forbidden.exception.detail, "notification_not_found")
                mark_read(actor, db, page["items"][0]["id"])
                assert list_notifications(actor, db, None)["unread"] == 4
                mark_read(actor, db)
                assert list_notifications(actor, db, None)["unread"] == 0
                connection.execute(text("DELETE FROM project_member"))
                assert list_notifications(actor, db, None)["items"] == []
            transaction.rollback()
