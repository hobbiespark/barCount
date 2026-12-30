// Collects microphone audio into blocks of 1,024 samples and passes them on with their sample number.
// 마이크 소리를 1,024표본씩 모아 표본 번호와 함께 넘긴다.

const SIZE = 1024;

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(SIZE);
    this.filled = 0;
  }

  process([input]) {
    const channel = input[0];
    // Fill with silence when the input drops out briefly, so that the time axis does not shift.
    // 입력이 잠깐 끊겨도 시간축이 밀리지 않도록 무음으로 채운다.
    const length = channel ? channel.length : 128;
    for (let i = 0; i < length; i++) {
      this.buffer[this.filled++] = channel ? channel[i] : 0;
      if (this.filled === SIZE) {
        const samples = this.buffer;
        this.port.postMessage({ samples, endFrame: currentFrame + i + 1 }, [samples.buffer]);
        this.buffer = new Float32Array(SIZE);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("capture", Capture);
