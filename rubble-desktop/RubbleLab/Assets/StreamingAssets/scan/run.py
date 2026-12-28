"""Called by the desktop app: run.py video out.site.json. Prints one progress line at a time. Nothing leaves this Mac."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from video_to_site import ScanError, convert
try:
    out = Path(sys.argv[2]); s = convert(sys.argv[1], Path(sys.argv[1]).stem, lambda t, f: print(f"{t}, {f:.0%}", flush=True), out)
    out.write_text(json.dumps(s))
except ScanError as e:
    sys.exit(str(e).split("\n")[0])
except Exception as e:
    print(repr(e), file=sys.stderr); sys.exit("Something went wrong while making the 3D model.")
