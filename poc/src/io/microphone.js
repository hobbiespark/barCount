// Input layer. The app and the desktop program will replace only this file.
// 입력 연결부. 나중에 앱과 실행 프로그램에서는 이 파일만 바꿔 끼운다.

import { SAMPLE_RATE } from "../engine/spectrogram.js";

const BLUETOOTH = /bluetooth|블루투스|hands-?free|핸즈프리|headset|헤드셋|buds|airpods|qcy|c50i/i;

export const looksBluetooth = (label) => BLUETOOTH.test(label);

/**
 * Why the microphone cannot be used here ("insecure" or "unsupported"), or null.
 * 여기서 마이크를 쓸 수 없는 이유("insecure"나 "unsupported"). 쓸 수 있으면 null
 */
export function unsupportedReason() {
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) return "unsupported";
  return null;
}

/**
 * Lists the connected inputs and outputs. Names appear only after microphone access is allowed.
 * 연결된 입력과 출력 목록. 이름은 마이크를 허용한 뒤에만 나온다.
 */
export async function listDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const pick = (kind) =>
    devices
      .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== "communications")
      .map((d) => ({ id: d.deviceId, label: d.label }));
  return { inputs: pick("audioinput"), outputs: pick("audiooutput") };
}

export class Microphone {
  constructor() {
    this.context = null;
    this.stream = null;
  }

  /**
   * @param {string} deviceId Empty for the default microphone.
   *   빈 값이면 기본 마이크
   * @param {(samples: Float32Array, endFrame: number) => void} onAudio
   */
  async start(deviceId, onAudio, onEnded) {
    // Call processing cuts the low end and the decay of music, so turn all of it off.
    // 통화용 처리는 음악의 저음과 여운을 깎으므로 모두 끈다.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: { ideal: 1 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.track = this.stream.getAudioTracks()[0];
    this.track.addEventListener("ended", onEnded);

    // The model uses 22,050 Hz, so let the browser convert the sample rate.
    // 모델이 22,050 Hz를 쓰므로 브라우저가 변환하게 한다.
    this.context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
    await this.context.audioWorklet.addModule(new URL("./capture-worklet.js", import.meta.url));
    const source = this.context.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(this.context, "capture", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    node.port.onmessage = ({ data }) => onAudio(data.samples, data.endFrame);
    source.connect(node);
    await this.context.resume();
  }

  get time() {
    return this.context.currentTime;
  }

  /**
   * Connection details to show on screen. Values the browser does not report are null.
   * 화면에 보여 줄 연결 정보. 브라우저가 알려 주지 않는 값은 null
   */
  info() {
    const settings = this.track.getSettings();
    return {
      label: this.track.label,
      deviceId: settings.deviceId,
      sampleRate: settings.sampleRate ?? null,
      processing: ["echoCancellation", "noiseSuppression", "autoGainControl"].filter((k) => settings[k] === true),
      inputLatency: settings.latency ?? null,
      outputLatency: this.context.outputLatency || this.context.baseLatency || null,
    };
  }

  async stop() {
    this.track?.stop();
    if (this.context && this.context.state !== "closed") await this.context.close();
    this.context = null;
    this.stream = null;
  }
}
