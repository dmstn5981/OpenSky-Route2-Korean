"use strict";
const path = require("node:path"),
  fs = require("node:fs");
const { createHash } = require("node:crypto");
function detector(voiceDir, padding = 250) {
  const file = path.join(voiceDir, "ggml-silero-v6.2.0.bin");
  if (
    ![250, 600].includes(padding) ||
    fs.realpathSync(file) !== file ||
    fs.statSync(file).size !== 885098 ||
    createHash("sha256").update(fs.readFileSync(file)).digest("hex") !==
      "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"
  )
    throw Error("detector");
  return [
    "--vad",
    "--vad-model",
    file,
    "--vad-threshold",
    "0.5",
    "--vad-min-speech-duration-ms",
    "120",
    "--vad-min-silence-duration-ms",
    "600",
    "--vad-speech-pad-ms",
    String(padding),
  ];
}
module.exports = { detector };
