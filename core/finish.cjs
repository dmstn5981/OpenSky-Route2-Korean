"use strict";
// Whether a task may end here. The person gave one spoken request and is not
// there to decide the next click, so a question or an early "cannot" goes back
// to the model with the kinds of ways it has not tried yet. One mechanism for
// every site and program: it looks at what was done, never at what is asked.
const { history, hanging, landed, HUNG } = require("./progress.cjs");
// A long task may take as many steps as it needs. This only ends one that goes
// round in circles for many minutes.
const MOST = 60;
const LAST_INPUT = MOST - 1;
// The words as spoken count, also when "go on" was found to mean an earlier request.
const pointsBack = (p) => require("./mind.cjs").pointsBack(p.context.said || p.context.goal);
// Pushes without any progress in between, and in the whole task.
const STREAK = 3;
const TOTAL = 14;

// "If there are two, ask me first" makes a question the right ending.
const mayAsk = (goal) =>
  /물어\s*(?:봐|보|본)|(?:확인|허락|동의)(?:을|를)?\s*(?:받|구하)|여쭤|(?:말|얘기|알려)\s*(?:해|주)?\s*(?:주고|준)?\s*(?:나서|다음에)\s*(?:해|진행)/u.test(
    goal,
  );
// "Look into this" asks for something that isn't known yet. Reading the screen
// back is no answer to it, unless the words point at what is on the screen.
const looksInto = (goal) =>
  /알아\s*(?:봐|보|내)|조사|리서치|검색(?!\s*(?:창|결과|어|기록|란))|\b(?:search|research|look\s+(?:up|into)|find\s+out)\b/iu.test(
    goal,
  ) ||
  // "Find" can also mean a place on this very screen.
  (/(?:찾아|뒤져)\s*(?:봐|보|줘|주|내|서|라)/u.test(goal) &&
  !/(?:화면|여기|페이지|창|문서|글)\s*(?:에|에서|안에서|안에)\s*(?:보이|있|나온|적힌|써|찾)/u.test(
    goal,
  ));
// "Find it and sum it up": the person wants what a source says, so being on its
// page is only the beginning. Not for what already stands on this screen.
const wantsContent = (goal) =>
  !readsScreen(goal) &&
  /(?:정리|요약|분석|비교|설명|소개)(?:을|를|도|만)?\s*(?:좀\s*)?(?:해|하|부탁)|(?:내용|핵심|요점|줄거리|장단점|차이)(?:을|를|이|가|은|는|도|만)?\s*(?:좀\s*)?(?:알려|말해|뽑|추려|찾|읽|정리|뭐|무엇)|읽고|읽어\s*보고|\b(?:summari[sz]e|sum\s+up|compare|explain)\b/iu.test(
    goal,
  );
// Requests that take several steps get a longer thought at the start.
const deep = (goal) =>
  looksInto(goal) ||
  wantsContent(goal) ||
  /(?:하고|한\s*(?:다음|뒤|후)|해서|찾아서|들어가서|열어서|열고|그리고|보고)\s/u.test(goal);
// A number that stands in the notes from earlier, but on no picture of this task
// and in nothing the person said, is no result.
function fromNotes(p, text) {
  if (!p.context.memory) return false;
  const digits = (s) =>
    new Set(String(s).normalize("NFKC").match(/\d+(?:[.,:]\d+)*/gu) || []);
  const { about, earlierRequests, ...notes } = p.context.memory;
  const noted = digits(JSON.stringify(notes));
  const known = digits(
    [
      p.context.goal,
      p.context.thisComputer,
      JSON.stringify(p.context.previous || []),
      p.words,
      p.context.untrustedOCR,
      JSON.stringify(p.items || []),
      ...p.sent.flatMap((s) => [s.words, s.note]),
    ].join(" "),
  );
  return [...digits(text)].some((n) => noted.has(n) && !known.has(n));
}
// "Which day", "how many" and "how much" are answered with a value. "Every last
// Monday" or "it is written there" is not one yet.
const VALUE =
  /며\s*칠|몇\s*(?:일|월|시|분|개|명|번|층|원|장|권|호|대|살|년|주|퍼센트|도|킬로|미터)|얼마(?!\s*(?:전|나\s*(?:좋|괜찮)))|\bhow\s+(?:many|much)\b|\bwhat\s+(?:date|time|price)\b/iu;
const COUNTED =
  /\d|(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열|한|두|세|네|스무|스물|서른|마흔|쉰|백|천|만)\s*(?:개|명|번|층|시|분|장|권|대|살|가지|곳|마리|원|달|주|잔|병|켤레|송이)|무료|공짜|없습니다|오늘|내일|모레|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|free|none)\b/iu;
