"""Process lifetime identity for conservative local reservation recovery."""

import ctypes
import json
import os
import socket
import subprocess
import sys
from ctypes import wintypes
from pathlib import Path


def _started(pid: int) -> str | None:
    if sys.platform == "darwin":
        # macOS has no procfs. ps uses the kernel's start time; freeze its locale
        # and timezone so API and worker processes produce the same identity.
        try:
            os.kill(pid, 0)
            result = subprocess.run(
                ["/bin/ps", "-p", str(pid), "-o", "lstart="],
                capture_output=True,
                env={"LC_ALL": "C", "TZ": "UTC"},
                timeout=3,
            )
        except ProcessLookupError:
            return "gone"
        except (OSError, subprocess.TimeoutExpired):
            return None
        if result.returncode:
            return None
        return result.stdout.strip().decode("ascii") or None
    if os.name != "nt":
        try:
            return Path(f"/proc/{pid}/stat").read_bytes().rsplit(b") ", 1)[1].split()[19].decode()
        except FileNotFoundError:
            return "gone"
        except (OSError, IndexError):
            return None
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return "gone" if ctypes.get_last_error() == 87 else None
    try:
        times = [wintypes.FILETIME() for _ in range(4)]
        if not kernel.GetProcessTimes(handle, *(ctypes.byref(t) for t in times)):
            return None
        return str((times[0].dwHighDateTime << 32) | times[0].dwLowDateTime)
    finally:
        kernel.CloseHandle(handle)


def current_identity() -> str:
    return json.dumps([socket.gethostname(), os.getpid(), _started(os.getpid())])


def proven_exited(identity: str) -> bool:
    try:
        host, pid, started = json.loads(identity)
        if host != socket.gethostname() or type(pid) is not int or pid <= 0 or not started:
            return False
        actual = _started(pid)
        if started == "gone":  # Legacy macOS records lacked a usable start time.
            return actual == "gone"
        return actual is not None and actual != started
    except (ValueError, TypeError):
        return False
