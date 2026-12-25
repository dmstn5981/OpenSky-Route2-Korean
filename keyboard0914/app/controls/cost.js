// Decides whether a mistake would cost something. Local facts come first: the
// control's own name, the app in front and the key. A model can say that a step
// pays, sends or deletes, and that only ever adds a question. It can't remove one.
const declared = ["pay", "delete", "run", "send", "move", "agree"];
// The first match wins, so the most expensive reading is the one we ask about.
const order = ["pay", "delete", "run", "send", "record", "move", "agree"];
const effects = ["none", ...declared];

// Words on buttons. Latin words need a boundary, so “Bookmarks” isn’t “Book”.
// Scripts without spaces match anywhere in the name. Korean has its own rule.
const latin = {
  pay: [
    "pay(?:ment)?",
    "buy",
    "purchase",
    "check ?out",
    "subscribe",
    "donate",
    "transfer",
    "withdraw",
    "bid",
    "book(?: (?:now|it|this|room|flight|ticket|table).*)?",
    "reserve",
    "order(?: now)?$",
    "(?:place|complete|submit|confirm) (?:your |my |the )?(?:order|booking|payment|purchase)",
    "pagar",
    "comprar",
    "payer",
    "acheter",
    "commander",
    "bezahlen",
    "kaufen",
    "kostenpflichtig",
    "paga",
    "acquista",
    "betalen",
    "kopen",
    "оплатить",
    "купить",
    "zapłać",
    "kup",
  ],
  delete: [
    "delete",
    "remove",
    "erase",
    "trash",
    "discard",
    "uninstall",
    "wipe",
    "destroy",
    "don[’']?t save",
    "clear (?:all|history|data)",
    "empty (?:trash|bin|recycle bin)",
    "(?:close|deactivate) account",
    "reset (?:all|everything|settings|device|this pc)",
    "format (?:disk|drive|card)",
    "eliminar",
    "borrar",
    "supprimer",
    "effacer",
    "löschen",
    "entfernen",
    "excluir",
    "apagar",
    "elimina",
    "verwijderen",
    "удалить",
    "usuń",
  ],
  send: [
    "send",
    "post",
    "publish",
    "share",
    "submit",
    "tweet",
    "invite",
    "enviar",
    "publicar",
    "compartir",
    "compartilhar",
    "envoyer",
    "publier",
    "partager",
    "senden",
    "veröffentlichen",
    "teilen",
    "invia",
    "pubblica",
    "condividi",
    "verzenden",
    "delen",
    "отправить",
    "опубликовать",
    "wyślij",
  ],
  // Changed here: moving and renaming can be undone. Replacing a file can not.
  move: ["replace"],
  agree: [
    "allow",
    "authori[sz]e",
    "approve",
    "grant",
    "install",
    "sign(?: (?:now|here|document))?$",
    "deploy",
    "merge",
    "i agree",
  ],
};
const unspaced = {
  pay: /支付|付款|购买|購買|下单|下單|订购|訂購|結帳|结账|結賬|購入|注文|支払|予約する|ادفع|شراء|دفع|भुगतान|खरीद/u,
  delete:
    /删除|刪除|移除|清空|卸载|解除安裝|削除|消去|ゴミ箱|حذف|हटाएं|मिटाएं/u,
  send: /发送|發送|傳送|发布|發佈|發布|分享|提交|送信|投稿|共有|公開|إرسال|نشر|مشاركة|भेजें|साझा/u,
  move: /移动|移動|重命名|重新命名|名前を変更/u,
  agree:
    /授权|授權|允许|允許|批准|安装|安裝|許可|承認|インストール/u,
};
const patterns = Object.entries(latin).map(([kind, words]) => [
  kind,
  RegExp(
    "(?<![\\p{L}\\p{N}])(?:" + words.join("|") + ")(?![\\p{L}\\p{N}])",
    "iu",
  ),
]);
// These look expensive but only open a page or sort a list.
const harmless =
  /^(?:orders|order (?:by|history)|posts$|bookings$|payments?$|shared|move (?:up|down))/i;
