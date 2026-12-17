# Atelier VoiceBox

Start the workshop with `npm run serve` and open `/apps/robot-voice-vocoder/` on localhost. Use HTTPS on a phone. Record voice plays back a processed clip. Live mic monitors the processed signal in real time. **Wear headphones before enabling it.** Leaving the page stops input streams. Audio processing runs on the device.

- **Auto** supplies the selected patch's harmony between notes. Tap Auto to switch to **Keys** for silence on release. Try Z, C and B together, then Hold to latch a chord. Reset keys clears the latch. A key played before loading audio starts the looping vowel.
- **Valve guitar** drives a harmonically rich oscillator through a saturating preamp and low-pass filter. Sustain a note and sing wah, ee, oh. This approximates a talk box with speech analysis. It cannot hear silent mouth movements.
- **Carrier** accepts a looping synth or guitar file. Find inputs lists audio devices for a separate live instrument feed. Connect a hardware instrument through an interface and choose Enable input. External sound supplies the pitch. Built-in synth returns control to the keys and disconnects the external input.
- **Full WAV** renders the entire vocal with the current settings and held notes. **Capture output** records what plays, including note changes and live input, for up to 5 minutes. Finish and choose Save output. Save before closing the tab.
- The [classic panel](classic.html) retains the detailed filter controls, arpeggiator and JSON presets.

Run `node build.mjs <output-directory>` here to produce a self-contained index.html. Publish only that directory to a static host. No API credentials, uploads or server functions are required. The tests run with `node --test test/*.test.js`.

## VoiceBox IV performance controls

- Start the demo or load a vocal. Press Freeze vowel on a strong vowel to hold its band levels. If silent, it waits for the next voiced sound. Press again to resume following the voice.
- Switch Auto to Keys for gated playing. Legato follows the latest key while notes overlap. Drag Glide for the slide time. Switch Legato off to play chords.
- Bend covers two semitones each way and springs back when released with a pointer. Vibrato sets depth in cents at 5.6 Hz. MIDI pitch bend and CC1 operate these controls on supported devices. Formant moves the filter bank relative to the selected patch, independently of played pitch.
- Open Performance sequencer and press Record keys. Play against the looping demo or a loaded vocal. Finish keys opens the event table. Change a time in seconds, space-separated pitches, bend, vibrato or freeze. Empty notes mean release. Replay and Save WAV in this panel render the score. Save score downloads JSON. Reload the same source and the score together.
- The sequencer uses the built-in synth and records up to five minutes. Use Capture output for a live mic or a separate carrier. A recording starts a fresh event list, so save any earlier part first.

## Classic panel reference

![Robot Voice Vocoder controls](screenshot.jpg)

## Controls

Turn on Power, then play the carrier. Start with the built-in vowel, select a live microphone or load a WAV or MP3. Set voice mode, bands, formant, envelopes and dry/wet mix. Record or export the output.

## Keyboard and MIDI

The lower keyboard row starts with `Z S X D C V G B H N J M`. The upper row starts with `Q 2 W 3 E R 5 T 6 Y 7 U`. On-screen controls shift octave. Enable MIDI to play the carrier with incoming note on/off and velocity.
