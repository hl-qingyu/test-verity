"""Host-specific process ownership and isolated environments for the configured CLI."""

import os
import shutil
import subprocess
import sys
from pathlib import Path


def executable_available(path: Path | None) -> bool:
    if path is None or not path.is_absolute() or not path.is_file():
        return False
    if os.name == "nt":
        return path.suffix.lower() == ".exe"
    return os.access(path, os.X_OK)


def environment(home: Path, configured_node: Path | None = None) -> dict[str, str]:
    values = {"CODEX_HOME": str(home), "TMP": str(home), "TEMP": str(home)}
    if os.name == "nt":
        values.update(SystemRoot=os.environ.get("SystemRoot", r"C:\Windows"), USERPROFILE=str(home))
    else:
        # npm's Codex launcher can use /usr/bin/env node. Include its installed
        # directory without inheriting the worker's profile, keys or environment.
        node = configured_node or shutil.which("node")
        path = os.defpath
        if node and Path(node).is_absolute():
            path = str(Path(node).parent) + os.pathsep + path
        values.update(HOME=str(home), TMPDIR=str(home), PATH=path, LANG="en_US.UTF-8")
    return values


class ProcessJob:
    def __init__(self):
        self.children: list[tuple[int, subprocess.Popen]] = []
        self.windows = None
        if os.name == "nt":
            from app.integrations.windows_job import WindowsJob

            self.windows = WindowsJob()

    def spawn(self, args, **options) -> subprocess.Popen:
        if self.windows:
            process = subprocess.Popen(
                args, creationflags=0x00000004 | subprocess.CREATE_NO_WINDOW, **options
            )
            try:
                self.windows.assign_and_resume(process)
            except BaseException:
                process.kill()
                process.wait()
                for stream in (process.stdin, process.stdout, process.stderr):
                    if stream:
                        stream.close()
                raise
            return process

        # EOF on this private pipe also reaches the supervisor if the worker is killed.
        reader, owner = os.pipe()
        try:
            supervisor = Path(__file__).with_name("posix_cli_supervisor.py")
            process = subprocess.Popen(
                [sys.executable, "-I", "-S", str(supervisor), str(reader), *args],
                start_new_session=True,
                pass_fds=(reader,),
                **options,
            )
        except BaseException:
            os.close(owner)
            raise
        finally:
            os.close(reader)
        self.children.append((owner, process))
        return process

    def close(self) -> None:
        if self.windows:
            self.windows.close()
        for owner, _ in self.children:
            os.close(owner)
        for _, process in self.children:
            process.wait()
        self.children.clear()