// Changed here: a name that starts by looking, or ends as a page about it. "View
// and delete" still does something.
const looks =
  /^(?:view|see|show|open|browse|search|about|how to)\b(?!.*(?:\b(?:and|then)\b|&))/i;
const about =
  /^(?:(?:my|your|all|recent) )?(?:payment|purchase|order|booking|transfer|subscription|donation|install(?:ation)?)s? (?:history|details?|status|settings|options|methods?|guide|info(?:rmation)?|instructions|summary|policy|list|number|terms)$/i;

// this version: Korean puts the deed last. "5,000원 결제하기" does it, while in
// "주문 내역" or "게시판" the same word only describes a page. So the word has to
// be followed by nothing but verb endings. Endings are a closed set, page
// names are not. Where a mistake costs money or files, a short name with an
// unknown rest is still asked about.
const korean = [
  // kind, words, words that need an ending because alone they name a menu
  ["pay", "결제|구매|주문|지불|송금|이체", "예약|예매|구독|충전|후원|기부|결재"],
  [
    "delete",
    "삭제|제거|비우기|지우기|초기화(?!면)|포맷|탈퇴|폐기|덮어쓰기|계정\\s?해지|휴지통(?:으로|에)\\s?(?:이동|보내기|버리기)",
    "",
  ],
  [
    "run",
    "관리자(?:\\s?권한)?(?:으?로)\\s?(?:실행|열기)|다운로드\\s?후\\s?실행|(?:코드|명령|스크립트|매크로)\\s?실행",
    "",
  ],
  [
    "send",
    "전송|(?<!내)보내기|게시|공유|제출|발송|(?:글|사진|영상|파일|게시물)\\s?올리기|글\\s?등록",
    "업로드",
  ],
  ["agree", "허용|승인|동의|설치|권한\\s?부여", "신청|가입|접수"],
];
const doing =
  "하기|하러\\s?가기|하세요|하십시오|합니다|할게요|할래요|할까요|해\\s?주세요|해요|하겠습니다|시키기";
const steps = "확정|완료|진행|신청|요청|시작";
const undoing = "취소|해지|해제";
const ending = "(?:" + doing + "|" + steps + "|확인|계속|승인|동의|처리|실행)";
const rules = korean.map(([kind, words, weak]) => {
  const undo = kind === "pay" ? "|" + undoing : "";
  const all = weak ? words + "|" + weak : words;
  return {
    kind,
    all,
    any: RegExp(words, "u"),
    weak: weak && RegExp("^(?:" + weak + ")$", "u"),
    price: weak && RegExp("(?:" + weak + ")$", "u"),
    deed: RegExp(
      "(?:(?:" +
        words +
        ")(?:\\s?(?:" +
        ending +
        undo +
        "))*" +
        (weak
          ? "|(?:" +
            weak +
            ")(?:\\s?(?:" +
            doing +
            "|" +
            steps +
            undo +
            "))+"
          : "") +
        ")$",
      "u",
    ),
    // "결제하고 이용하기" does both.
    chain: RegExp(
      "(?:" + all + ")(?:하고|한\\s?(?:뒤|다음|후)|\\s?후|\\s?및)\\s.*기$",
      "u",
    ),
  };
});
const every = rules.map((r) => r.all).join("|");
// "삭제된 항목", "구매자", "결제 없이", "허용 안 함": the deed isn't done here.
const described = RegExp(
  "(?:" +
    every +
    ")(?:(?:된|되는|될|됨|했던|하는|하신|하실|한|할)(?=$|\\s+(?!(?:뒤|다음|후)(?:\\s|$))[가-힣])" +
    "|(?:자|서|처|창|판|함|물|글|일|액|률|번호|형)(?![가-힣])" +
    "|(?:하지)?\\s?(?:없이|않기|않음|안\\s?함))",
  "gu",
);
const pages =
  /(?:내역|이력|기록|목록|리스트|현황|상태|통계|결과|방법|안내|가이드|도움말|정보|상세|설명|안내문|순|정책|약관|규정|공지|후기|리뷰|평점|문의|관리|설정|수단|방식|옵션|페이지|화면|폴더|보관함|문서함|배송|영수증|금액|가격|조건|기간|일정|시간|순위|가능|불가|예정|대기|중|전|탭|조회|검색|찾기|센터|질문|서비스|혜택|이벤트|소식|자료|서류)$/u;
