"""Narrate the known script with the offline Piper voice; keep phoneme alignments when the model gives them."""
import json
import sys
import wave

from piper import PiperVoice

model, text_file, out_wav, out_json = sys.argv[1:5]
text = open(text_file, encoding="utf-8").read().strip()
voice = PiperVoice.load(model)
chunks = list(voice.synthesize(text, include_alignments=True))
with wave.open(out_wav, "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(chunks[0].sample_rate)
    for c in chunks:
        w.writeframes(c.audio_int16_bytes)
aligned = [c.phoneme_alignments for c in chunks]
json.dump({"chunks": len(chunks), "has_alignments": any(a for a in aligned), "durations": [len(c.audio_int16_bytes) / 2 / c.sample_rate for c in chunks]}, open(out_json, "w"), indent=1)
print("piper", len(chunks), "chunks; alignments:", any(a for a in aligned))
