#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""make_intro_voice.py - build-time narration for the intro cutscene (js/intro.js BEATS[i].say must match SAY below).
Needs the edge-tts package and internet (build time only; the game never calls a TTS service).
  python tools/make_intro_voice.py [i ...] -> (only beats i, ...) assets/voice/intro-0.mp3 .. intro-7.mp3 and prints durations (paste into js/intro.js voiceDur)
Duration = bytes * 8 / 48000 (edge-tts writes 24 kHz / 48 kbit/s mono CBR)."""
import asyncio, os, sys
import edge_tts

VOICE, RATE = 'vi-VN-HoaiMyNeural', '-8%'
SAY = [
    'Đây là Vương Quốc Số. Ngọc Số giữ cho các con số luôn đúng.',
    'Liên Minh Phản Diện cướp Ngọc Số, và đập vỡ nó thành năm mảnh!',
    'Quái Lỗi chui ra từ những phép tính sai! Chúng làm các con số hỏng hết!',
    'Năm tên trùm giữ năm mảnh Ngọc Số. Gom đủ, Ngọc Số sẽ lành lại.',
    'Mất Ngọc Số, các con số rối tung! Một cộng một thành năm!',
    'Thầy Cú gọi: Cần một Chiến Binh Số! Ai giỏi toán sẽ cứu Vương Quốc?',
    'Đánh bại Quái Lỗi và năm tên trùm, lấy lại năm mảnh Ngọc Số!',
    'Lên đường nào, Chiến Binh Số!',
]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'voice')

async def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    only = set(int(a) for a in sys.argv[1:])   # optional: beat indices to regenerate, e.g. "5 7"
    for i, text in enumerate(SAY):
        if only and i not in only:
            continue
        path = os.path.join(OUT, 'intro-%d.mp3' % i)
        for attempt in range(5):   # the service sometimes answers with no audio: retry
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE).save(path)
                break
            except edge_tts.exceptions.NoAudioReceived:
                await asyncio.sleep(1.5 * (attempt + 1))
        else:
            raise SystemExit('no audio for beat %d' % i)
        n = os.path.getsize(path); total += n
        print('intro-%d.mp3 %d bytes %.2f s' % (i, n, n * 8 / 48000.0))
    print('total %d bytes' % total)

if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
