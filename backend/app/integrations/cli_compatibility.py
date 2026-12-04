"""Observe the single API host's configured CLI and retain its latest completed regression."""

import hashlib
import json
import logging
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import monotonic

from cryptography.fernet import Fernet

from app.core.config import Settings
from app.integrations import cli_process, codex_exec, codex_filesystem

CHECKS = ("read_turn", "cancel")
logger = logging.getLogger(__name__)


def installed(settings):
    path = settings.ai_cli_executable
    if not cli_process.executable_available(path):
        return None, None
    stat = path.stat()
    # npm launchers on POSIX can stay unchanged while the underlying binary is replaced.
    version = codex_exec.runtime_status(refresh_version=True)["version"]
    identity = [
        str(path.resolve()),
        stat.st_dev,
        stat.st_ino,
        stat.st_size,
        stat.st_mtime_ns,
        stat.st_ctime_ns,
        version,
    ]
    return hashlib.sha256(json.dumps(identity).encode()).hexdigest(), version


def run_check(case, settings, stop):
    with TemporaryDirectory(prefix="verity-cli-check-") as folder:
        root = Path(folder)
        node = codex_filesystem.node_executable()
        env = cli_process.environment(root, node)
        env.update(
            AI_CLI_EXECUTABLE=str(settings.ai_cli_executable),
            AI_CLI_TERMINAL_WORK_PATH=folder,
            AI_CLI_WORK_PATH=folder,
            AI_ENCRYPTION_KEY=Fernet.generate_key().decode(),
        )
        if node:
            env["AI_CLI_NODE_EXECUTABLE"] = str(node)
        job = cli_process.ProcessJob()
        process = None
        try:
            process = job.spawn(
                [sys.executable, "-m", "app.integrations.cli_regression", case],
                env=env,
                cwd=Path(__file__).resolve().parents[2],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            deadline = monotonic() + 90
            while process.poll() is None:
                if stop.wait(0.2):
                    return "interrupted"
                if monotonic() >= deadline:
                    return "timeout"
            return "passed" if process.returncode == 0 else "failed"
        finally:
            job.close()
            if process:
                process.wait()


class CompatibilityMonitor:
    def __init__(self):
        self.stop = Event()
        self.report = {"status": "pending"}
        self.thread = Thread(target=self.watch, name="cli-compatibility", daemon=True)

    def watch(self):
        while not self.stop.is_set():
            try:
                self.check()
            except (OSError, ValueError, subprocess.SubprocessError):
                self.report = {"status": "unavailable"}
                logger.warning("cli_compatibility_unavailable")
            self.stop.wait(60)

    def check(self):
        settings = Settings()
        revision, version = installed(settings)
        if not revision:
            self.report = {"status": "not_installed"}
            return
        record = settings.ai_cli_work_path / "compatibility.json"
        try:
            cached = json.loads(record.read_text(encoding="utf-8"))
        except (FileNotFoundError, UnicodeError, ValueError):
            cached = None
        if (
            isinstance(cached, dict)
            and cached.get("revision") == revision
            and cached.get("suite") == 1
            and isinstance(cached.get("report"), dict)
            and cached["report"].get("status") in ("passed", "failed")
        ):
            self.report = cached["report"]
            return
        results = {}
        self.report = {"status": "running", "version": version, "checks": {}}
        for case in CHECKS:
            results[case] = run_check(case, settings, self.stop)
            if self.stop.is_set():
                return
            self.report = {**self.report, "checks": results.copy()}
        if installed(Settings())[0] != revision:
            self.report = {"status": "pending"}
            return
        report = {
            "status": "passed" if all(v == "passed" for v in results.values()) else "failed",
            "version": version,
            "checked_at": datetime.now(UTC).isoformat(),
            "checks": results,
        }
        record.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        temp = record.with_suffix(".tmp")
        temp.write_text(
            json.dumps({"revision": revision, "suite": 1, "report": report}), encoding="utf-8"
        )
        temp.replace(record)
        self.report = report
