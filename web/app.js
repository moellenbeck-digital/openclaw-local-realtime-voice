const el = id => document.getElementById(id);
const ws = new WebSocket("ws://" + location.host + "/stream");
ws.binaryType = "arraybuffer";
let output, input, mic, capture, cursor = 0, finished = true, muted = false;
const playing = new Set();
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const levels = Array(96).fill(0);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function meter(samples = []) {
  levels.shift();
  levels.push(samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0) / 32768);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#83ebe4";
  levels.forEach((value, i) => {
    const height = 5 + Math.min(168, value * 330);
    ctx.fillRect(i * 14.6, 90 - height / 2, 8, height);
  });
}
meter();

const statusText = text => { el("status").textContent = text; };
const command = (action, data = {}) => ws.send(JSON.stringify({action, ...data}));
function settings() {
  command("set", {voice: el("voice").value, style: el("style").value});
}
function idle() {
  statusText(mic ? "Listening" : "Ready");
  el("stop").disabled = true;
  levels.fill(0);
  meter();
}
function clearAudio() {
  for (const node of playing) {
    node.onended = null;
    node.stop();
  }
  playing.clear();
  cursor = 0;
  finished = true;
  idle();
}
async function unlock() {
  output ??= new AudioContext({latencyHint: "interactive"});
  await output.resume();
}
function play(bytes) {
  if (muted || !output) return;
  const pcm = new Int16Array(bytes);
  const buffer = output.createBuffer(1, pcm.length, 24000);
  const channel = buffer.getChannelData(0);
  pcm.forEach((sample, i) => { channel[i] = sample / 32768; });
  const node = output.createBufferSource();
  node.buffer = buffer;
  node.connect(output.destination);
  if (!reduceMotion) meter(pcm);
  playing.add(node);
  node.onended = () => {
    playing.delete(node);
    if (!playing.size && finished) idle();
  };
  if (cursor < output.currentTime) cursor = output.currentTime + 0.045;
  node.start(cursor);
  cursor += buffer.duration;
}

ws.onopen = () => {
  settings();
  idle();
  el("mic").disabled = el("preview").disabled = false;
};
ws.onmessage = ({data}) => {
  if (data instanceof ArrayBuffer) return play(data);
  const msg = JSON.parse(data);
  switch (msg.event) {
    case "clear": clearAudio(); muted = false; break;
    case "listening":
      statusText("Speech detected");
      el("stt").textContent = el("tts").textContent = "—";
      break;
    case "recognizing": statusText("Transcribing …"); el("stop").disabled = false; break;
    case "transcript":
      el("stt").textContent = msg.ms + " ms";
      el("heard").textContent = msg.text;
      break;
    case "speaking":
      finished = false;
      statusText("Playing");
      el("stop").disabled = false;
      el("tts").textContent = msg.ms + " ms";
      break;
    case "done": finished = true; if (!playing.size) idle(); break;
    case "empty": clearAudio(); statusText("No words recognized. Try again."); break;
    case "error": clearAudio(); statusText("Check the speech service and try again."); break;
  }
};
function closeMic() {
  mic?.getTracks().forEach(track => track.stop());
  capture?.disconnect();
  input?.close();
  input = mic = capture = null;
  el("mic").setAttribute("aria-pressed", "false");
  el("mic").textContent = "Start microphone";
}
function stop() {
  muted = true;
  clearAudio();
  command("stop");
}
el("mic").onclick = async () => {
  if (mic) {
    closeMic();
    stop();
    el("heard").textContent = "Microphone off.";
    return;
  }
  el("mic").disabled = true;
  try {
    await unlock();
    mic = await navigator.mediaDevices.getUserMedia({audio: {
      channelCount: 1, echoCancellation: true, noiseSuppression: true
    }});
    input = new AudioContext({sampleRate: 16000});
    await input.audioWorklet.addModule("/mic.js");
    if (ws.readyState !== WebSocket.OPEN) throw Error();
    capture = new AudioWorkletNode(input, "capture");
    capture.port.onmessage = ({data}) => {
      if (!mic || ws.readyState !== WebSocket.OPEN) return;
      if (!playing.size && !reduceMotion) meter(new Int16Array(data));
      ws.send(data);
    };
    input.createMediaStreamSource(mic).connect(capture).connect(input.destination);
    await input.resume();
    el("mic").setAttribute("aria-pressed", "true");
    el("mic").textContent = "Stop microphone";
    el("heard").textContent = "Your transcript will appear here.";
    if (!playing.size) idle();
  } catch {
    closeMic();
    statusText("Microphone unavailable. Check your browser permissions.");
  } finally {
    el("mic").disabled = ws.readyState !== WebSocket.OPEN;
  }
};
el("stop").onclick = stop;
el("voice").onchange = el("style").onchange = settings;
document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  const text = el("text").value.trim();
  if (!text) return el("text").focus();
  await unlock();
  el("stt").textContent = "—";
  command("say", {text});
};
ws.onclose = () => {
  closeMic();
  clearAudio();
  el("mic").disabled = el("preview").disabled = true;
  statusText("Disconnected. Reload the page.");
};
window.addEventListener("pagehide", () => { closeMic(); clearAudio(); ws.close(); });
