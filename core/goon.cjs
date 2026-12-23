"use strict";
// Which words ask to go on with earlier work, and which tell the assistant to
// keep something in mind. Only the way of speaking counts, never a site, a
// program or a kind of work.
const earlier =
  "(?:아까|방금|어제|그저께|그제|지난번(?:에)?|저번(?:에)?|이전(?:에)?|전에|오전에|오후에|아침에|어젯밤(?:에)?|며칠\\s*전(?:에)?)";
const thing = "(?:거|것|걸|건|일|작업|업무|데|곳|부분|프로젝트)";
const act =
  "(?:해|하자|하고|할래|해라|하면|합시다|진행|가자|가\\s*줘|시작|부탁|끝내|마무리|줘|주세요)";
const plain = (s) =>
  String(s)
    .normalize("NFKC")
    .replace(/[.,!?~…"'“”‘’]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
const shapes = [
  // "하던 거 계속해", "아까 키보드 찾던 거 마저 해 줘", "멈춘 데부터 진행해"
  new RegExp(
    `(?:(?!있던|없던)[가-힣]+던|멈춘|멈췄던|중단한|중단된|끊긴|남은|못\\s*(?:한|끝낸))\\s*${thing}(?:부터|에서|을|를|은|는|도)?\\s*(?:좀\\s*)?(?:계속|이어서?|마저|재개|마무리|끝까지|진행|다시\\s*(?:${act}|$))`,
    "u",
  ),
  // "하던 거 해 줘"
  new RegExp(`하던\\s*(?:대로|${thing})(?:을|를)?\\s*(?:좀\\s*)?${act}`, "u"),
  // "계속해", "아까 이어서 해 줘"
  new RegExp(
    `^(?:(?:자|응|네|그래|그럼|이제|좋아|그거|그것|${earlier})\\s*)*(?:계속|이어서|마저)\\s*(?:좀\\s*)?${act}[가-힣\\s]*$`,
    "u",
  ),
  // "영상 작업 이어서 해 줘"
  new RegExp(
    `${thing}(?:을|를|은|는)?\\s*(?:좀\\s*)?(?:계속|이어서?|마저)\\s*(?:좀\\s*)?${act}`,
    "u",
  ),
  /^(?:please\s+)?(?:keep going|carry on|go on|continue)(?:\s+(?:with\s+)?(?:it|that|what (?:i|we|you) (?:was|were) doing|where (?:i|we|you) left off))?(?:\s+please)?$/iu,
  /\b(?:pick up|continue|carry on|resume)\b.*\b(?:where (?:i|we|you) left off|what (?:i|we|you) (?:was|were) doing|unfinished)\b/iu,
];
// What is left once the asking itself is taken away names the work.
const empty = new RegExp(
  `(?:^|\\s)(?:${earlier}|자|응|네|그래|그럼|이제|좋아|그거|그것|그|좀|내가|나|우리|너|네가|오늘|지금|(?:하던|했던)(?:${thing}(?:부터|을|를|은|는|도)?)?|멈춘|멈췄던|중단한|중단된|끊긴|남은|못|한|끝낸|대로|${thing}(?:부터|에서|을|를|은|는|도)?|계속\\S*|이어서?\\S*|마저\\S*|다시|재개\\S*|마무리\\S*|끝까지|진행\\S*|해|해줘|해라|하자|하고|줘|주세요|부탁\\S*|시작\\S*|끝내\\S*|keep|going|carry|on|go|continue|please|with|it|that|what|where|i|we|you|was|were|doing|left|off|pick|up|resume)(?=\\s|$)`,
  "giu",
);
function carriesOn(goal) {
  const s = plain(goal);
  if (!s || s.length > 120 || !shapes.some((rx) => rx.test(s))) return null;
  let about = s,
    before;
  do {
    before = about;
    about = about.replace(empty, " ").replace(/\s+/gu, " ").trim();
  } while (about !== before);
  return { about };
}
// "Keep in mind: ..." is noted, not carried out.
const teaches = (goal) => {
  const s = plain(goal);
  return (
    !/[?？]\s*$/u.test(goal) &&
    /(?:^|\s)(?:기억해|외워|알아)\s*(?:둬|두세요|두고|둬라|줘|주세요|놔|놓아|라)?요?\s*(?=$|\S)/u.test(s) &&
    (/(?:기억해|외워)\s*(?:둬|두세요|둬라|줘|주세요|놔|놓아|라)?요?$/u.test(s) ||
      /^(?:이거|이것|잘|앞으로|다음)?\s*(?:좀\s*)?(?:기억해|외워|알아)\s*(?:둬|두세요|줘|주세요|놔)/u.test(s)) &&
    !/(?:찾|검색|열|들어가|확인|읽)[가-힣]*\s*(?:서|고)\s*(?:기억|외워)/u.test(s)
  );
};
// A request for a whole piece of work, and not for one of its steps.
const wholeWork = (goal) =>
  /작업|업무|(?:한|할)\s*일|프로세스|과정|절차|순서대로|처음부터|끝까지|전부|(?:만들|제작|진행|처리|시작|완성)[가-힣]*\s*(?:줘|주세요|해|하자|봐)?/u.test(
    plain(goal),
  );
// "수요일 모임 준비해 줘": the work itself is to be done. Looking something up
// about it, or asking how it went, is another thing.
const asksToDo = (goal) =>
  !/[?？]\s*$/u.test(goal) &&
  !/(?:보여|알려|찾아|찾고|열어|읽어|틀어|말해|검색|확인|요약|설명|비교|삭제|지워|취소|멈춰|중지)[가-힣]*(?:\s*(?:줘|주세요|봐|줄래|해\s*줘|해\s*주세요|해))?\s*$/u.test(plain(goal)) &&
  /(?:해|하자|해라|할래|합시다|시작|부탁|진행|끝내|마무리|줘|주세요)(?:\s*(?:줘|주세요|봐|줄래|해|하자|놔|둬))*$/u.test(plain(goal));
module.exports = { carriesOn, teaches, wholeWork, asksToDo };
