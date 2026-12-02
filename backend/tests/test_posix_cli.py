"""Exercise OS process ownership and a real controlling PTY, without a provider."""

import os
import select
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from time import monotonic

from app.integrations import cli_process, cli_pty, process_identity


@unittest.skipUnless(os.name == "posix", "requires POSIX processes and a PTY")
class PosixCLITests(unittest.TestCase):
    def test_configured_executable_and_private_environment(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            cli = root / "codex"
            cli.touch(mode=0o600)
            self.assertFalse(cli_process.executable_available(cli))
            cli.chmod(0o700)
            self.assertTrue(cli_process.executable_available(cli))
            self.assertFalse(cli_process.executable_available(Path("codex")))
            self.assertFalse(cli_process.executable_available(root))
            env = cli_process.environment(root, root / "bin" / "node")
            self.assertEqual(env["HOME"], env["CODEX_HOME"])
            self.assertEqual(env["TMPDIR"], str(root))
            self.assertEqual(env["PATH"].split(os.pathsep)[0], str(root / "bin"))
            self.assertNotIn("DATABASE_URL", env)
            self.assertNotIn("USERPROFILE", env)

    def test_exit_status_and_descendants_released_on_leader_exit(self):
        job = cli_process.ProcessJob()
        try:
            child = job.spawn(
                [
                    sys.executable,
                    "-c",
                    "import subprocess; subprocess.Popen(['sleep','30']); exit(7)",
                ],
                stdout=subprocess.PIPE,
            )
            child.communicate(timeout=8)
            self.assertEqual(child.returncode, 7)
        finally:
            job.close()

    def test_worker_death_releases_child_and_grandchild(self):
        # Inherit stdout all the way down: communicate can see EOF only after
        # the supervisor, child and grandchild have all closed their copies.
        worker = """
import os, subprocess, sys
from app.integrations.cli_process import ProcessJob
job = ProcessJob()
program = (
    "import subprocess,time; subprocess.Popen(['sleep','30']); "
    "print('ready',flush=True); time.sleep(30)"
)
process = job.spawn([sys.executable, '-c', program], stdout=subprocess.PIPE, stderr=sys.stdout)
assert process.stdout.readline().strip() == b'ready'
print('started', flush=True)
os._exit(0)
"""
        result = subprocess.run(
            [sys.executable, "-c", worker],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True,
            timeout=8,
            check=True,
        )
        self.assertEqual(result.stdout.strip(), b"started")

    def test_pty_has_controlling_terminal_and_preserves_input_resize_and_utf8(self):
        program = """
import os, termios
with open('/dev/tty', 'rb', buffering=0) as tty:
    assert os.tcgetpgrp(tty.fileno()) == os.getpgrp()
    print('READY', termios.tcgetwinsize(0), flush=True)
    text = tty.readline().decode().strip()
    print('ANSWER', text, termios.tcgetwinsize(0), flush=True)
"""

        def read_until(terminal, marker):
            text = ""
            deadline = monotonic() + 8
            while marker not in text:
                ready, _, _ = select.select(
                    [terminal.master], [], [], max(0, deadline - monotonic())
                )
                self.assertTrue(ready, text)
                text += terminal.read(1)
            return text

        with tempfile.TemporaryDirectory() as location:
            job = cli_process.ProcessJob()
            terminal = cli_pty.spawn(
                job,
                [sys.executable, "-c", program],
                cwd=location,
                env=cli_process.environment(Path(location)),
                dimensions=(24, 80),
            )
            try:
                read_until(terminal, "READY (24, 80)")
                terminal.setwinsize(40, 120)
                terminal.write("中文\n")
                read_until(terminal, "ANSWER 中文 (40, 120)")
            finally:
                job.close()
                cli_pty.close(terminal)

    def test_live_identity_is_stable_and_exit_is_provable(self):
        identity = process_identity.current_identity()
        self.assertEqual(identity, process_identity.current_identity())
        self.assertFalse(process_identity.proven_exited(identity))
        child = subprocess.run(
            [
                sys.executable,
                "-c",
                "from app.integrations.process_identity import current_identity; "
                "print(current_identity())",
            ],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True,
            check=True,
        )
        self.assertTrue(process_identity.proven_exited(child.stdout.decode()))
