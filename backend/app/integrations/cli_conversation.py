"""Public conversation messages from the private Codex app-server."""

import json
from collections import deque
from pathlib import Path

from cryptography.fernet import InvalidToken
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

from app.core.errors import AppError
from app.security.secrets import credential_cipher


def content_text(parts, types):
    return "".join(
        part["text"]
        for part in parts
        if isinstance(part, dict)
        and part.get("type") in types
        and isinstance(part.get("text"), str)
    )


def message_event(message):
    method, params = message.get("method"), message.get("params")
    if not isinstance(params, dict):
        return None
    turn = params.get("turnId")
    if not isinstance(turn, str) or not turn:
        return None
    if method == "item/agentMessage/delta":
        item_id, text = params.get("itemId"), params.get("delta")
        role, append = "assistant", True
    elif method == "item/completed":
        item = params.get("item")
        if not isinstance(item, dict):
            return None
        item_id, append = item.get("id"), False
        if item.get("type") == "userMessage" and isinstance(item.get("content"), list):
            role, text = "user", content_text(item["content"], {"text"})
        elif item.get("type") == "agentMessage":
            role, text = "assistant", item.get("text")
        else:
            return None
    else:
        return None
    if not isinstance(item_id, str) or not item_id or not isinstance(text, str) or not text:
        return None
    return {"id": item_id, "turn": turn, "role": role, "text": text, "append": append}


def read_events(path, cursor):
    events, size, more = [], 0, False
    if not path.is_file():
        return {"chunks": events, "next_cursor": cursor, "has_more": more}
    try:
        cipher = credential_cipher("ai_key_storage_unavailable")
        with path.open("rb") as source:
            source.seek(cursor)
            for line in source:
                if not line.endswith(b"\n"):
                    break
                if len(events) >= 128 or size >= 256 * 1024:
                    more = True
                    break
                raw = cipher.decrypt(line.strip())
                events.append(json.loads(raw))
                cursor += len(line)
                size += len(raw)
    except (OSError, ValueError, InvalidToken):
        raise AppError(503, "analysis_conversation_unavailable") from None
    return {"chunks": events, "next_cursor": cursor, "has_more": more}


def history(root: Path, thread_id: str | None, before: int | None, redact):
    # Older recordings have no message journal. Their rollout is the source of the dialogue.
    sessions = root / "state" / "sessions"
    if sessions.is_symlink() or not sessions.resolve().is_relative_to(root.resolve()):
        raise AppError(503, "analysis_conversation_unavailable")
    paths = sorted(sessions.rglob("*.jsonl"))
    if thread_id:
        paths = [path for path in paths if path.stem.endswith("-" + thread_id)]
    if len(paths) != 1:
        return {"items": [], "before": None}
    path = paths[0]
    items = deque(maxlen=25)
    message_count = 0
    try:
        if path.is_symlink() or not path.resolve().is_relative_to(sessions.resolve()):
            raise ValueError("invalid session path")
        turn = ""
        with path.open(encoding="utf-8") as source:
            for number, line in enumerate(source, 1):
                if (before is not None and number >= before) or not line.endswith("\n"):
                    break
                row = json.loads(line)
                payload = row.get("payload") or {}
                kind = payload.get("type")
                if (
                    row.get("type") == "session_meta"
                    and thread_id
                    and payload.get("id") != thread_id
                ):
                    raise ValueError("session identity mismatch")
                if row.get("type") == "event_msg" and kind == "task_started":
                    turn = payload.get("turn_id") or ""
                if row.get("type") == "event_msg" and kind == "user_message":
                    role, text = "user", payload.get("message")
                elif (
                    row.get("type") == "response_item"
                    and kind == "message"
                    and payload.get("role") == "assistant"
                    and isinstance(payload.get("content"), list)
                ):
                    role, text = "assistant", content_text(payload["content"], {"output_text"})
                else:
                    continue
                if isinstance(text, str) and text.strip():
                    message_count += 1
                    items.append(
                        {"id": str(number), "turn": turn, "role": role, "text": redact(text)}
                    )
    except (OSError, ValueError, TypeError, AttributeError):
        raise AppError(503, "analysis_conversation_unavailable") from None
    rows, size = [], 0
    for item in reversed(items):
        if rows and size >= 256 * 1024:
            break
        rows.append(item)
        size += len(item["text"])
    return {
        "items": list(reversed(rows)),
        "before": int(rows[-1]["id"]) if len(rows) < message_count else None,
    }


def run_turn(gateway, thread_id, model, prompt, image_paths, on_progress, capture):
    """Submit one text turn through the same private policy gateway as legacy clients."""
    try:
        with connect(
            f"ws://127.0.0.1:{gateway.port}",
            additional_headers={"Authorization": "Bearer " + gateway.token},
            compression=None,
            max_size=32 * 1024 * 1024,
        ) as connection:

            def send(method, params=None, *, request_id=None):
                message = {"method": method}
                if params is not None:
                    message["params"] = params
                if request_id is not None:
                    message["id"] = request_id
                connection.send(json.dumps(message, ensure_ascii=False))

            send(
                "initialize",
                {
                    "clientInfo": {"name": "verity", "version": "1"},
                    "capabilities": {"experimentalApi": True},
                },
                request_id=1,
            )
            while True:
                if on_progress:
                    on_progress()
                if gateway.failed.is_set() or gateway.process.poll() is not None:
                    raise AppError(503, "generation_terminal_failed")
                try:
                    response = json.loads(connection.recv(timeout=0.1))
                except TimeoutError:
                    continue
                number = response.get("id")
                if number in (1, 2, 3) and "error" in response:
                    raise AppError(502, "generation_terminal_turn_failed")
                if number == 1 and "result" in response:
                    send("initialized")
                    if thread_id:
                        send("thread/resume", {"threadId": thread_id, "model": model}, request_id=2)
                    else:
                        send("thread/start", {"model": model}, request_id=2)
                elif number == 2 and "result" in response:
                    actual = response["result"]["thread"]["id"]
                    if (
                        not isinstance(actual, str)
                        or not actual
                        or (thread_id and actual != thread_id)
                    ):
                        raise AppError(502, "generation_terminal_response_incomplete")
                    parts = [{"type": "text", "text": prompt}]
                    parts += [{"type": "localImage", "path": str(path)} for path in image_paths]
                    send("turn/start", {"threadId": actual, "input": parts}, request_id=3)
                elif response.get("method") == "item/tool/requestUserInput" and number is not None:
                    connection.send(json.dumps({"id": number, "result": {"answers": {}}}))
                if capture.done.is_set():
                    return {"exit_code": 0, "answer": capture.answer()}
    except (OSError, ValueError, KeyError, ConnectionClosed):
        raise AppError(503, "generation_terminal_failed") from None
