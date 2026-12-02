"""Private launcher. The worker supplies fixed argv and owns the pipe's only writer."""

import fcntl
import os
import selectors
import signal
import subprocess
import sys
import termios
from contextlib import suppress


def acquire_terminal() -> None:
    # Runs after setsid in a fresh, single-threaded interpreter, never in the worker.
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)


def main() -> int:
    owner = int(sys.argv[1])
    with selectors.DefaultSelector() as selector:
        selector.register(owner, selectors.EVENT_READ)
        if selector.select(0):
            return 1
        child = subprocess.Popen(
            sys.argv[2:],
            start_new_session=True,
            preexec_fn=acquire_terminal if os.isatty(0) else None,
        )
        try:
            while child.poll() is None and not selector.select(0.1):
                pass
        finally:
            # Descendants can still hold stdout or the PTY after Codex exits.
            with suppress(ProcessLookupError):
                os.killpg(child.pid, signal.SIGKILL)
            child.wait()
    return child.returncode if child.returncode >= 0 else 128 - child.returncode


if __name__ == "__main__":
    sys.exit(main())
