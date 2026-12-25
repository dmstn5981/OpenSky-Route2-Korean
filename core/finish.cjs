"use strict";
// Whether a task may end here. The person gave one spoken request and is not
// there to decide the next click, so a question or an early "cannot" goes back
// to the model with the kinds of ways it has not tried yet. One mechanism for
// every site and program: it looks at what was done, never at what is asked.
const { history, hanging, landed, needsList, needsAll, onward, took, sinceYes, HUNG } = require("./progress.cjs");
const { misstated } = require("./panel.cjs");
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
// A value that is to become more or less by an amount. The amount counts from
// the value that stood there at first, and only once.
const relative = (goal) =>
  /(?:늦춰|늦추|앞당|당겨|당기|미뤄|미루|올려|올리|내려(?!\s*받)|내리|줄여|줄이|늘려|늘리|낮춰|낮추|높여|높이|키워|키우)/u.test(goal) &&
  /(?:\d|(?:^|\s)(?:한|두|세|네|다섯|여섯|열|반|몇|하루|이틀|사흘)(?:\s|\S)|조금|좀\s|더\s|만큼|씩|배로|단계|칸)/u.test(goal);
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
      JSON.stringify(p.looks || []),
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
  /\d|(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열|한|두|세|네|스무|스물|서른|마흔|쉰|백|천|만)\s*(?:개|명|번|층|시|분|장|권|대|살|가지|곳|마리|원|달|주|잔|병|켤레|송이)|절반|반(?:만|값|액|씩)|전액|매일|날마다|무료|공짜|없습니다|오늘|내일|모레|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|free|none)\b/iu;
