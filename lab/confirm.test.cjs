"use strict";
// Which buttons make the app of this route ask first. No window or input.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { cost, named, needsHand } = require("../keyboard0914/app/controls/cost");
const { Guard } = require("../keyboard0914/app/controls/guard");
const { escalate } = require("../core/observations.cjs");
const step = { action: "click", x: 1, y: 1, effect: "none" };
const real = {
  pay: ["결제하기", "12,000원 결제하기", "결제하기 12,000원", "카드로 결제", "지금 구매", "주문 확정", "주문 취소", "결제하고 이용하기", "동의하고 결제하기", "송금하기", "예약하기", "월 9,900원 구독", "Buy now", "Place your order"],
  delete: ["삭제", "삭제(D)", "영구 삭제", "결제 내역 삭제", "삭제된 항목 비우기", "휴지통으로 이동", "앱 제거", "계정 탈퇴", "전체 초기화", "대상 폴더의 파일 덮어쓰기(R)", "Delete history", "View and delete"],
  send: ["보내기", "보내기 Ctrl+Enter", "댓글 게시", "서류 제출", "링크 공유하기", "댓글 등록", "Send", "Submit"],
  agree: ["설치", "지금 설치", "설치 파일 열기", "x64 설치 파일 86 MB", "설치 후 다시 시작하기", "항상 허용", "모두 동의합니다", "신청하기", "Install", "Allow"],
};
const pages = ["게시판", "자유 게시판", "게시물 열기", "공유 폴더", "이동통신", "다음 페이지로 이동", "이름 변경", "주문 내역 3건", "주문/배송 조회", "결제 수단 관리", "구매 후기 1,234", "제출 현황", "승인 대기", "허용 안 함", "설치 방법", "설치된 앱", "삭제된 항목", "구독", "예약 확인", "수강 신청", "내보내기", "검색어 지우기", "초기화면", "아이폰 17 구매 전 꼭 보세요", "View order", "Open post", "Payment methods"];
test("a button that pays, deletes, sends or installs is always asked about", () => {
  for (const [kind, names] of Object.entries(real))
    for (const name of names) {
      assert.equal(cost(step, { item: { name, role: "button" } }), kind, name);
      assert.notEqual(escalate(name, "none"), "none", name);
    }
});
test("a name that only opens something is not", () => {
  for (const name of pages) {
    assert.equal(cost(step, { item: { name, role: "link" } }), null, name);
    assert.equal(escalate(name, "none"), "none", name);
  }
});
test("money and deletion still need a hand, and a stated effect is never dropped", () => {
  const item = { name: "게시판", role: "link" };
  for (const kind of ["pay", "delete", "run"]) assert(needsHand(step, kind, item));
  for (const effect of ["pay", "delete", "run", "send", "move", "agree"])
    assert.equal(cost({ ...step, effect }, { item }), effect);
  assert.equal(cost({ ...step, effect: undefined }, {}), "unknown");
});
test("choosing a tab or an option carries nothing out, the same name on a button does", () => {
  assert.equal(named("결제", "tab"), null);
  assert.equal(named("카드 결제", "radio"), null);
  assert.equal(named("결제", "button"), "pay");
  assert.equal(named("알림 허용", "switch"), "agree");
});
test("a word split by local reading is still recognised", () => {
  assert.equal(escalate("결 제 하 기", "none"), "pay");
  assert.equal(escalate("영구 삭 제", "none"), "delete");
});
test("the app asks through the same rule", () => {
  const guard = new Guard({ access: { close() {} }, bounds: () => null, patchMatches: () => false, reviewMode: () => "matters" });
  const asks = (name) => {
    const item = { name, role: "button" };
    return guard.asks(step, item, cost(step, { item }));
  };
  assert.equal(asks("결제하기"), true);
  assert.equal(asks("게시판"), false);
  guard.reset();
});
