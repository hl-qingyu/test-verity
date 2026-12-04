"""Two fixed, offline scenarios for the installed CLI. Run in a disposable workspace."""

import json
import secrets
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread
from uuid import uuid4

from app.integrations import codex_terminal


class CheckCancelled(Exception):
    pass


def run(case: str) -> bool:
    if case not in ("read_turn", "cancel"):
        raise ValueError("unknown_check")
    key, marker = secrets.token_hex(24), secrets.token_hex(16)
    requested, release, read_back = Event(), Event(), Event()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            if self.path != "/responses" or self.headers.get("Authorization") != "Bearer " + key:
                self.send_error(403)
                return
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4 * 1024 * 1024:
                self.send_error(413)
                return
            payload = json.loads(self.rfile.read(size))
            if case == "cancel":
                requested.set()
                release.wait(60)
                return
            if requested.is_set():
                outputs = [
                    item.get("output")
                    for item in payload.get("input", [])
                    if item.get("type") in ("custom_tool_call_output", "function_call_output")
                ]
                if marker in json.dumps(outputs):
                    read_back.set()
                item = {
                    "id": "msg_check",
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type": "output_text", "text": "regression complete"}],
                }
            else:
                requested.set()
                item = {
                    "id": "call_read",
                    "type": "custom_tool_call",
                    "name": "exec",
                    "call_id": "read",
                    "namespace": "functions",
                    "input": (
                        "text(await tools.mcp__filesystem__read_text_file({path:'input.json'}))"
                    ),
                }
            item["status"] = "completed"
            response = {
                "id": "resp_check",
                "object": "response",
                "model": payload["model"],
                "status": "completed",
                "output": [item],
                "usage": {"input_tokens": 1, "output_tokens": 1, "total_tokens": 2},
            }
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for event in [
                {
                    "type": "response.created",
                    "response": {**response, "status": "in_progress", "output": []},
                },
                {
                    "type": "response.output_item.added",
                    "output_index": 0,
                    "item": {**item, "status": "in_progress"},
                },
                {"type": "response.output_item.done", "output_index": 0, "item": item},
                {"type": "response.completed", "response": response},
            ]:
                self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())

    def progress():
        if case == "cancel" and requested.is_set():
            raise CheckCancelled()

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        listener = Thread(target=server.serve_forever, daemon=True)
        listener.start()
        try:
            result = codex_terminal.run(
                f"http://127.0.0.1:{server.server_port}",
                "gpt-6.1-sol",
                key,
                "low",
                identity=str(uuid4()),
                execution=1,
                fixed_input={"sample": marker},
                initial_prompt="Read the local sample.",
                conversation=True,
                on_progress=progress,
            )
            return (
                case == "read_turn"
                and read_back.is_set()
                and result["answer"] == "regression complete"
            )
        except CheckCancelled:
            # run() has completed its normal job and gateway cleanup before returning here.
            return case == "cancel"
        finally:
            release.set()
            server.shutdown()
            listener.join()


if __name__ == "__main__":
    sys.exit(0 if run(sys.argv[1]) else 1)
