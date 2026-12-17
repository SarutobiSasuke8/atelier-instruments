"""Exercise the local render API, optionally writing private auditions outside the repository."""

import argparse
from pathlib import Path
import io
import soundfile as sf
from atelier import engine, render
from engines import available

TEXT = "After dark, the last train leaves for London."
SCORE = """60 0.41 k ae n
62 0.34 y uw
65 0.64 hh ih r
64 0.36 m iy
60 1.12 n aa uw
60 0.36 ay
62 0.42 k ae n
67 0.64 hh ih r
65 0.38 y uw
64 1.12 n aa uw"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--examples", type=Path)
    folder = parser.parse_args().examples
    if folder:
        folder.mkdir(exist_ok=True, parents=True)
    packs = available()
    k = engine()

    def request(mode, v, text):
        return render(
            k, dict(text=text, voice=v, speed=1.0, engine=mode, lang="en-gb"), packs
        )

    for mode, v, phrase in [
        ("bad", "bf_emma", TEXT),
        ("pico", "../voice", TEXT),
        ("pocket", "af_heart", "x" * 141),
        ("sing", "SPORE", "91 9 ah"),
        ("sing", "SPORE", "60 .4 zzz"),
    ]:
        try:
            request(mode, v, phrase)
        except ValueError:
            continue
        raise AssertionError("failed input check")
    for mode, voices in {"kokoro": ["bf_emma"], **packs}.items():
        for v in voices:
            data = request(mode, v, SCORE if mode == "sing" else TEXT)
            x, s = sf.read(io.BytesIO(data))
            assert s == (44100 if mode == "sing" else 24000)
            assert len(x) > s and x.std() > 0.002 and max(abs(x)) < 0.95
            print(mode, v, s, len(x), flush=True)
            if folder:
                (folder / f"{mode}-{v}.wav").write_bytes(data)


if __name__ == "__main__":
    main()
