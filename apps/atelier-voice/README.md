# Atelier Voice

Render a short line locally with Kokoro and play it through the bundled VoiceBox IV keyboard. The desktop host requires Python 3.11 and Node 18+ to set up. The static vocoder can still run alone.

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

Choose a bank or All, enter up to 240 characters and press Audition. Next voice keeps the phrase and speed. Save WAV downloads mono 24 kHz PCM. Send to VoiceBox replaces the current vocal. Save any take first. Play Z + C + B or connect MIDI. Back to voices stops playback. A new render is required after changing a control.

Automatic uses UK English for British profiles and US English otherwise. Profiles are timbres. Alternative reading modes use experimental eSpeak pronunciation. Japanese and Mandarin text conversion is unavailable. Use English to compare all 54.

## Checks and boundaries

Run `runtime/Scripts/python.exe test_voices.py` to check every voice plus five additional reading modes for non-silent audio. Listen separately for pronunciation. Run `npm test` from the repository root for the instrument tests.

The service binds to a dynamic loopback port and checks the host, origin and a session token on synthesis requests. It serves only the interface and the bundled keyboard. The host keeps no text log or preview files. Local software on the same computer is within the trust boundary. Do not expose this service through a tunnel or public web server.
