# Atelier Voice

Render speech with Kokoro or an optional pack, or sing from an editable score and play it through the bundled VoiceBox IV keyboard. The desktop host requires Python 3.11 and Node 18+ to set up. The static vocoder can still run alone.

## Windows setup

Run these commands from this folder in a checkout, with uv and Node installed. Use a user account with normal permissions. Review [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) and the [ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) before downloading.

```powershell
uv venv --python 3.11 runtime
uv pip install --python runtime/Scripts/python.exe -r requirements.txt
New-Item -ItemType Directory -Force models
foreach ($file in 'kokoro-v1.0.onnx','voices-v1.0.bin') {
    Invoke-WebRequest "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$file" -OutFile "models/$file"
}
node ../robot-voice-vocoder/build.mjs box
& '.\Atelier Voice.cmd'
```

Rebuild box after changing VoiceBox. The launcher checks both local SHA-256 fingerprints before loading. These pins detect changed files and are derived from release downloads. They are not publisher signatures. No model or runtime is bundled in Git. For a permanent install outside a checkout, copy the host sources and built box directory and create the runtime and models in the new location. Close the console to stop the server.

## Audition

Choose a bank or All, enter up to 240 characters and press Audition. Next voice keeps the phrase and speed. Save WAV exports mono PCM. Send to VoiceBox replaces the current vocal. Save any take first. Play Z + C + B or connect MIDI. Back to voices stops playback. A new render is required after changing a control.

Automatic uses UK English for British profiles and US English otherwise. Profiles are timbres. Alternative reading modes use experimental eSpeak pronunciation. Japanese and Mandarin text conversion is unavailable. Use English to compare all 54.

## Checks and boundaries

Run `runtime/Scripts/python.exe test_voices.py` to check every voice plus five additional reading modes for non-silent audio. Listen separately for pronunciation. Run `npm test` from the repository root for the instrument tests.

The service binds to a dynamic loopback port and checks the host, origin and a session token on synthesis requests. It serves only the interface and the bundled keyboard. The host keeps no text log or preview files. Local software on the same computer is within the trust boundary. Do not expose this service through a tunnel or public web server.

## Optional local engines

The base install works with Kokoro alone. From this folder, install only the packs you want, then restart Atelier Voice. Review each source and licence before downloading. The installer verifies pinned file hashes and never unpacks executable files from the singing archives.

```powershell
# Compact English speech
runtime/Scripts/python.exe install_packs.py pico
# English speech conditioned on a synthetic reference
uv pip install --python runtime/Scripts/python.exe --only-binary :all: sherpa-onnx==2.0.4
runtime/Scripts/python.exe install_packs.py pocket
# Non-commercial singing, subject to the restrictions below
runtime/Scripts/python.exe install_packs.py sing --noncommercial
# Render the installed profiles and exercise the input checks
runtime/Scripts/python.exe matrix.py
```

- [KittenML KittenTTS 2 Pico](https://huggingface.co/KittenML/kitten-tts-2-pico) uses the English INT4 graph and four profiles. The local adapter uses Kokoro’s eSpeak phonemes with a vowel mapping, so pronunciations can differ from KittenML’s full frontend. Apache 2.0. This small model does not offer Ternary emotion tags.
- [Pocket TTS by Kyutai](https://huggingface.co/kyutai/pocket-tts) uses the [Sherpa ONNX INT8 conversion](https://huggingface.co/csukuangfj2/sherpa-onnx-pocket-tts-int8-2026-01-26), CC BY 4.0. The reference comes from Kokoro’s Emma, George or Heart. There is no recording upload. English lines are limited to 140 characters. Initial syllables can be clipped. Change the text or reselect the voice to generate a new take.
- DiffSinger runs [SPORE by Knoxstation](https://github.com/knoxstation/SPORE/releases/tag/v.0.1.1) with the [OpenVPI Community Vocoder](https://github.com/openvpi/vocoders/releases/tag/nsf-hifigan-44.1k-hop512-128bin-2024.02) (CC BY-NC-SA 4.0). **Non-commercial only.** Follow the [SPORE terms](https://github.com/knoxstation/SPORE/blob/main/TOS.md), credit SPORE when publishing and do not redistribute the bank. Observe the content and project restrictions. Local code reads the unmodified archives and uses the linguistic, variance and acoustic graphs with a programmed pitch curve.

The two singing presets contain editable phonetic scores. One row gives a MIDI note (45–81), duration in seconds (0.18–2.5) and 1–6 space-separated phonemes. For example, `60 0.5 l aa` sings “la” on C4 for half a second. Use up to 24 syllables or 12 seconds. WAVs use 44.1 kHz for singing and 24 kHz for speech.

A model becomes selectable only when all its files match the hashes in packs.json. Leave archives, runtime, recordings and model directories outside version control. The local host never calls KittenML Cloud.
