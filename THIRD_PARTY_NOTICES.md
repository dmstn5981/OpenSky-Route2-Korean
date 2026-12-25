# Third-party notices

## Included in this repository

**OpenSky 0.9.14** (`upstream-0.9.14/` unchanged, `keyboard0914/` modified)
https://github.com/saadkamal/opensky
Copyright (c) 2026 Saad Kamal and Opensky contributors. MIT License, see [LICENSE](LICENSE).
Files changed in `keyboard0914/app`: bar.js, chat-completions.js, commands.js, complete.js, i18n.js, input-guard.js, main.js, native.js, pointer.js, screen-sample.js, speech.js, vercel.js, zoom.js, and in `controls`: cost.js, guard.js, outcome.js, platform.js, question.js, review.js, windows.js, windows-helper.cs. Files added: blender_scene.py, camera.js, canvas.js, canvas.html, canvas-view.js, open-windows.js, places.js, scene.js, start-apps.js, stroke.js, strokes.js, controls/small.js.
`package.json` in both folders is the shortened one from the official release, not the one of the source tag.

**BlackwellXceed-Dense (bxd) 0.1.0**, prompt text only
https://github.com/wjsghk7664/BlackwellXceed-Dense
Its README states Apache License 2.0 (checked 2026-12-25; the repository had no separate LICENSE or NOTICE file). Full text: [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt).
The function `promptOf` in `core/basalt.cjs` reproduces the prompt text of `format_chat_messages` in `openai_server.cpp`. Modified: rewritten in JavaScript, with a shorter variant for the controller. This function stays under the Apache License 2.0; it is not relicensed under MIT.
That repository names no copyright holder. Whether part of this wording was first written by Meta for Muse Glimmer was not established here.

## Not included, needed to run

These are not distributed here. Get them from their makers and read their terms.

| Part | License stated by its maker |
|---|---|
| Electron | MIT |
| npm modules of OpenSky (koffi, ws, tesseract-wasm, electron-updater and what they need) | mostly MIT; also ISC, BSD-2-Clause, Apache-2.0, BlueOak-1.0.0, Python-2.0 |
| opensky-controls.exe | part of the official OpenSky release |
| BlackwellXceed-Dense engine | Apache-2.0. The build used here was changed locally and is not included |
| Basalt 0.11 engine | MIT, Copyright (c) 2026 Jesús Gulfo. The build used here was changed locally and is not included |
| whisper.cpp | MIT, The ggml authors |
| Muse Glimmer 1.5 (Meta) and the Win12G files made from it | Apache-2.0, as stated by [Meta](https://research.meta.ai/blog/muse-glimmer-1-5) and on the [model page](https://huggingface.co/karwin7664/BX-Muse-Glimmer-1.5-30B-Win12G-NVFP4-VTQ) |
| The 3.0-bit STQ file of Muse Glimmer 1.5, Whisper and Silero VAD model files | their own terms, not checked here |

Names and trademarks belong to their owners and are used only to describe what this software works with.
