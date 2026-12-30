// Runs the model in a separate thread so that the screen does not freeze.
// 화면이 멈추지 않도록 모델은 별도 스레드에서 돈다.

import { loadModel } from "./model.js";
import { Tracker } from "./tracker.js";

function reportError(error) {
  postMessage({ type: "error", code: error?.code, message: String(error?.message ?? error) });
}

let tracker = null;
let busy = false;

const ready = loadModel().then(
  ({ runModel, melWeights, engine, options }) => {
    tracker = new Tracker(melWeights, runModel, options);
    postMessage({ type: "ready", engine });
  },
  reportError,
);

async function analyzeWhileDue() {
  if (busy) return;
  busy = true;
  try {
    while (tracker.due) postMessage({ type: "analysis", ...(await tracker.analyze()) });
  } catch (error) {
    reportError(error);
  } finally {
    busy = false;
  }
}

onmessage = async ({ data }) => {
  await ready;
  if (!tracker) return;
  if (data.type === "reset") tracker.reset(data.startSample);
  else if (data.type === "audio") {
    tracker.push(data.samples);
    analyzeWhileDue();
  }
};