const lacksValue = (goal, text) => VALUE.test(goal) && !COUNTED.test(text);
const didNothing = (p) =>
  !p.sent.some(
    (s) =>
      s.action &&
      !["wait", "zoom"].includes(s.action) &&
      !s.feedbackInfo?.withheld,
  );
// The last sentence, without anything quoted from the screen.
function asksPerson(text) {
  const plain = text
    .replace(/["“'‘「『][^"”'’」』]*["”'’」』]/gu, "")
    .trim();
  const last = plain.split(/(?<=[.!?？。])\s+/u).at(-1) || "";
  return (
    /[?？]\s*$/u.test(last) ||
    /(?:까요|을지요|실래요|시겠어요|시겠습니까)[.\s]*$/u.test(last) ||
    /(?:주세요|주십시오|주시기 바랍니다|주시면 [^.]*|부탁드립니다|바랍니다)[.\s]*$/u.test(
      last,
    )
  );
}
// "What does it say here?" is answered by reading, so there is nothing to hold
// the answer against and the person gets it at once.
const readsScreen = (goal) =>
  /(?:써|적혀|쓰여)\s*있|읽어|보이는|이\s*화면에서|화면[^.]*(?:뭐|무엇|무슨|어떤|설명|요약|상태)/u.test(
    goal,
  );
const canAct = (p) =>
  !p.readOnly &&
  p.sent.length < LAST_INPUT &&
  hanging(history(p)).filter((x) => x.index >= (p.plan?.at || 0)).length < HUNG;

// "It is not A but B" or "could not be confirmed" as a final answer says itself
// that the goal was not reached. The search goes on. Said again, it is believed.
const admitsMiss = (text) =>
  /찾지\s*못|찾을\s*수\s*없|확인하지\s*못|확인할\s*수\s*없|확인되지\s*않|보이지\s*않|(?:알|판단할|확정할|단정할|답할|확답할|파악할|비교할)\s*수\s*(?:는\s*)?없|불분명|[가-힣](?:이|가)\s*아니라\s/u.test(
    text.replace(/["“'‘「『][^"”'’」』]*["”'’」』]/gu, ""),
  );
// An answer was held against the goal, and all the model could think of since
// was going over steps that are done. So nothing is missing and the answer
// stands. Without this it walks between finished pages until the time is up.
const OVER = new Set(["pressed", "undo", "circling", "loop", "same_spot", "typed"]);
const stands = (p, code) =>
  (OVER.has(code) &&
    (p.asked?.findLast((a) => a.code === "check")?.tried?.text || p.checked)) ||
  "";
// "Open the notices": one press, the page is another one now and shows the very
// words that were asked for. The pictures prove it, so nothing is left to hold
// against the goal and the person need not wait for a second look.
const opensOnly = (goal) =>
  /(?:들어가|열어|눌러|클릭해|이동해|넘어가|띄워|가)\s*(?:줘|주세요|주라|봐|줄래)?\s*[.!]?\s*$/u.test(goal.trim()) &&
  !deep(goal) &&
  !VALUE.test(goal) &&
  !/말고|빼고|제외|아니라|만약|있으면|없으면|둘\s*다|모두|전부|[,，]/u.test(goal);
function arrived(p) {
  if (p.readOnly || p.detail || !p.context?.goal || !landed(p)) return false;
  // The name itself may hold any word, so only the rest of the request counts.
  const name = history(p).findLast((s) => s.label)?.label || "";
  return opensOnly(p.context.goal.replace(name, " ")) && !pointsBack(p);
}
// A fact can be missing from a site altogether. After many steps for a question
// the model is reminded of where it has been, so it can say so in time instead
// of walking the same menus until the steps are used up. It decides itself.
const ASKS = /알려|몇|얼마|언제|어디|누구|무엇|뭐|뭔|무슨|어떤|인지|있는지|있나|있어\s*\?|\?\s*$/u;
const reads = (goal) => wantsContent(goal) || ASKS.test(goal);
const MANY = 9;
// Being persistent is right as long as something new turns up. Five searches
// with other words that all came back empty, within a dozen steps for one
// fact, mean that it is not there. Tasks that change something never end here.
const EMPTIES = 5;
const DOZEN = 12;
const enough = (p) =>
  !p.readOnly &&
  !p.detail &&
  ASKS.test(p.context.goal) &&
  !wantsContent(p.context.goal) &&
  p.sent.length >= DOZEN &&
  new Set(p.sent.filter((s, i) => s.action === "fill" && (p.sent[i + 1] ? p.sent[i + 1].emptied : p.context.nothingFound)).map((s) => s.text)).size >= EMPTIES;
