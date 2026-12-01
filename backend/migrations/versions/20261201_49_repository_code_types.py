"""Store directory code types on project repository associations."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261201_49"
down_revision = "20261130_48"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "project_repository",
        sa.Column(
            "directory_code_types",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
            comment="仓库相对目录到代码类型的映射，BACKEND后端、WEB网页、FLUTTER移动端或小程序、OTHER其他，空对象沿用仓库类型",
        ),
    )


def downgrade():
    op.drop_column("project_repository", "directory_code_types")
