"""Runs a student's program once per test inside the sealed runner (Phase 52.2).

Reads one JSON object on standard input:
  {"tests": ["input 1", "input 2", ...], "testMs": 2000, "memoryMb": 128,
   "outputBytes": 65536, "totalMs": 10000}
and runs `main.py` (the student's program, beside this file) once per test, each in its own
process with the test's input on its standard input and its own time, memory and output limits.
Prints one JSON line: {"results": [{"status", "stdout", "stderr", "ms"}, ...]}.

Expected outputs never come in here: the server compares, so nothing in the sandbox can read them.
"""

import json
import os
import resource
import signal
import subprocess
import sys
import time

STDERR_BYTES = 4096
CHILD_ENV = {
    "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
    "LANG": "C.UTF-8",
    "PYTHONIOENCODING": "utf-8",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHONHASHSEED": "0",
}


def limit(memory_bytes, output_bytes):
    def apply():
        for which, value in (
            (resource.RLIMIT_AS, memory_bytes),
            # Output goes to a file, so a program that prints without end is stopped at the cap.
            (resource.RLIMIT_FSIZE, output_bytes + 1),
        ):
            try:
                resource.setrlimit(which, (value, value))
            except (ValueError, OSError):
                pass  # not every system allows every limit (macOS ignores RLIMIT_AS); Linux does

    return apply


def read_capped(path, cap):
    with open(path, "rb") as f:
        data = f.read(cap + 1)
    os.remove(path)
    return data


def run_one(index, test_input, settings):
    out_path, err_path = f".out{index}", f".err{index}"
    cap = settings["outputBytes"]
    started = time.monotonic()
    status = "ok"
    with open(out_path, "wb") as out, open(err_path, "wb") as err:
        try:
            done = subprocess.run(
                [sys.executable, "main.py"],
                input=test_input.encode("utf-8"),
                stdout=out,
                stderr=err,
                timeout=settings["testMs"] / 1000,
                preexec_fn=limit(settings["memoryMb"] * 1024 * 1024, cap),
                env=CHILD_ENV,
            )
            code = done.returncode
        except subprocess.TimeoutExpired:
            status, code = "timeout", None
    ms = round((time.monotonic() - started) * 1000)
    stdout = read_capped(out_path, cap)
    # The end of what went wrong is the useful part (the error line of a traceback).
    stderr = read_capped(err_path, cap)[-STDERR_BYTES:]
    text = stderr.decode("utf-8", "replace")
    if status == "ok":
        if len(stdout) > cap or code == -signal.SIGXFSZ:
            status = "output_limit"
        elif "MemoryError" in text or code == -signal.SIGKILL:
            status = "memory"
        elif code != 0:
            status = "error"
    return {
        "status": status,
        "stdout": stdout[:cap].decode("utf-8", "replace"),
        "stderr": text,
        "ms": ms,
    }


def main():
    settings = json.loads(sys.stdin.read())
    started = time.monotonic()
    results = []
    for index, test_input in enumerate(settings["tests"]):
        if (time.monotonic() - started) * 1000 > settings["totalMs"]:
            results.append({"status": "skipped", "stdout": "", "stderr": "", "ms": 0})
            continue
        results.append(run_one(index, test_input, settings))
    sys.stdout.write(json.dumps({"results": results}) + "\n")


if __name__ == "__main__":
    main()