function placesLooked(p) {
  if (p.readOnly || p.detail || p.sent.length < MANY || !ASKS.test(p.context.goal)) return "";
  const acts = history(p);
  if (acts.length < MANY) return "";
  const names = [
    ...new Set(acts.filter((s) => s.outcome !== "none").map((s) => (s.action === "fill" ? "search: " + s.text : s.action.includes("click") ? s.label : "")).filter(Boolean)),
  ].slice(-12);
  if (enough(p))
    return {
      places: names,
      now: "Enough: many different searches found nothing and the likely pages were read. Do not search or press again. Answer now in result, as a fact, that it is not stated there, and name the places you looked at. Never fill in a value of your own.",
    };
  return {
    places: names,
    now: "Was one of these the place where the asked fact would stand, and it was not there? Then it is most likely not given here at all. Take at most one more way that was never used, such as the whole web by the address bar if one is there. After that answer in result, as a fact, that it is not stated there and name where you looked. Never fill in a value of your own.",
  };
}
// One plain fact was asked for, and every number of the answer stands on this
// very picture. The second look never changed such an answer, so the person gets
// it at once. Where something had to be chosen or compared it is still taken.
const CHOICE =
  /가장|제일|첫|마지막|최근|최신|최저|최고|처음|이후|이전|이내|이상|이하|넘|보다|빼고|제외|말고|아닌|중에|중에서|가운데|모두|전부|각각|비교|차이|합계|합쳐|평균|남은|다음|매주|매달|까지|부터|싼|비싼|빠른|늦은|많은|적은|큰|작은|\b(?:first|last|latest|cheapest|after|before|except|all|both|than)\b/iu;
const digitsOf = (s) => String(s).normalize("NFKC").match(/\d+(?:[.,:]\d+)*/gu) || [];
function plainFact(p, d) {
  const { goal } = p.context;
  const found = digitsOf(d.text);
  if (!found.length || !VALUE.test(goal) || CHOICE.test(goal) || deep(goal) || pointsBack(p) || p.plan) return false;
  const here = digitsOf([p.context.untrustedOCR, ...(p.items || []).map((o) => o.v)].join(" "));
  return found.every((n) => here.includes(n)) && !lacksValue(goal, d.text);
}
// "" when the answer may go to the person.
function tooEarly(p, d) {
  if (!p.context || !p.sent) return "";
  // Checked first and without a limit: the notes are taken away with it.
  if (d.a === "result" && !pointsBack(p) && fromNotes(p, d.text))
    return "from_notes";
  if (mayAsk(p.context.goal) || !canAct(p)) return "";
  if ((p.pushes || 0) >= STREAK || (p.pushTotal || 0) >= TOTAL) return "";
  if (d.a === "blocked") {
    // A wall only the person can pass is believed on the second statement.
    return d.needs === "person" && p.pushes ? "" : "gave_up";
  }
  // After a long search it is believed at once.
  if (d.a === "result" && (p.pushes || 0) < 2 && admitsMiss(d.text) && !p.context.alreadyLooked)
    return "not_it";
  if (asksPerson(d.text)) return "asks_person";
  if (
    d.a === "result" &&
    !d.seen &&
    (p.pushes || 0) < 2 &&
    looksInto(p.context.goal) &&
    didNothing(p)
  )
    return "only_read";
  if (
    d.a === "result" &&
    !d.seen &&
    !(p.pushes || 0) &&
    wantsContent(p.context.goal) &&
    // Two places are compared by going to both, not by reading one to its end.
    !/비교|차이|compare/iu.test(p.context.goal) &&
    !p.sent.some((s) => s.action === "scroll" && s.dy > 0)
  )
    return "only_top";
  if (
    d.a === "result" &&
    !p.asked?.some((a) => a.code === "no_value") &&
    !p.sent.some((s) => s.asked?.code === "no_value") &&
    !p.context.alreadyLooked &&
    lacksValue(p.context.goal, d.text)
  )
    return "no_value";
  // Every answer is held against the request once before the person hears it.
  // It costs one short reply at the very end and never the same twice.
  if (
    d.a === "result" &&
    !p.checked &&
    !arrived(p) &&
    !plainFact(p, d) &&
    !p.asked?.some((a) => a.code === "check") &&
    !(didNothing(p) && readsScreen(p.context.goal))
  )
    return "check";
  return "";
}
// Words searched so far in this request, and the single words among them that
// were never searched alone. A name heard wrongly often holds one right word.
function searched(p) {
  const did = [
    ...new Set(
      p.sent
        .filter((s) => s.action === "fill" && s.text)
        .map((s) => s.text.trim()),
    ),
  ];
  const alone = [...new Set(did.flatMap((t) => t.split(/\s+/u)))].filter(
    (w) => [...w].length >= 2 && !did.includes(w),
  );
  return { did: did.slice(-4), alone: alone.slice(-4) };
}
const quoted = (list) => list.map((w) => JSON.stringify(w)).join(", ");
const otherWords = ({ did, alone }) =>
  alone.length
    ? "search again for one single word alone: " + quoted(alone)
    : "search again with other words than " +
      quoted(did) +
      ", such as a spelling that sounds alike";
