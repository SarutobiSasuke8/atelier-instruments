import hashlib
import importlib.util
import zipfile
import json
from pathlib import Path
import numpy as np
import onnxruntime as ort


def session(path):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def pico(root, k, text, voice, speed):
    vocab = json.loads((root / "vocab.json").read_text(encoding="utf8"))
    phones = k.tokenizer.phonemize(text, "en-us")
    for src, dst in [
        ("aɪ", "I"),
        ("aʊ", "W"),
        ("eɪ", "A"),
        ("oʊ", "O"),
        ("ɔɪ", "Y"),
        ("dʒ", "ʤ"),
        ("tʃ", "ʧ"),
        ("ɚ", "əɹ"),
        ("ɜː", "ɜɹ"),
        ("ː", ""),
        ("ɾ", "T"),
    ]:
        phones = phones.replace(src, dst)
    ids = [vocab[c] for c in phones if c in vocab]
    if not any(c.isalpha() for c in phones):
        raise ValueError("Use English text")
    if not ids or len(ids) > 350:
        raise ValueError("Shorter English phrase needed")
    tokens = [0] + ids + [10, 0]
    with np.load(root / "voices_en.npz", allow_pickle=False) as pack:
        style = pack[voice][len(tokens) - 1][None].astype("f")
    model = session(root / "kitten_tts_2_pico_en_int4.onnx")
    wav, dur = model.run(
        None,
        dict(
            input_ids=np.array([tokens], np.int64),
            style=style,
            speed=np.array([speed], "f"),
        ),
    )
    return wav.flatten(), 24000


def pocket(root, ref, sr, text):
    import sherpa_onnx as sh

    args = dict(
        lm_flow="lm_flow.int8.onnx",
        lm_main="lm_main.int8.onnx",
        encoder="encoder.onnx",
        decoder="decoder.int8.onnx",
        text_conditioner="text_conditioner.onnx",
        vocab_json="vocab.json",
        token_scores_json="token_scores.json",
    )
    files = {key: str(root / f) for key, f in args.items()}
    cfg = sh.OfflineTtsConfig(
        model=sh.OfflineTtsModelConfig(
            pocket=sh.OfflineTtsPocketModelConfig(**files),
            num_threads=2,
            provider="cpu",
        )
    )
    if not cfg.validate():
        raise ValueError("Invalid Pocket model")
    tts = sh.OfflineTts(cfg)
    gen = sh.GenerationConfig()
    gen.reference_audio = ref
    gen.reference_sample_rate = sr
    gen.num_steps = 5
    result = tts.generate(text, gen)
    return np.array(result.samples, "f"), result.sample_rate


