"""Organize frozen case-generation inputs for the existing read-only CLI filesystem."""

import json

from app.modules.case_generation import compact
from app.modules.requirements import analysis_materials

GUIDANCE = (
    "先读全部目录页和任务范围，再结合来源元数据逐个读取每份资料的页面或片段。"
    "按固定来源和片段标识关联正文、图片及现有用例。逐项对照页面和批注，"
    "每读完一个页面及对应批注就核对角色、操作、状态和例外，最后复查跨页流程。"
    "PARTIAL 只描述来源边界，先看 read_note，继续处理全部可读内容。"
    "截断后先分段补读，确实无法补读时在 UNFINISHED 写明具体来源、片段与阻碍，complete 保持 false。"
)


def reading_layout(data: dict, attachments: list) -> list[dict]:
    files = [
        {
            "path": "task.json",
            "description": "固定任务范围、对照用例、历史和澄清",
            "text": json.dumps(compact.model_task(data), ensure_ascii=False),
        }
    ]
    files.extend(analysis_materials.reading_files(data["materials"], attachments))
    # Keep individual tool results small even for minified HTML and single-line JSON.
    for entry in files:
        if "text" in entry:
            entry["small_parts"] = True
    return files
