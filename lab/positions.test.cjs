// Tests marked "skip" need pictures or a build of the developer that are not published.
"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const {placements,layoutReader}=require("../core/read.cjs");
const {env}=require("../core/runtime.cjs");
const fs=require("node:fs"),path=require("node:path");
test("bounded image labels are incomplete, untrusted and local only",()=>{
 const info=placements("886 277 54 19 돌아가기\n10 20 200 15 테스트 test@example.invalid\n52 600 100 15 인증번호 123456\n2000 200 55 10 이동\n80 799 120 22 소식 보기");
 assert.equal(info.targets.length,2);assert(!JSON.stringify(info).includes("123456"));
 assert.deepEqual(info.targets[0],["돌아가기",886,277]);
 assert(!JSON.stringify(info).includes("invalid"));assert(!JSON.stringify(info).includes("이동"));
 assert.equal(placements("50 799 120 22 소식 보기").targets.length,0);
 assert.equal(placements("880 222 0 0 비밀 번호").targets.length,0);
});
test.skip("local Windows OCR locates the small navigation label on an isolated 1440-wide fixture",async()=>{
 const reader=layoutReader(env());
 try{
  const img="data:image/jpeg;base64,"+fs.readFileSync(path.join(__dirname,"../results/read-fixtures/c6-left.jpg")).toString("base64");
  const got=await reader.readWords(img,AbortSignal.timeout(1500));
  assert.match(got.words,/109/);
  assert(got.targets.some(([label,x,y])=>/가기/.test(label)&&x>862&&x<907&&y>265&&y<289));
 }finally{reader.close()}
});
test.skip("retain the active view title beside readings, without lingering text coordinates",async()=>{
 const o=require("../core/observations.cjs");
 const reader=layoutReader(env());
 try{
  const img="data:image/jpeg;base64,"+fs.readFileSync(path.join(__dirname,"../results/read-fixtures/c6-left.jpg")).toString("base64");
  const read=await reader.readWords(img,AbortSignal.timeout(2000));
  const p={context:{goal:"관측 자료"},sent:[]};o.addObservation(p,read);
  assert.match(p.words,/왼쪽 건물/);assert.match(p.words,/109/);assert.doesNotMatch(p.words,/885,278/);
 }finally{reader.close()}
});

test.skip("a straight page that Windows takes for a tilted one still gives every row its true place", async () => {
  const { viewReader } = require("../core/view.cjs"), { env } = require("../core/runtime.cjs"), fs = require("node:fs"), path = require("node:path");
  const v = viewReader(env()); await v.warm();
  const { items } = await v.look("data:image/jpeg;base64," + fs.readFileSync(path.join(__dirname, "tilted.jpg"), "base64")).text; v.close();
  // Measured on the page itself: the rows stand at 251, 299 and 346.
  for (const [name, y] of [["사진 고르기", 251], ["검토 표시", 346]]) { const o = items.find((i) => i.v === name); assert(o && Math.abs(o.y - y) <= 4, name + " " + o?.y); }
});
