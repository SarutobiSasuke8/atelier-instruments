"""Download optional, hash-pinned models only on explicit request."""

import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parent
SPECS = json.loads((ROOT / "packs.json").read_text(encoding="utf-8-sig"))


def install(key):
    spec = SPECS[key]
    folder = ROOT / "models" / key
    folder.mkdir(exist_ok=True, parents=True)
    for name, pin in spec["files"].items():
        target = folder / name
        if target.exists():
            with target.open("rb") as current:
                if hashlib.file_digest(current, "sha256").hexdigest() == pin:
                    continue
            raise ValueError(f"Existing {target} differs. Check it before retrying.")
        url = spec["urls"][name] if "urls" in spec else spec["url"] + name
        print("Downloading", name)
        with tempfile.TemporaryDirectory(dir=folder) as temp:
            path = Path(temp) / name
            digest = hashlib.sha256()
            with (
                urllib.request.urlopen(url, timeout=120) as response,
                path.open("wb") as out,
            ):
                while data := response.read(1024 * 1024):
                    digest.update(data)
                    out.write(data)
            if digest.hexdigest() != pin:
                raise ValueError("Checksum mismatch: " + name)
            path.rename(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packs", choices=list(SPECS), nargs="+")
    parser.add_argument(
        "--noncommercial",
        action="store_true",
        help="Use SPORE and OpenVPI only under their terms, linked in README",
    )
    args = parser.parse_args()
    if "sing" in args.packs and not args.noncommercial:
        parser.error("Review SPORE and OpenVPI terms before adding --noncommercial")
    for key in args.packs:
        install(key)