const opening =
  /\s?(?:(?:으?로)\s?(?:이동|가기)(?:하기)?|보러\s?가기|보기|열기|펼치기|접기|닫기)$/u;
// Emptying a box or a filter loses nothing.
const clears =
  /^(?:검색어|입력(?:\s?내용)?|필터|(?:검색|선택)\s?조건)\s?(?:전체\s?)?(?:지우기|삭제|초기화|비우기|제거)$/u;
const money = /\d\s?(?:원|달러|유로|엔)(?![가-힣])|[₩$€£¥]\s?\d/u;
const now = /(?:^|\s)(?:지금|바로|즉시|유료|정기|최종)\s/u;
// Shortcuts, counts, prices and the words "button" or "icon" after the name.
const extra =
  /(?:[\s\p{P}\p{S}]+|\([^()]*\)|(?:^|\s)[\d,.]+\s?(?:[kmg]b|개|건|명|회|원|만|천)?|[\s+](?:ctrl|alt|shift|enter|delete|del|esc|f\d{1,2}|[a-z])|\s?(?:버튼|아이콘|링크|메뉴|항목))$/iu;
function trimmed(name) {
  for (let s = name, next; ; s = next) {
    next = s.replace(extra, "");
    if (next === s || !next) return s;
  }
}
function koreanDeed(name) {
  if (!/[가-힣]/u.test(name)) return undefined;
  const whole = trimmed(name.normalize("NFC").trim());
  if (clears.test(whole)) return null;
  // "신청" alone is the button of a form. "수강 신청" is a menu.
  for (const { kind, weak } of rules)
    if (kind === "agree" && weak.test(whole)) return kind;
  const s = trimmed(whole.replace(described, " ").trim());
  const found = rules.find((r) => r.deed.test(s) || r.chain.test(s));
  if (found) return found.kind;
  if (rules[0].price.test(s) && (money.test(name) || now.test(name)))
    return "pay";
  const rest = s.replace(opening, "");
  // Opening an installer runs it.
  if (/설치/u.test(rest) && /열기$/u.test(s) && !pages.test(rest))
    return "agree";
  if (rest !== s || pages.test(s)) return null;
  if (/(?:취소|중지|중단|해제|복구|복원|되돌리기)$/u.test(s)) return undefined;
  if (s.length > 20 || s.split(/\s+/u).length > 3) return undefined;
  for (const { kind, any } of rules)
    if (["pay", "delete", "run"].includes(kind) && any.test(s)) return kind;
  return /설치/u.test(s) ? "agree" : undefined;
}
// Choosing a tab or an option never carries anything out by itself.
const choices = new Set(["tab", "radio"]);
function named(name, role) {
  if (!name || choices.has(role) || harmless.test(name)) return null;
  const deed = koreanDeed(name);
  if (deed !== undefined) return deed;
  if (looks.test(name) || about.test(name)) return null;
  for (const [kind, pattern] of patterns)
    if (pattern.test(name) || unspaced[kind]?.test(name)) return kind;
  return null;
}

// Matched against a Mac bundle ID or a Windows program name.
const terminals =
  /terminal|iterm|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby|rio\b|^(?:cmd|powershell|pwsh|conhost|wsl|bash|putty|mintty|openconsole)(?:\.exe)?$|vscode|^code(?: - insiders)?(?:\.exe)?$|cursor|todesktop|windsurf|vscodium|zed|jetbrains|idea64|pycharm|webstorm/i;
