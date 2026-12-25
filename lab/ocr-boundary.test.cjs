"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { reader, hints } = require("../core/read.cjs");
const { env } = require("../core/runtime.cjs");
test("OCR length and line filter omit obvious sensitive markers", () => {
  assert.equal(
    hints(
      "성명 없는 보기\n테스트 nobody@example.invalid\n입력 https://example.invalid\n번호 1234567890\n보기\u0000",
    ),
    "성명 없는 보기\n보기",
  );
  assert.ok(
    hints("가나다라마바사아자차카타파하 가나다라\n".repeat(80)).length <= 480,
  );
  assert.equal(hints("가".repeat(170)), "");
});
test.skip(
  "local Windows OCR: joined and cancelled frames never leak into subsequent calls",
  { skip: process.platform !== "win32" },
  async () => {
    const opt = reader(env());
    const image = (id) =>
      "data:image/jpeg;base64," +
      fs
        .readFileSync(
          path.join(__dirname, "..", "results", "read-fixtures", id + ".jpg"),
        )
        .toString("base64");
    const a = image("c2-preview"),
      b = image("b5-train"),
      c = image("sample-select");
    try {
      const fresh = () => AbortSignal.timeout(2000);
      const ctrl = new AbortController();
      const first = opt.readWords(a, ctrl.signal);
      assert.equal(await opt.readWords(b, fresh()), "");
      ctrl.abort();
      assert.equal(await first, "");
      await assert.rejects(opt.readWords(b, ctrl.signal));
      assert.equal(await opt.readWords("file:///invalid", fresh()), "");
      const words = await opt.readWords(b, fresh());
      assert.match(words, /청솔역/);
      assert.doesNotMatch(words, /물안개/);
      assert.equal(
        await opt.readWords("data:image/jpeg;base64,AQID", fresh()),
        "",
      );
      assert.match(await opt.readWords(c, fresh()), /둥근 붓/);
      assert.match(await opt.readWords(a, fresh()), /물안개가 걷히는/);
    } finally {
      opt.close();
    }
    assert.equal(await opt.readWords(a, AbortSignal.timeout(600)), "");
  },
);