// The page itself says that the search just sent found nothing.
const EMPTY =
  /결과[가는이]?(?:하나도)?[없업]|찾을수없|찾지못|일치하는.{0,14}없|noresults|nomatches|didnotmatch/iu;
function emptySearch(p) {
  const last = history(p).at(-1);
  if (last?.action !== "fill" || !last.submit || last.outcome === "none")
    return "";
  const text = (p.items || []).map((o) => o.v).join("").replace(/\s/gu, "");
  return EMPTY.test(text)
    ? "This search found nothing. Do not go back. In the same box, " +
        otherWords(searched(p)) +
        "."
    : "";
}
// Kinds of ways that were not used since the page last changed as a whole.
function untried(p) {
  const acts = history(p);
  let from = acts.length;
  while (from > 0 && acts[from - 1].size !== "page") from--;
  const here = acts.slice(from);
  const did = (test) => here.some(test);
  const zoomed = p.sent.slice(here[0]?.index ?? p.sent.length);
  const ways = [];
  if (!did((s) => s.action === "scroll" && s.dy > 0))
    ways.push("scroll down for the rest of the page");
  const words = searched(p);
  if (words.did.length) ways.push(otherWords(words));
  else ways.push("a visible search or filter box");
  if (!did((s) => s.action?.includes("click")))
    ways.push("a link, tab, menu or category that leads closer");
  else ways.push("a different link, tab, menu or category");
  if (p.canZoom && !zoomed.some((s) => s.action === "zoom"))
    ways.push("zoom on small or unclear text");
  if (did((s) => s.action === "scroll" && s.dy > 0))
    ways.push("scroll back up");
  // What lies on top comes first: nothing else works while it is there.
  if (p.cover) ways.unshift("bring window " + p.cover.mine.id + " to the front, it is covered");
  else if ((p.windows || []).length > 1) ways.push("another open window of untrustedWindows");
  ways.push("close what covers the page (its X or the key esc), or go back (the key back) and take another way");
  if (p.sent.length > 2) ways.push("the whole web by the address bar, also for how this is done");
  if (!p.sent.some((s) => s.action === "open"))
    ways.push("open another program or Settings that holds the missing fact");
  return ways;
}
// One line about what was done, from the record and not from the model.
function tally(p) {
  if (!p?.sent) return "";
  const n = (test) => p.sent.filter(test).length;
  const parts = [
    [n((s) => s.action?.includes("click")), "클릭 ", "번"],
    [n((s) => s.action === "fill"), "글자 입력 ", "번"],
    [n((s) => s.action === "ask"), "다른 AI에 묻기 ", "번"],
    [n((s) => s.action === "open"), "프로그램 열기 ", "번"],
    [n((s) => s.action === "window"), "창 바꾸기 ", "번"],
    [n((s) => s.action === "key"), "키 누르기 ", "번"],
    [n((s) => s.action === "scroll"), "화면 넘기기 ", "번"],
    [n((s) => s.action === "zoom"), "확대해서 보기 ", "번"],
    [n((s) => s.action === "wait"), "다시 보기 ", "번"],
  ].filter(([count]) => count);
  return parts.length
    ? " 지금까지 한 일: " +
        parts.map(([count, a, b]) => a + count + b).join(", ") +
        "."
    : " 화면에는 아무것도 보내지 않았습니다.";
}
module.exports = {
  lacksValue, arrived, placesLooked, enough, reads, stands, looksInto, wantsContent, deep, fromNotes, admitsMiss, mayAsk, asksPerson, canAct, tooEarly, untried, emptySearch, tally, LAST_INPUT, MOST };
