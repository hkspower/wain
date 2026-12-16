"""Where the preinstalled Chromium lives.

The browser build number changes whenever the container image is refreshed
(1194 -> 1243), and a hard-coded path made every script that drives a page
fail on a perfectly good machine.  Resolve it instead of guessing:

  1. $CHROME_PATH, if set and it exists
  2. the highest-numbered /opt/pw-browsers/chromium-*/chrome-linux*/chrome

If neither exists this raises, naming what it looked for — a missing browser
must stop the run, never be papered over with a path that is not there.
"""
import glob
import os
import re


def _build(path):
    m = re.search(r"chromium-(\d+)", path)
    return int(m.group(1)) if m else 0


def find_chrome():
    env = os.environ.get("CHROME_PATH")
    if env and os.path.exists(env):
        return env
    found = sorted(glob.glob("/opt/pw-browsers/chromium-*/chrome-linux*/chrome"),
                   key=_build, reverse=True)
    for path in found:
        if os.path.exists(path):
            return path
    raise FileNotFoundError(
        "no Chromium found: set CHROME_PATH or install one under "
        "/opt/pw-browsers/chromium-*/chrome-linux*/chrome")
