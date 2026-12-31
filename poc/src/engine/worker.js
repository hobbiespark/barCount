// Runs the model in a separate thread so that the screen does not freeze.
// 화면이 멈추지 않도록 모델은 별도 스레드에서 돈다.

import { loadModel } from "./model.js";
import { Tracker } from "./tracker.js";
import { FormFrameFeatures } from "./form-features.js";
import { FPS } from "./spectrogram.js";

function reportError(error) {
  postMessage({ type: "error", code: error?.code, message: String(error?.message ?? error) });
}

let tracker = null;
let busy = false;
let phraseFeatures = null;
let phraseMode = null;

const ready = loadModel().then(
  ({ runModel, melWeights, engine, options }) => {
    tracker = new Tracker(melWeights, runModel, options);
    phraseFeatures = new FormFrameFeatures(tracker.spectrogram.bank);
    postMessage({ type: "ready", engine });
  },
  reportError,
);

async function analyzeWhileDue() {
  if (busy) return;
  busy = true;
  try {
    while (tracker.due) {
      const mode = phraseMode;
      const analysis = await tracker.analyze();
      const phrase = mode !== null && mode === phraseMode
        ? { mode, frames: phraseFeatures.read(tracker.spectrogram.frames, Math.floor(analysis.now * FPS)) }
        : null;
      postMessage({ type: "analysis", ...analysis, phrase });
    }
  } catch (error) {
    reportError(error);
  } finally {
    busy = false;
  }
}

onmessage = async ({ data }) => {
  await ready;
  if (!tracker) return;
  if (data.type === "reset") {
    tracker.reset(data.startSample);
    phraseFeatures.reset(tracker.spectrogram.nextFrame - 1);
  } else if (data.type === "phrase-mode") {
    phraseMode = data.mode;
    tracker.spectrogram.capturePitch = phraseMode !== null;
    phraseFeatures.reset(tracker.spectrogram.nextFrame - 1);
  }
  else if (data.type === "audio") {
    tracker.push(data.samples);
    analyzeWhileDue();
  }
};