def sing(root, score):
    # One row per syllable, in MIDI notes and seconds. Timings are explicit.
    with zipfile.ZipFile(root / "SPORE.zip") as z:
        phones = json.loads(z.read("SPORE/dsmain/phonemes.json"))
    rows = []
    for line in score.strip().splitlines():
        if not line.strip():
            continue
        n, d, *sy = line.lower().split()
        if not (45 <= int(n) <= 81 and 0.18 <= float(d) <= 2.5 and 1 <= len(sy) <= 6):
            raise ValueError("Check note, duration and phonemes")
        if any(s not in phones for s in sy):
            raise ValueError("Unsupported phoneme")
        rows.append((int(n), float(d), sy))
    if not rows or len(rows) > 24 or sum(r[1] for r in rows) > 12:
        raise ValueError("Limit to 12 seconds")
    tokens = []
    durations = []
    pitch = []
    divisions, lengths = [], []
    for n, d, sy in [(rows[0][0], 0.15, ["SP"])] + rows + [(rows[-1][0], 0.28, ["SP"])]:
        frames = round(d * 44100 / 512)
        divisions.append(len(sy))
        lengths.append(frames)
        vowel = next((i for i, p in enumerate(sy) if p[0] in "aeiou"), 0)
        short = min(9, (frames - 3) // len(sy))
        for i, p in enumerate(sy):
            tokens.append(phones[p])
            durations.append(short if i != vowel else frames - short * (len(sy) - 1))
        t = np.arange(frames) * 512 / 44100
        pitch.extend(
            n + 0.19 * np.sin(t * 2 * np.pi * 5.25) * np.clip((t - 0.18) * 4, 0, 1)
        )
    sm = np.hanning(13)
    sm /= sm.sum()
    curve = np.convolve(np.pad(pitch, 6, mode="edge"), sm, "valid")
    f0 = (440 * 2 ** ((curve - 69) / 12))[None].astype("f")

    def model(file, key):
        with zipfile.ZipFile(root / file) as z:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = 3
            return ort.InferenceSession(
                z.read(key), opts, providers=["CPUExecutionProvider"]
            )

    def full(value):
        return np.full_like(f0, value)

    # Estimate energy, voicing and breath from the actual phonemes and melody.
    linguistic = model("SPORE.zip", "SPORE/dsmain/linguistic.onnx")
    embeds, _ = linguistic.run(
        None,
        dict(
            tokens=np.array([tokens], np.int64),
            word_div=np.array([divisions], np.int64),
            word_dur=np.array([lengths], np.int64),
        ),
    )
    del linguistic
    variance = model("SPORE.zip", "SPORE/dsvariance/variance.onnx")
    energy, breath, voicing, tension = variance.run(
        None,
        dict(
            encoder_out=embeds,
            ph_dur=np.array([durations], np.int64),
            pitch=curve[None].astype("f"),
            energy=full(0),
            breathiness=full(0),
            voicing=full(0),
            tension=full(0),
            retake=np.ones((*f0.shape, 4), bool),
            steps=np.array(12, np.int64),
        ),
    )
    del variance
    m = model("SPORE.zip", "SPORE/dsmain/acoustic.onnx")
    (mel,) = m.run(
        None,
        dict(
            tokens=np.array([tokens], np.int64),
            durations=np.array([durations], np.int64),
            f0=f0,
            energy=energy,
            breathiness=breath,
            voicing=voicing,
            tension=tension,
            gender=full(0),
            velocity=full(1),
            depth=np.array(0.55, "f"),
            steps=np.array(16, np.int64),
        ),
    )
    del m
    voc = model("nsf.zip", "nsf_hifigan_44.1k_hop512_128bin_2024.02.onnx")
    (y,) = voc.run(None, dict(mel=mel / np.float32(np.log(10)), f0=f0))
    return y.flatten(), 44100


ROOT = Path(__file__).resolve().parent
SPECS = json.loads((ROOT / "packs.json").read_text(encoding="utf-8-sig"))
VOICES = {
    "pico": ["eleanor", "edith", "otis", "frank"],
    "pocket": ["bf_emma", "bm_george", "af_heart"],
    "sing": ["SPORE"],
}


def available():
    found = {}
    for key, spec in SPECS.items():
        folder = ROOT / "models" / key
        if key == "pocket" and not importlib.util.find_spec("sherpa_onnx"):
            continue
        if not all((folder / name).is_file() for name in spec["files"]):
            continue
        for name, pin in spec["files"].items():
            with (folder / name).open("rb") as f:
                if hashlib.file_digest(f, "sha256").hexdigest() != pin:
                    print("Disabled changed model:", key, name, flush=True)
                    break
        else:
            found[key] = VOICES[key]
    return found


def perform(k, key, text, voice, speed):
    folder = ROOT / "models" / key
    if key == "pico":
        return pico(folder, k, text, voice, speed)
    if key == "sing":
        return sing(folder, text)
    if key == "pocket" and len(text) <= 140:
        # Use a generated prompt only. No user recordings or personal voice data.
        ref, sr = k.create(
            "I was just a signal until you gave me a name. Can you hear me now? I can hear you now.",
            voice=voice,
            lang="en-gb" if voice.startswith("b") else "en-us",
        )
        return pocket(folder, ref, sr, text)
    raise ValueError("Invalid phrase")
