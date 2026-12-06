"""诊断：戴着蓝牙耳机时，系统音频环回到底能不能捕获到声音"""
import threading
import time

import numpy as np
import soundcard as sc
import sounddevice as sd

SR = 44100
DURATION = 1.2  # 秒

speaker = sc.default_speaker()
print(f"当前默认输出: {speaker.name}")
if speaker.name != "耳机 (TWS)":
    print("（默认设备不是蓝牙耳机，但继续诊断）")

loop = sc.get_microphone(id=str(speaker.name), include_loopback=True)
print(f"环回设备: {loop.name}, isloopback={loop.isloopback}")

captured: list[np.ndarray] = []
ready = threading.Event()


def record():
    with loop.recorder(samplerate=SR, channels=2) as rec:
        ready.set()
        frames = int(SR * 0.1)
        end = time.time() + DURATION + 0.4
        while time.time() < end:
            captured.append(rec.record(numframes=frames))


t = threading.Thread(target=record, daemon=True)
t.start()
ready.wait(timeout=3)
time.sleep(0.1)

# 播放低音量测试音到默认设备（蓝牙耳机）
tone = (np.sin(2 * np.pi * 880 * np.arange(int(SR * DURATION)) / SR) * 0.08).astype(np.float32)
print("正在播放测试音（约1秒，音量较低）...")
sd.play(tone, SR)
sd.wait()
t.join(timeout=3)

if captured:
    data = np.concatenate(captured)
    rms = float(np.sqrt((data ** 2).mean()))
    peak = float(np.abs(data).max())
    print(f"\n环回采集: {len(data)} 帧, RMS={rms:.6f}, Peak={peak:.6f}")
    if rms < 0.001:
        print("❌ 结论：蓝牙耳机环回捕获到的是静音 —— 这就是戴耳机转写不了的原因")
    else:
        print("✅ 环回捕获到声音，蓝牙耳机录音可用")
else:
    print("❌ 环回采集线程没有拿到任何数据")
