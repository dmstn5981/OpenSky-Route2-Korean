# Third-party notices

## Included in this repository

**OpenSky 0.9.11** (`upstream-0.9.11/` unchanged, `keyboard0911/` modified)
https://github.com/saadkamal/opensky
Copyright (c) 2026 Saad Kamal and Opensky contributors. MIT License, see [LICENSE](LICENSE).
Files changed in `keyboard0911/app`: bar.js, chat-completions.js, commands.js, i18n.js, input-guard.js, main.js, speech.js, controls/cost.js, controls/guard.js, controls/review.js. Files added: open-windows.js, start-apps.js, controls/small.js.
`package.json` in both folders is the shortened one from the official release, not the one of the source tag.

**BlackwellXceed-Dense (bxd) 0.1.0**, prompt text only
https://github.com/wjsghk7664/BlackwellXceed-Dense
Its README states Apache License 2.0, see [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt).
The function `promptOf` in `core/basalt.cjs` and in `lab/swap-bridge.cjs` reproduces the prompt text of `format_chat_messages` in `openai_server.cpp`. Modified: rewritten in JavaScript, with a shorter variant for the controller.

## Not included, needed to run

These are not distributed here. Get them from their makers and read their terms.

| Part | License stated by its maker |
|---|---|
| Electron | MIT |
| npm modules of OpenSky (koffi, ws, tesseract-wasm, electron-updater and what they need) | mostly MIT; also ISC, BSD-2-Clause, Apache-2.0, BlueOak-1.0.0, Python-2.0 |
| opensky-controls.exe | part of the official OpenSky release |
| BlackwellXceed-Dense engine | Apache-2.0 |
| Basalt 0.11 engine | MIT, Copyright (c) 2026 Jesús Gulfo |
| whisper.cpp | MIT, The ggml authors |
| Whisper, Silero VAD and Muse Glimmer model files | their own terms, not checked here |

Names and trademarks belong to their owners and are used only to describe what this software works with.
