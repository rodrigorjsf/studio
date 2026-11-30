"""Word-timed recognition with Vosk (Kaldi), an instrument independent of whisper.

usage: vosk_words.py <model dir> <16 kHz mono wav> <out palavras.json>
"""
import json
import sys
import wave

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
model_dir, wav_path, out = sys.argv[1:4]
wf = wave.open(wav_path, "rb")
rec = KaldiRecognizer(Model(model_dir), wf.getframerate())
rec.SetWords(True)
words = []
while True:
    data = wf.readframes(4000)
    if not data:
        break
    if rec.AcceptWaveform(data):
        words += json.loads(rec.Result()).get("result", [])
words += json.loads(rec.FinalResult()).get("result", [])
json.dump([{"w": w["word"], "s": round(w["start"], 3), "e": round(w["end"], 3)} for w in words],
          open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(wav_path, len(words), "words")
