const { navigation, spoken } = require("./commands");
const { numberCommand } = require("./controls/numbers");

// Are these words a whole built-in command, so Opensky can act after a short
// pause? This only decides how long to wait. It never runs anything.
// “Click” can go on with “the second tab”, and typed words or a pressed key
// may be only the start. Those wait, and so does anything for the AI.
function complete(text, shortcuts, language) {
  if (["show", "hide"].includes(numberCommand(text, false, language)))
    return true;
  const step = shortcuts.peek(text, language);
  if (["scroll", "open", "copy_region"].includes(step?.action)) return true;
  return (
    step?.action === "press" &&
    (navigation(step) || !/^press\b/.test(spoken(text)))
  );
}
// Changed here: do these words end like a whole Korean sentence, a wish, an order, a
// question or a statement? Like the above it only decides how long to wait. A
// joining ending, a particle, a name or a sound of thinking can still go on.
const open = /^(?:어+|음+|그+|저+|아+|엄|흠|뭐|또|다|좀|더|잘|안|못|그리고|그래서|그러면|그럼|그런데|근데|그러니까|아니|혹시|일단|이제|지금|보다|마다|필요|영어|단어|언어|용어)$/u;
const last = (s) => (s.codePointAt(0) - 0xac00) % 28;
function finished(text) {
  const said = String(text ?? "").trim();
  if (!said || /(?:\.\.\.|…|[,:;~-])\s*$/u.test(said)) return false;
  const asked = /\?\s*$/u.test(said),
    w = said.replace(/[\s.!?"'”’)\]]+$/gu, "").split(/\s+/u).at(-1) || "";
  if (!/^[가-힣]+$/u.test(w) || open.test(w)) return false;
  if (asked) return true;
  const before = w.at(-2) || "";
  switch (w.at(-1)) {
    case "줘": case "봐": case "놔": case "둬": case "해": case "돼": case "죠": case "냐":
      return true;
    case "요":
      return !!before;
    case "오":
      return /(?:십시|시)오$/u.test(w);
    case "라":
      return /(?:해|하|가|와|봐|줘|어|아|려|워|켜|꺼|둬|놔)라$/u.test(w);
    case "자":
      return /(?:하|가|보|쓰|두|치|놓|넣|열|닫|끄|켜|찾|읽|적|만들)자$/u.test(w);
    case "까":
      return !!before && before !== "니";
    // 할래, 볼게: only behind a syllable that ends in ㄹ.
    case "래": case "게":
      return !!before && last(before) === 8;
    case "다":
      return !!before && !/^(?:보다|마다|부터다)$/u.test(w) && !/(?:보|마)다$/u.test(w);
    case "야":
      return /(?:뭐|얼마|어디|언제|누구|거|이)야$/u.test(w);
    case "어":
      return /[있없했었았겠싶갔왔됐췄켰봤졌샀썼꼈났렸쳤]어$/u.test(w);
    case "음":
      return /[있없했됐]음$/u.test(w);
  }
  // Plain orders without 줘: 눌러, 열어, 들어가.
  return /(?:눌러|열어|닫아|켜|꺼|내려|올려|넣어|지워|찾아|보내|틀어|멈춰|바꿔|골라|읽어|적어|써|보여|알려|옮겨|돌려|만들어|고쳐|줄여|늘려|키워|들어가|나가|돌아가|넘어가|내려가|올라가)$/u.test(w);
}
module.exports = { complete, finished };
