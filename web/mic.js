class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pcm = new Int16Array(512);
    this.offset = 0;
  }
  process(inputs) {
    for (const sample of inputs[0][0] || []) {
      this.pcm[this.offset++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.offset === this.pcm.length) {
        this.port.postMessage(this.pcm.buffer, [this.pcm.buffer]);
        this.pcm = new Int16Array(512);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("capture", Capture);
