"""Narrate the known script with a Microsoft neural voice and keep the synthesizer's own word boundaries."""
import asyncio
import json
import sys

import edge_tts

voice, text_file, out_mp3, out_json = sys.argv[1:5]
text = open(text_file, encoding="utf-8").read().strip()


async def main():
    com = edge_tts.Communicate(text, voice, boundary="WordBoundary")
    words = []
    with open(out_mp3, "wb") as f:
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                s = chunk["offset"] / 1e7
                words.append({"w": chunk["text"], "s": round(s, 3), "e": round(s + chunk["duration"] / 1e7, 3)})
    json.dump(words, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(voice, len(words), "words")


asyncio.run(main())
