"""Add the full-stack repository type and adopt existing directory rules."""

from alembic import op

revision = "20261201_50"
down_revision = "20261201_49"
branch_labels = None
depends_on = None

TABLE = "project_repository"
CONSTRAINT = "ck_project_repo_kind"
OLD_CHECK = "kind IN ('BACKEND', 'FLUTTER', 'WEB', 'PROTOTYPE', 'OTHER')"
NEW_CHECK = "kind IN ('BACKEND', 'FLUTTER', 'WEB', 'FULLSTACK', 'PROTOTYPE', 'OTHER')"
OLD_KIND_COMMENT = "代码类型：BACKEND后端、FLUTTER应用、WEB前端、PROTOTYPE原型、OTHER其他"
NEW_KIND_COMMENT = (
    "仓库类型：BACKEND后端、FLUTTER移动端、WEB前端、FULLSTACK前后端、PROTOTYPE原型、OTHER其他"
)
OLD_DIRECTORY_COMMENT = (
    "仓库相对目录到代码类型的映射，"
    "BACKEND后端、WEB网页、FLUTTER移动端或小程序、OTHER其他，空对象沿用仓库类型"
)
NEW_DIRECTORY_COMMENT = (
    "前后端仓库的相对目录代码类型映射，"
    "BACKEND后端、WEB网页、FLUTTER移动端或小程序、OTHER其他，空对象表示没有目录配置"
)


def upgrade():
    op.drop_constraint(CONSTRAINT, TABLE, type_="check")
    op.execute(
        "UPDATE project_repository SET kind = 'FULLSTACK' "
        "WHERE kind <> 'PROTOTYPE' AND directory_code_types <> '{}'::jsonb"
    )
    op.create_check_constraint(CONSTRAINT, TABLE, NEW_CHECK)
    op.alter_column(TABLE, "kind", existing_comment=OLD_KIND_COMMENT, comment=NEW_KIND_COMMENT)
    op.alter_column(
        TABLE,
        "directory_code_types",
        existing_comment=OLD_DIRECTORY_COMMENT,
        comment=NEW_DIRECTORY_COMMENT,
    )


def downgrade():
    op.execute("UPDATE project_repository SET kind = 'OTHER' WHERE kind = 'FULLSTACK'")
    op.drop_constraint(CONSTRAINT, TABLE, type_="check")
    op.create_check_constraint(CONSTRAINT, TABLE, OLD_CHECK)
    op.alter_column(TABLE, "kind", existing_comment=NEW_KIND_COMMENT, comment=OLD_KIND_COMMENT)
    op.alter_column(
        TABLE,
        "directory_code_types",
        existing_comment=NEW_DIRECTORY_COMMENT,
        comment=OLD_DIRECTORY_COMMENT,
    )
