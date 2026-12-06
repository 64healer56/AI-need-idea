"""诊断2：蓝牙耳机是否有真正的 loopback 端点能捕获系统播放声"""
import threading
import time

import numpy as np
import soundcard as sc
import sounddevice as sd

SR = 44100
speaker = sc.default_speaker()
print(f"默认扬声器: {speaker.name}")
print(f"speaker.id: {speaker.id}")

print("\n所有麦克风(含环回)的 id / isloopback:")
candidates = []
for m in sc.all_microphones(include_loopback=True):
    print(f"  - {m.name[:35]:35} isloopback={m.isloopback!s:5} id={m.id[:60]}")
    if m.isloopback and (m.name == speaker.name or m.id == speaker.id):
        candidates.append(m)

print(f"\n匹配到真正的环回设备数: {len(candidates)}")
if not candidates:
    print("❌ 该蓝牙耳机没有暴露系统音频环回端点（Windows 蓝牙音频常见限制）")
    raise SystemExit(0)

loop = candidates[0]
print(f"使用环回设备: {loop.name}, isloopback={loop.isloopback}")

captured: list[np.ndarray] = []
ready = threading.Event()


def record():
    with loop.recorder(samplerate=SR, channels=2) as rec:
        ready.set()
        end = time.time() + 1.6
        while time.time() < end:
            captured.append(rec.record(numframes=int(SR * 0.1)))


t = threading.Thread(target=record, daemon=True)
t.start()
ready.wait(timeout=3)
time.sleep(0.1)
tone = (np.sin(2 * np.pi * 880 * np.arange(int(SR * 1.2)) / SR) * 0.08).astype(np.float32)
print("播放测试音...")
sd.play(tone, SR)
sd.wait()
t.join(timeout=3)

if captured:
    data = np.concatenate(captured)
    rms = float(np.sqrt((data ** 2).mean()))
    peak = float(np.abs(data).max())
    print(f"\n真正环回采集: RMS={rms:.6f}, Peak={peak:.6f}")
    if rms > 0.001:
        print("✅ 找到可用的真正环回！可按 id 匹配修复代码")
    else:
        print("❌ 即使真正环回也捕获不到 —— 蓝牙设备未把播放流暴露给环回")
