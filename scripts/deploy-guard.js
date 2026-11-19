import json
import os
import subprocess
import sys

# npm run deploy  -> guarded production deploy
# Refuses to run from anywhere but the repo root (the wrong-cwd deploy trap).

root_guess = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cwd = os.getcwd()

real_root = subprocess.run(
    ["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True
).stdout.strip()

if os.path.realpath(cwd) != os.path.realpath(root_guess):
    print("✗ ABORTED: deploy must run from the repo root.")
    print(f"  You are in: {cwd}")
    print(f"  Go to:      {root_guess}  and run `npm run deploy` again.")
    sys.exit(1)

print(f"✓ repo root confirmed: {root_guess}")
subprocess.run(["vercel", "--prod", "--force"], check=True)