// "That depends on the day" gives the rule and leaves the sum to the person.
const DEPENDS = /에\s*따라[^.]{0,40}(?:다릅|다르|다른|달라|차이)|경우에\s*따라/u;
const lacksValue = (goal, text) => VALUE.test(goal) && (!COUNTED.test(text) || DEPENDS.test(text));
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
    // "Give it water" and "if you tell them early, all is paid back" are facts of
    // a source. Only an offer to go on after a word of the person is a question.
    /(?:(?<![을를]\s*)(?:주세요|주십시오)|주시기 바랍니다|주시면\s[^.]*(?:겠습니다|겠어요|게요|(?:계속|진행|이어)[^.]*수\s*있습니다)|부탁드립니다|바랍니다)[.\s]*$/u.test(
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
// "Explain what a virtual environment is" is known without looking. Words that point at a page, or at what changes from day to day, are not.
const fromHead = (goal) =>
  !looksInto(goal) &&
  !readsScreen(goal) &&
  !/(?:^|\s)(?:이|그|저|여기|지금|현재|열린|열려)(?:\s|$|서|거|것|에)|화면|페이지|사이트|홈페이지|기사|(?:^|\s)글(?:\s|$|[을를이의도])|본문|메일|탭|영상|댓글|후기|인터넷|웹에서|최신|최근|오늘|요즘|뉴스|가격|시세|날씨|환율|일정/u.test(goal);
const canAct = (p) =>
  !p.readOnly &&
  p.sent.length < LAST_INPUT &&
  hanging(history(p)).filter((x) => x.index >= (p.plan?.at || 0)).length < HUNG;

// "It is not A but B" or "could not be confirmed" as a final answer says itself
// that the goal was not reached. The search goes on. Said again, it is believed.
const admitsMiss = (text) =>
  /찾지\s*못|찾을\s*수\s*없|확인하지\s*못|확인할\s*수\s*없|확인되지\s*않|보이지\s*않|(?:알|판단할|확정할|단정할|답할|확답할|파악할|비교할|정할|계산할|산정할|말할|알려\s*드릴|제시할)\s*수\s*(?:는|가)?\s*없|알\s*길이\s*없|알려지지\s*않|불분명|[가-힣](?:이|가)\s*아니라\s/u.test(
    text.replace(/["“'‘「『][^"”'’」』]*["”'’」』]/gu, ""),
  );
// Files, programs and shortcuts of this PC were asked for directly, and the PC answered. What its lists do not show is not there.
const HERE = /파일|폴더|바로\s*가기|바탕\s*화면|프로그램|앱|프로세스|드라이브|설치|버전|[A-Za-z]:[\\/]|\.(?:lnk|exe|txt|png|jpg|pdf)\b/iu;
const askedHere = (p, text) =>
  !!p.looks?.some((l) => !/^(?:look can not do that|This (?:file|folder) holds secrets)/u.test(l.found)) && HERE.test((p.context?.goal || "") + " " + text);
// "It is in progress", "the rest has to be saved": the words of a report about work that is not done. Told as a fact about
// the page ("the shop has to confirm it") it is none, so only what the assistant itself or the person would have to do counts.
const OPEN_END =
  /(?:작업|단계|편집|수정|삭제|변경|저장|설정)[^.]{0,24}(?:진행\s*중|마무리(?:가|를|는)?\s*(?:되지|하지)\s*(?:않|못)|(?:끝나|완료되|완료하|마치|끝내)지\s*(?:않|못))|(?:아직|미처)\s[^.]{0,30}(?:않|못)[^.]{0,8}(?:습니다|어요)|(?:저장|삭제|입력|선택|적용|변경|수정|클릭|실행|추가|복사|이동|설치|바꾸|바꿔|지우|지워|눌러|누르|열어|옮겨|고쳐|잘라|덮어?)(?:해야|하셔야|셔야|야|하시면|하면|시면|면)\s*(?:합니다|해요|됩니다|돼요|되며|하며|하고)/u;
const unfinished = (p, text) =>
  !onlyAsks(p.context?.goal || "") && !mayAsk(p.context?.goal || "") && OPEN_END.test(String(text).replace(/["“'‘「『][^"”'’」』]*["”'’」』]/gu, ""));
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
// The last thing said is to open or show something, and nothing is to be done before or after it.
const onlyOpens = (goal) => {
  const said = String(goal || "").normalize("NFC").split(/[.!?\n]+/u).map((s) => s.trim()).filter(Boolean).at(-1) || "";
  return /(?:띄워|띄우|열어|켜|들어가|꺼내)\s*(?:줘요?|주세요|주라|줄래요?|봐|놔|놓아)?$/u.test(said) && !/(?<!에)서\s|[가-힣]고\s|[으하되나오이가]면\s|다음에/u.test(said);
};
function arrived(p) {
  if (p.readOnly || p.detail || !p.context?.goal) return false;
  // The address the goal wanted opened stands in front now.
  const last = p.sent.at(-1);
  if (last?.action === "open" && !last.asked && (opensOnly(p.context.goal) || onlyOpens(p.context.goal)) && !pointsBack(p) && require("./windows.cjs").shows(p, last.text)) return true;
  if (!landed(p)) return false;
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
const inVain = (p) => new Set(p.sent.filter((s, i) => s.action === "fill" && (p.sent[i + 1] ? p.sent[i + 1].emptied : p.context.nothingFound)).map((s) => s.text)).size;
// Two searches for a fact came back empty and several pages later it still
// didn't turn up. Then it is asked whether it is given here at all, before the
// last menu was opened. The model decides, and may well go on.
const FEW = 5;
const nowhere = (p, from = 0) =>
  !p.readOnly && !p.detail && ASKS.test(p.context.goal) && !wantsContent(p.context.goal) && inVain(p) >= 2 && p.sent.slice(from).filter((s) => !s.asked && !["wait", "zoom"].includes(s.action)).length >= FEW;
const enough = (p) =>
  !p.readOnly &&
  !p.detail &&
  ASKS.test(p.context.goal) &&
  !wantsContent(p.context.goal) &&
  ((p.sent.length >= DOZEN && inVain(p) >= EMPTIES) ||
    // Sooner when the model itself learned nothing new between two looks at the
    // whole, and the search of the place knew nothing of it either.
    (!!p.plan?.nothingNew && !p.plan.answer && onlyAsks(p.context.goal) && inVain(p) >= 1));
// The page said yes to the change, and two looks at the whole thought the same
// about it: nothing more can be done here. Then the person is told what was set
// and what still looks as before, instead of walking on until the time is up.
const told = (p) => !!p.unshown || !!p.sent?.some((x) => x.unshown);
const settled = (p) =>
  !p.readOnly &&
  !p.detail &&
  ((!!p.plan?.nothingNew && !p.plan.answer && took(p).length > 0) ||
    // It was said already, and five steps after the yes nothing new came up.
    (p.sent.some((x) => x.unshown) && sinceYes(p) >= 5));
// Every "do this for me" in the request is one of finding out and telling.
const FAVOUR = /([가-힣]+)\s*(?:줘|주세요|주라|줄래|놔|둬|달라|주십시오)(?![가-힣])/gu,
  TELLING = /(?:알려|말해|봐|찾아|읽어|보여|확인해|설명해|정리해|비교해|계산해|요약해|검색해|조사해|가르쳐|대답해|답해|골라)$/u;
const DOING = /(?:신청|예약|주문|등록|접수|취소|변경|저장|구매|구입|결제|제출|입력|설정|전송|발송|삭제|추가|선택|실행)\s*(?:을|를)?\s*(?:해|하고|하게|하면|한\s*다음|한\s*뒤|할래|부탁)|(?:적어|담아|넣어|써|바꿔|바꾸고|옮겨|지워|보내|켜|꺼|맡겨|빌려|잡아|눌러|골라서|만들어)\s*(?:줘|주|놔|놓|둬|두|고|$)|(?:줄이|늘리|바꾸|옮기|고치|넣|빼|지우|담|켜|끄|적|채우|보내)고(?![가-힣])|\b(?:book|order|buy|send|save|submit|apply|register|change|delete|write)\b/iu;
const onlyAsks = (goal) => ASKS.test(goal) && !DOING.test(goal) && [...String(goal).matchAll(FAVOUR)].every((m) => TELLING.test(m[1]));
// What the person said about the matter besides the request: "the children are
// eight and ten". A name or a number for a box is a part of the request itself.
const FACT = /(?:야|에요|예요|입니다|거든요?|있어요?|없어요?|[았었였겠]어요?|아파요?|못\s*(?:먹|타|가|걸|봐|해)[어아]?요?|알레르기|is|are|have)$/iu,
  ENTRY = /이름|성함|번호|전화|연락처|주소|메일|아이디|날짜|시간은|아니라|아니야|급한/u;
function toldToo(p) {
  const done = (p.sent || []).map((s) => `${s.label || ""} ${s.text || ""} ${s.row || ""}`).join(" ");
  return (
    String(p.context?.goal || "")
      .split(/[.!?\n]+/u)
      .map((x) => x.trim())
      .find((x) => {
        const words = x.match(/[가-힣]{2,}|[a-z]{3,}|\d+/giu) || [];
        return words.length >= 2 && FACT.test(x) && !ENTRY.test(x) && !words.some((w) => done.includes(/\d/u.test(w) ? w : w.slice(0, 2)));
      }) || ""
  );
}
// A memo or a message is written, not searched for.
const written = (s) => s.action === "fill" && (s.text.length > 80 || s.text.includes("\n"));
// The last steps noted something that no earlier note and not the goal holds.
// That a page has nothing is no gain.
const NOTHING = /없|않|못\s?찾|미확인|안\s?나와|자리\s?표시|not (?:found|given|stated)|nothing/iu;
function gaining(p, acts, last = 3) {
  const notes = (list) => list.map((s) => s.note || "").filter((n) => n && !NOTHING.test(n)),
    old = notes(acts.slice(0, -last)).join(" ") + " " + p.context.goal;
  return notes(acts.slice(-last)).some((n) => (n.match(/[가-힣]{2,}|[a-z]{3,}|\d[\d,.:]*/giu) || []).filter((w) => !old.includes(w)).length >= 3);
}
// One plain fact was asked for, and the search of the place itself knew nothing of it. Of 17 recorded questions that
// found it all the same, all but one had it within five steps and the last after seven. 1: one more way. 2: answer.
function searchOver(p, acts = history(p)) {
  const goal = p.context.goal;
  if (p.readOnly || p.detail || !onlyAsks(goal) || CHOICE.test(goal) || needsAll(p) || wantsContent(goal)) return 0;
  const first = p.sent.findIndex((s, i) => s.action === "fill" && (p.sent[i + 1] ? p.sent[i + 1].emptied : p.context.nothingFound));
  if (first < 0) return 0;
  const since = acts.filter((x) => x.index > first).length;
  return !gaining(p, acts) && ((acts.length >= 8 && since >= 5) || (acts.length >= 9 && since >= 2)) ? 2 : acts.length >= 6 && since >= 2 ? 1 : 0;
}
function placesLooked(p) {
  if (p.readOnly || p.detail || !ASKS.test(p.context.goal)) return "";
  const acts = history(p),
    over = searchOver(p, acts),
    // Where the search of the place itself knew nothing of it, one step sooner.
    most = MANY - (inVain(p) >= 1 && onlyAsks(p.context.goal) ? 1 : 0);
  if (acts.length < most && !over && !enough(p)) return "";
  const names = [
    ...new Set(acts.filter((s) => s.outcome !== "none" && !written(s)).map((s) => (s.action === "fill" ? "search: " + s.text : s.action.includes("click") ? s.label : "")).filter(Boolean)),
  ].slice(-12);
  if (enough(p))
    return {
      places: names,
      now: "Enough: many different searches found nothing and the likely pages were read. Do not search or press again. Answer now in result: first every part of the goal that was found, then as a fact that the rest is not stated there, and name the places you looked at. Never fill in a value of your own.",
    };
  // "One more way" is said once and not at every step anew.
  if (over === 2 || (acts.length >= most + 3 && !gaining(p, acts)))
    return {
      places: names,
      now: "One more way was taken since this was first said, and nothing new came of it. Answer now in result: first every part of the goal that was found, then as a fact that the rest is not stated there, and name where you looked. Never fill in a value of your own.",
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
// People say brake, and the page says stopping gear. Told on every page that was
// opened for a question, because words alone can't tell when it is so.
const anotherName = (p) =>
  !p.readOnly && p.sent?.length > 0 && ASKS.test(p.context?.goal || "") && !p.context.nothingFound
    ? "A page often calls a thing by another word than the person does: a plain, native, foreign or technical one, or by what it is for. If the word of the goal does not stand here, read every name on this image by its meaning. One that means the same is the thing asked for, and what stands beside it is the answer. Only if none does, zoom, search or go elsewhere."
    : "";
// "Down to one" and "down by one" differ in Korean by a single syllable, and it
// is easily read over. The words themselves are named back with their meaning.
const UNIT = "(?:개|병|봉지|봉|장|권|명|분|잔|판|그루|송이|켤레|대|칸|줄|단계|시간|초|배|마리|상자|통|팩|캔|벌|쪽|점|도|퍼센트|프로|%|원)",
  HOWMANY = `(?:\\d[\\d,.]*\\s*${UNIT}?|(?<![가-힣])(?:하나|둘|셋|넷)|(?<![가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*${UNIT})`,
  VERB = "(?:줄[이여였일]|늘[리려렸릴]|맞[추춰췄]|바[꾸꿔꿨]|낮[추춰췄]|높[이여였]|올[리려렸]|내[리려렸]|만들|[하해])",
  TO = new RegExp(`${HOWMANY}\\s*(?:으로|로)(?:만)?\\s*${VERB}`, "u"),
  BY = new RegExp(`${HOWMANY}\\s*(?:만큼\\s*)?(?:더|덜)\\s|${HOWMANY}(?:만큼|을|를|만)?\\s*(?:줄[이여]|늘[리려]|빼)`, "u");
const amount = (goal) => {
  const to = goal.match(TO)?.[0],
    by = !to && goal.match(BY)?.[0]?.trim();
  return to
    ? `"${to}" names the final amount: afterwards it stands at exactly that, whatever it is now. Press as often as that takes.`
    : by
      ? `"${by}" names the difference: that much more or less than it is now, and not the final amount.`
      : "";
};
// Several places are held against each other, and only the notes stay of a page
// that was left. Without its names and values the model has to go back there.
const jot = (p) =>
  !p.readOnly && !p.detail && p.sent.length > 0 && CHOICE.test(p.context.goal)
    ? "The goal chooses among several or adds them up, and this page is out of sight after the next step. Write in note now what this image gives for that: from a list the names of all candidates in it, so that you know later when none is left, and each name with its value where a value is shown. Where you go next is no note. Once every candidate in the notes has its value, look for no more of them: finish what the goal wants with the right one."
    : "";
const digitsOf = (s) => String(s).normalize("NFKC").match(/\d+(?:[.,:]\d+)*/gu) || [];
// Every kind of value that was asked for has to be in the answer.
const KINDS = [
  [/언제|며\s*칠|몇\s*(?:월|일)|날짜/u, /\d\s*(?:월|일)|요일|오늘|내일|모레|매일|매주|날마다|(?<!\d)\d{1,2}[./]\d{1,2}(?!\d)|\d\s*시|\d:\d\d/u],
  [/몇\s*시(?!간)/u, /시(?!간)|\d:\d\d|정오|자정/u],
  [/얼마(?!\s*(?:전|나))|요금|비용|가격|(?:^|\s)값|수강료|회비/u, /\d\s*(?:천|만|백)?\s*원|무료|공짜|절반|전액|₩/u],
  [/몇\s*층/u, /층/u],
  [/몇\s*(?:명|분이|사람)/u, /명|사람|분/u],
  [/어디/u, /에서|에\s|층|호|실|관|[가-힣]{2,}/u],
];
const answersAll = (goal, text) => KINDS.every(([asks, has]) => !asks.test(goal) || has.test(text));
// Read on this picture, or on a page that was opened in this same request.
function plainFact(p, d) {
  const { goal } = p.context;
  const found = digitsOf(d.text);
  if (!found.length || !VALUE.test(goal) || CHOICE.test(goal) || deep(goal) || pointsBack(p) || p.plan) return false;
  const read = digitsOf([p.context.untrustedOCR, ...(p.items || []).map((o) => o.v), ...p.sent.flatMap((s) => [s.whole || s.words, s.note])].join(" "));
  return found.every((n) => read.includes(n)) && !lacksValue(goal, d.text) && answersAll(goal, d.text);
}
// The answer was held against the goal already, then one more look was taken,
// and it stayed the same. Asking a second time never changed anything.
const saysSo = (t) => (String(t).match(/켜|켰|꺼|껐|끄|끕|없|않|못|안\s/gu) || []).join();
const sameAnswer = (a, b) =>
  !!a && !!b && digitsOf(a).sort().join() === digitsOf(b).sort().join() && saysSo(a) === saysSo(b) && require("./panel.cjs").like(a, b) >= 0.8;
// A row whose state is told otherwise than it is read there. After a close look
// at that spot the picture decides and not the text reader.
function differs(p, text) {
  const odd = !p.readOnly && misstated(p, text);
  return odd && !p.sent.some((s) => s.action === "zoom" && s.box && Math.abs(s.box.x + s.box.w / 2 - odd.x) <= s.box.w / 2 && Math.abs(s.box.y + s.box.h / 2 - odd.y) <= s.box.h / 2) ? odd : null;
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
  // The page took the change and only does not show it: that may be said as it is.
  const shown = !told(p) || !took(p).length;
  if (d.a === "result" && shown && (p.pushes || 0) < 2 && admitsMiss(d.text) && !p.context.alreadyLooked && !askedHere(p, d.text))
    return "not_it";
  if (d.a === "result" && shown && unfinished(p, d.text)) return "unfinished";
  if (asksPerson(d.text)) return "asks_person";
  if (
    d.a === "result" &&
    !d.seen &&
    (p.pushes || 0) < 2 &&
    looksInto(p.context.goal) &&
    !p.looks?.length &&
    didNothing(p)
  )
    return "only_read";
  if (
    d.a === "result" &&
    !d.seen &&
    !(p.pushes || 0) &&
    wantsContent(p.context.goal) &&
    // Read on this PC itself, or known by heart: there is no page to go through.
    !p.looks?.length &&
    !(didNothing(p) && fromHead(p.context.goal)) &&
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
  // The sum, the best or the number of a list, told from a part of it, while the
  // control to the rest stands on this very image. Only for a question: after
  // something was sent off or changed, the way on has nothing to do with it.
  if (
    d.a === "result" &&
    ASKS.test(p.context.goal) &&
    needsList(p) &&
    !p.sent.some((s) => (s.action === "fill" && !s.submit) || (s.effect && s.effect !== "none")) &&
    onward(p)
  )
    return "goes_on";
  // "It is on" while the picture says off in that row. Asked once.
  if (d.a === "result" && !p.asked?.some((a) => a.code === "state_differs") && differs(p, d.text)?.readThere) return "state_differs";
  // Every answer is held against the request once before the person hears it.
  // It costs one short reply at the very end and never the same twice.
  if (
    d.a === "result" &&
    shown &&
    !p.checked &&
    !sameAnswer(p.held, d.text) &&
    // The look at the whole just thought the request over on this very image.
    !(p.plan?.answer && p.plan.answer === d.text) &&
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
        .filter((s) => s.action === "fill" && s.text && !written(s))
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
  if (!EMPTY.test(text)) return "";
  // A place of its own for such a thing, seen in the menu, is surer than more
  // words. A second search in vain in a row says that searching is not the way.
  const before = p.sent.slice(0, -1).findLast((s) => !s.asked && s.action !== "wait"),
    twice = before?.action === "fill" && !!p.sent.at(-1).emptied;
  return twice
    ? "Two searches in a row found nothing here. Do not search here again now. Open the menu, tab or category of this image whose name comes closest to the thing that is wanted, also one that names only its kind."
    : "This search found nothing. Do not go back. If the name of a menu, tab or category on this image fits the kind of thing that is wanted, open that one now. Only if none does: in the same box, " +
        otherWords(searched(p)) +
        ".";
}
// The neighbours of a menu entry or tab that was opened before: words in one row
// or one column with it that this request never pressed. A model that is held back
// from one page of a menu mostly walks between the two pages it knows.
function unopened(p, s) {
  if (!s?.action?.includes("click") || !Number.isFinite(s.x) || p.detail) return [];
  const flat = (v) => String(v || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, ""),
    done = new Set(history(p).filter((x) => x.action?.includes("click")).map((x) => flat(x.label))),
    own = (p.items || []).find((o) => flat(o.v) === flat(s.label) && Math.abs(o.x - s.x) <= o.w / 2 + 12 && Math.abs(o.y - s.y) <= 14);
  if (!own) return [];
  const like = (o) => o !== own && Math.abs(o.h - own.h) <= Math.max(3, own.h * 0.4) && flat(o.v).length >= 2 && o.v.length <= 16 && !/^[\d\s,.:%원$₩-]+$/u.test(o.v),
    row = p.items.filter((o) => like(o) && Math.abs(o.y - own.y) <= 5),
    column = p.items.filter((o) => like(o) && Math.abs(o.x - o.w / 2 - (own.x - own.w / 2)) <= 5 && Math.abs(o.y - own.y) <= 260);
  return [...new Set((row.length >= 2 ? row : column.length >= 2 ? column : []).map((o) => o.v.trim()))].filter((v) => !done.has(flat(v)) && flat(v) !== flat(s.label) && !/검색|search/iu.test(v)).slice(0, 8);
}
// Kinds of ways that were not used since the page last changed as a whole.
function untried(p, tried) {
  const acts = history(p);
  let from = acts.length;
  while (from > 0 && acts[from - 1].size !== "page") from--;
  const here = acts.slice(from);
  const did = (test) => here.some(test);
  const zoomed = p.sent.slice(here[0]?.index ?? p.sent.length);
  const ways = [],
    others = unopened(p, tried);
  if (others.length) ways.push("one next to it that was never opened: " + others.map((v) => `"${v}"`).join(", "));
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
  settled, unopened, anotherName, amount, nowhere, jot, differs, lacksValue, arrived, onlyOpens, placesLooked, searchOver, enough, onlyAsks, toldToo, reads, stands, looksInto, wantsContent, deep, relative, fromNotes, admitsMiss, unfinished, askedHere, mayAsk, asksPerson, canAct, tooEarly, untried, emptySearch, tally, LAST_INPUT, MOST };
