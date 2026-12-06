"""
音频设备探测脚本 —— 第一阶段技术可行性验证
用途：验证当前 Windows 机器上麦克风与系统音频环回（WASAPI Loopback）是否真实可用。
运行：python tests/probe_audio_devices.py
"""
import sys


def probe_sounddevice():
    """探测麦克风输入设备（sounddevice / PortAudio）"""
    print("=" * 60)
    print("[1] sounddevice 麦克风输入设备探测")
    print("=" * 60)
    try:
        import sounddevice as sd
        devices = sd.query_devices()
        print(f"PortAudio 版本: {sd.get_portaudio_version()}")
        print(f"共发现 {len(devices)} 个设备：\n")
        found_input = False
        for i, d in enumerate(devices):
            if d["max_input_channels"] > 0:
                found_input = True
                default_mark = " [默认]" if i == sd.default.device[0] else ""
                print(f"  [{i}] {d['name']}  "
                      f"(输入声道: {d['max_input_channels']}, "
                      f"采样率: {d['default_samplerate']:.0f}){default_mark}")
        if not found_input:
            print("  ⚠️ 未发现任何麦克风输入设备")
        else:
            print("\n  ✅ 麦克风输入设备可用")
        return True
    except Exception as e:
        print(f"  ❌ sounddevice 探测失败: {type(e).__name__}: {e}")
        return False


def probe_soundcard():
    """探测系统音频环回设备（soundcard / WASAPI）"""
    print("\n" + "=" * 60)
    print("[2] soundcard 系统音频环回（WASAPI Loopback）探测")
    print("=" * 60)
    try:
        import soundcard as sc
        print(f"soundcard 版本: {getattr(sc, '__version__', 'unknown')}")
        speakers = sc.all_speakers()
        print(f"\n发现 {len(speakers)} 个播放设备：")
        for i, s in enumerate(speakers):
            print(f"  [{i}] {s.name}")

        default_speaker = sc.default_speaker()
        print(f"\n默认播放设备: {default_speaker.name}")

        # 关键：尝试获取环回麦克风（这是捕获系统音频的核心）
        loopbacks = sc.all_microphones(include_loopback=True)
        print(f"\n包含环回的采集设备共 {len(loopbacks)} 个：")
        loopback_found = False
        for m in loopbacks:
            is_lb = getattr(m, "isloopback", False)
            tag = " ← 环回设备" if is_lb else ""
            print(f"  - {m.name}{tag}")
            if is_lb:
                loopback_found = True

        # 实际测试：用 get_microphone + include_loopback 获取环回设备并录 0.3 秒
        print("\n实际环回采集测试（0.3 秒）...")
        try:
            loopback_mic = sc.get_microphone(
                id=str(default_speaker.name), include_loopback=True
            )
            print(f"  环回采集设备: {loopback_mic.name}")
            with loopback_mic.recorder(samplerate=16000, channels=2) as rec:
                data = rec.record(numframes=int(16000 * 0.3))
            rms = (data ** 2).mean() ** 0.5
            peak = abs(data).max()
            print(f"  采集到 {len(data)} 帧，RMS={rms:.6f}, Peak={peak:.6f}")
            print("  ✅ WASAPI 环回采集接口工作正常")
            print("  ℹ️  若 RMS 为 0，说明当前没有音频在播放，属正常现象；")
            print("     播放一段音频后再测试即可看到非零值。")
        except Exception as e:
            print(f"  ⚠️ 环回采集测试失败: {type(e).__name__}: {e}")
            print("     可能需要启用『立体声混音』或安装 VB-CABLE 虚拟声卡")

        if loopback_found:
            print("\n  ✅ 系统音频环回设备可用")
        else:
            print("\n  ⚠️ 未检测到环回设备，需按文档启用立体声混音")
        return True
    except Exception as e:
        print(f"  ❌ soundcard 探测失败: {type(e).__name__}: {e}")
        return False


def main():
    print("\nListenAI 音频设备可行性探测")
    print("当前平台:", sys.platform)
    probe_sounddevice()
    probe_soundcard()
    print("\n" + "=" * 60)
    print("探测结束。详见 ARCHITECTURE.md 第 1.1 节平台限制说明。")
    print("=" * 60)


if __name__ == "__main__":
    main()
