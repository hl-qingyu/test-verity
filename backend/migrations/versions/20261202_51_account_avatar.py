"""Store a normalized profile avatar for each account."""

import sqlalchemy as sa
from alembic import op

revision = "20261202_51"
down_revision = "20261201_50"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_account",
        sa.Column(
            "avatar_image",
            sa.LargeBinary(),
            nullable=True,
            comment="本人头像的WebP缩略图，单位字节；为空时显示姓名首字",
        ),
    )


def downgrade() -> None:
    op.drop_column("user_account", "avatar_image")
