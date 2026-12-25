#!/usr/bin/env python3
from pathlib import Path
"""Watch Neverwinter guild-log exports; rebuild snapshot and push to GitHub on change."""
import hashlib, shutil, subprocess, sys, time
try:
    _log = open(Path(__file__).resolve().parent / "watch-dashboard.log", "a", buffering=1)
    sys.stdout = sys.stderr = _log
except Exception:
    pass

PROJECT = Path(__file__).resolve().parent
SOURCE = Path(r"C:\Program Files (x86)\Neverwinter_en\Neverwinter\Live\guildlogs")
POLL_SECONDS = 20
SETTLE_SECONDS = 5

def newest_roster():
    files = sorted(SOURCE.glob("GuildMembersListLogs*.csv"), key=lambda p: p.stat().st_mtime, reverse=True)
    return files[0] if files else None

def digest(paths):
    h = hashlib.sha256()
    for p in paths:
        h.update(p.name.encode()); h.update(p.read_bytes())
    return h.hexdigest()

def run(*args):
    print(">", " ".join(args), flush=True)
    return subprocess.run(args, cwd=PROJECT, text=True, capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

def update(paths):
    roster, activity, bank = paths
    data = PROJECT / "data"; data.mkdir(exist_ok=True)
    shutil.copy2(roster, data / "roster.csv")
    shutil.copy2(activity, data / "activity.csv")
    shutil.copy2(bank, data / "bank.csv")
    r = run(sys.executable, "scripts/build_snapshot.py")
    print(r.stdout, r.stderr, flush=True)
    if r.returncode: print("Build failed; not pushing."); return
    run("git", "add", "data/snapshot.json")
    if run("git", "diff", "--cached", "--quiet").returncode == 0:
        print("No snapshot changes."); return
    r = run("git", "commit", "-m", "Update guild roster snapshot")
    print(r.stdout, r.stderr, flush=True)
    if r.returncode: return
    r = run("git", "push")
    print(r.stdout, r.stderr, flush=True)
    print("Pushed." if r.returncode == 0 else "Push failed; will retry on next export.")

def main():
    print(f"Watching {SOURCE} every {POLL_SECONDS}s. Ctrl+C to stop.", flush=True)
    last = None
    while True:
        try:
            roster = newest_roster()
            activity = SOURCE / "GuildActivityLogs.csv"
            bank = SOURCE / "GuildBankLog.csv"
            if roster and activity.exists() and bank.exists():
                paths = [roster, activity, bank]
                d = digest(paths)
                if d != last:
                    time.sleep(SETTLE_SECONDS)  # let the game finish writing
                    if digest(paths) == d:
                        print("New export detected; updating...", flush=True)
                        update(paths); last = d
        except Exception as e:
            print("Error:", e, flush=True)
        time.sleep(POLL_SECONDS)

if __name__ == "__main__":
    main()
