"""Record analysis completion notifications in the same transaction as task status."""

import sqlalchemy as sa
from alembic import op

revision = "20261130_48"
down_revision = "20261126_47"
branch_labels = None
depends_on = None

TASK_TABLES = (
    ("requirement_risk_analysis", "requirements"),
    ("case_generation_run", "generate"),
    ("case_analysis_run", "coverage"),
    ("code_analysis_task", "code"),
    ("change_analysis_task", "changes"),
)


def upgrade():
    op.create_table(
        "analysis_notification",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True, comment="通知主键"),
        sa.Column(
            "actor_id",
            sa.BigInteger(),
            sa.ForeignKey("user_account.id"),
            nullable=False,
            comment="接收通知的任务发起人账号ID",
        ),
        sa.Column(
            "project_id",
            sa.BigInteger(),
            sa.ForeignKey("project.id"),
            nullable=False,
            comment="任务所属项目ID",
        ),
        sa.Column(
            "module",
            sa.String(16),
            nullable=False,
            comment="分析模块：requirements需求、generate生成、coverage用例、code代码、changes变更",
        ),
        sa.Column(
            "record_id", sa.BigInteger(), nullable=False, comment="相应模块的分析任务或运行记录ID"
        ),
        sa.Column("title", sa.String(200), nullable=False, comment="任务结束时的记录名称"),
        sa.Column(
            "status",
            sa.String(16),
            nullable=False,
            comment="最终状态：COMPLETED完成、FAILED失败、CANCELLED取消",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
            comment="通知产生时间，带时区",
        ),
        sa.Column(
            "read_at", sa.DateTime(timezone=True), comment="本人标记已读时间，带时区；空表示未读"
        ),
        sa.CheckConstraint(
            "module IN ('requirements','generate','coverage','code','changes')",
            name="ck_analysis_notification_module",
        ),
        sa.CheckConstraint(
            "status IN ('COMPLETED','FAILED','CANCELLED')", name="ck_analysis_notification_status"
        ),
        comment="分析任务每次结束时发送给发起人的站内通知及已读记录",
    )
    op.create_index(
        "ix_analysis_notification_actor_id_id", "analysis_notification", ["actor_id", "id"]
    )
    op.execute(
        """
        CREATE FUNCTION record_analysis_notification() RETURNS trigger
        LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
        BEGIN
            INSERT INTO analysis_notification
                (actor_id, project_id, module, record_id, title, status)
            VALUES (NEW.actor_id, NEW.project_id, TG_ARGV[0], NEW.id, NEW.title, NEW.status);
            RETURN NEW;
        END;
        $$
        """
    )
    for table, module in TASK_TABLES:
        op.execute(
            f"""
            CREATE TRIGGER analysis_notification_after_finish
            AFTER UPDATE OF status ON {table}
            FOR EACH ROW WHEN (
                OLD.status IN ('PREPARED', 'QUEUED', 'RUNNING')
                AND NEW.status IN ('COMPLETED', 'FAILED', 'CANCELLED')
            )
            EXECUTE FUNCTION record_analysis_notification('{module}')
            """
        )


def downgrade():
    for table, _ in TASK_TABLES:
        op.execute(f"DROP TRIGGER analysis_notification_after_finish ON {table}")
    op.execute("DROP FUNCTION record_analysis_notification()")
    op.drop_table("analysis_notification")
