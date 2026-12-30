// Opens the model with ONNX Runtime Web. Shared by the worker and the test page.
// Tries the GPU (WebGPU) first and falls back to the CPU.
// The CPU uses a single thread. In some environments, enabling threads inside a worker hung during setup.
// ONNX Runtime Web으로 모델을 연다. 작업자와 시험 페이지에서 함께 쓴다.
// GPU(WebGPU)를 먼저 쓰고, 안 되면 CPU로 내려간다.
// CPU는 한 스레드만 쓴다. 작업자 안에서 여러 스레드를 켜면 준비 단계에서 멈추는 환경이 있었다.

import { N_MELS } from "./spectrogram.js";

const root = new URL("../../", import.meta.url);
const vendor = new URL("vendor/onnxruntime-web/", root);

/**
 * An error whose code the screen can translate.
 * 화면에서 번역할 수 있도록 코드를 붙인 오류
 */
const failure = (code, message) => Object.assign(new Error(message), { code });

async function fetchBuffer(path) {
  const response = await fetch(new URL(path, root));
  if (!response.ok) throw failure("modelFile", `Could not load ${path} (${response.status})`);
  return response.arrayBuffer();
}

async function open(engine, model) {
  const file = engine === "gpu" ? "ort.webgpu.min.mjs" : "ort.wasm.min.mjs";
  let ort;
  try {
    ort = await import(new URL(file, vendor).href);
  } catch {
    throw failure("runtimeMissing", "ONNX Runtime files are missing. Run python poc/tools/get_runtime.py first.");
  }
  ort.env.wasm.wasmPaths = vendor.href;
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = "error";
  const session = await ort.InferenceSession.create(model, { executionProviders: [engine === "gpu" ? "webgpu" : "wasm"] });

  async function runModel(data, frames) {
    const input = new ort.Tensor("float32", data, [1, frames, N_MELS]);
    const output = await session.run({ spect: input });
    return { beat: output.beat.data, downbeat: output.downbeat.data };
  }

  // The first run is slow, so do it in advance. If the output is not a number, this device cannot be used.
  // 첫 실행은 느리므로 미리 돌린다. 값이 숫자가 아니면 이 장치에서는 쓸 수 없다.
  const { beat } = await runModel(new Float32Array(200 * N_MELS), 200);
  if (!beat.every(Number.isFinite)) throw failure("modelOutput", "The model returned invalid values");
  return runModel;
}

/**
 * @param {"gpu"|"cpu"|undefined} force Use only one of them, for testing.
 *   시험할 때 한쪽만 쓰게 한다
 */
export async function loadModel(force) {
  const [model, mel] = await Promise.all([fetchBuffer("model/beat_this_small.onnx"), fetchBuffer("model/mel_filterbank.bin")]);
  const melWeights = new Float32Array(mel);

  const adapter = force === "cpu" ? null : await navigator.gpu?.requestAdapter().catch(() => null);
  if (adapter && !adapter.info?.isFallbackAdapter) {
    try {
      return { engine: "gpu", runModel: await open("gpu", model), melWeights, options: {} };
    } catch (error) {
      if (force === "gpu") throw error;
      console.warn("Could not open the model on the GPU, using the CPU", error);
    }
  } else if (force === "gpu") throw failure("noGpu", "This browser cannot use the GPU");

  // The CPU is slower, so shorten the listening window.
  // CPU는 느리므로 듣는 길이를 줄인다.
  return { engine: "cpu", runModel: await open("cpu", model), melWeights, options: { windowSeconds: 6, intervalSeconds: 0.75 } };
}
