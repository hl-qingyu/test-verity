"""Native terminal input, output and window sizing for the Codex remote client."""

import codecs
import errno
import os
import signal

from app.integrations.cli_process import ProcessJob


def spawn(job: ProcessJob, args, *, cwd, env, dimensions):
    if job.windows:
        from winpty import PtyProcess

        process = PtyProcess.spawn(args, cwd=cwd, env=env, dimensions=dimensions)
        try:
            job.windows.assign_pid(process.pid)
        except BaseException:
            if process.isalive():
                process.kill(signal.SIGTERM)
            close(process)
            raise
        return process
    return PosixTerminal(job, args, cwd, env, dimensions)


def close(process) -> None:
    if os.name == "nt":
        process.wait()
        # pywinpty marks closed during wait before releasing the relay sockets.
        process.closed = False
        process.close(force=True)
    else:
        os.close(process.master)


class PosixTerminal:
    def __init__(self, job, args, cwd, env, dimensions):
        import termios

        self.decoder = codecs.getincrementaldecoder("utf-8")("replace")
        self.master, slave = os.openpty()
        try:
            termios.tcsetwinsize(slave, dimensions)
            self.process = job.spawn(
                args, cwd=cwd, env=env, stdin=slave, stdout=slave, stderr=slave
            )
        except BaseException:
            os.close(self.master)
            raise
        finally:
            os.close(slave)

    def read(self, size: int) -> str:
        try:
            chunk = os.read(self.master, size)
        except OSError as exc:
            if exc.errno != errno.EIO:
                raise
            chunk = b""
        text = self.decoder.decode(chunk, final=not chunk)
        if not chunk and not text:
            raise EOFError
        return text

    def write(self, value: str) -> None:
        remaining = memoryview(value.encode())
        while remaining:
            remaining = remaining[os.write(self.master, remaining) :]

    def setwinsize(self, rows: int, cols: int) -> None:
        import termios

        termios.tcsetwinsize(self.master, (rows, cols))

    def isalive(self) -> bool:
        return self.process.poll() is None

    @property
    def exitstatus(self) -> int | None:
        return self.process.returncode