const messengers =
  /mobilesms|whatsapp|telegram|signal|slack|discord|teams|messenger|wechat|xinwechat|line\b|kakao|viber|skype|zoom|lark|feishu|dingtalk/i;
const mail = /apple\.mail|outlook|thunderbird|spark|airmail|olk(?:\.exe)?$/i;
const files = /apple\.finder|^explorer(?:\.exe)?$/i;

const editing =
  /^(?:shift\+)?(?:tab|escape|left|right|up|down|home|end|pageup|pagedown|backspace|[a-z0-9,./=[\]-])$/i;
const commands =
  /^(?:primary|ctrl|alt|shift)(?:\+(?:primary|ctrl|alt|shift))?\+(?:tab|left|right|up|down|home|end|pageup|pagedown|[a-z0-9,./=[\]-])$/i;

// Return and Space press whatever is focused, so they need to know where.
function submits(step, app) {
  if (!app) return "unknown";
  if (terminals.test(app.id)) return "run";
  if (messengers.test(app.id)) return "send";
  return step.effect === "none" ? null : "unknown";
}
function key(step, app, platform) {
  const chord = step.text.toLowerCase();
  if (chord === "enter" || chord === "space") return submits(step, app);
  if (chord === "shift+enter") return null;
  if (/\+enter$/.test(chord)) return "send";
  if (/(?:^|\+)(?:delete|backspace)$/.test(chord)) {
    if (chord === "backspace") return null;
    if (
      chord === "delete" &&
      (platform === "darwin" || (app && !files.test(app.id)))
    )
      return null;
    return "delete";
  }
  if (!commands.test(chord)) return editing.test(chord) ? null : "unknown";
  // Match the held keys, without changing the chord shown or sent. Keep
  // unfamiliar combinations above on the stricter "unknown" review path.
  const modifiers = chord.split("+");
  const key = modifiers.pop();
  const ctrl = modifiers.includes("ctrl");
  const primary =
    modifiers.includes("primary") || (platform !== "darwin" && ctrl);
  if (
    key === "d" &&
    primary &&
    modifiers.includes("shift") &&
    mail.test(app?.id)
  )
    return "send";
  if (key === "v" && primary && modifiers.includes("alt")) return "move";
  // A pasted line break runs the command in front of it.
  if (
    key === "v" &&
    (primary || ctrl) &&
    !modifiers.includes("alt") &&
    (!app || terminals.test(app.id))
  )
    return app ? "run" : "unknown";
  return null;
}

// Returns why this step could cost something, or null if it couldn't.
function cost(step, { item, app, platform = process.platform } = {}) {
  const found = [];
  const { action } = step;
  if (action === "record") found.push("record");
  if (declared.includes(step.effect)) found.push(step.effect);
  if (action === "click" || action === "double_click") {
    const kind = named(item?.name, item?.role);
    if (kind) found.push(kind);
    // Nothing on this computer or in the request says what this click does.
    else if (!item && step.effect !== "none") found.push("unknown");
  }
  // Something taken along in a folder or on the desktop ends up elsewhere.
  if (action === "click_drag" && (!app || files.test(app.id))) found.push("move");
  if (action === "press") found.push(key(step, app, platform));
  if (action === "type" && /[\r\n]/.test(step.text))
    found.push(submits(step, app));
  return (
    order.find((kind) => found.includes(kind)) ||
    (found.includes("unknown") ? "unknown" : null)
  );
}

// A video playing on this computer could say “Allow”. Money, deletion and
// terminal commands need a hand, and so does a click nobody can name.
function needsHand(step, kind, item) {
  return (
    ["pay", "delete", "run", "unknown"].includes(kind) ||
    (step.action.includes("click") && !item)
  );
}
module.exports = { cost, effects, named, needsHand };
