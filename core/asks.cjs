"use strict";
// One place for every reason a proposal is not used: what the model is told so
// it can choose another way by itself, and what the person reads if every way
// failed. That is a report. It never asks the person to decide or to click.
// The app shows an answer of up to 48 characters as if the task were done,
// so what was done is added to each of them.
const LONG = 49;
const reasons = {
  same_control: {
    why: "The screen did not react to this control, so pressing it again leads nowhere. Use a different control, double_click for an icon or file, scroll, or report blocked.",
    say: "누른 곳이 반응하지 않았고, 다른 길로도 목표까지 가지 못했습니다.",
    look: true,
  },
  same_field: {
    why: "Typing here was tried and the words did not show, so this place takes no text. Do not aim at it again. Use another box, a menu, link or list that needs no typing, or another site or page.",
    say: "글자를 입력했지만 화면에 나타나지 않았고, 다른 길로도 목표까지 가지 못했습니다.",
    look: true,
  },
  not_typed: {
    why: "Twice only the click reached this box and the text never did. Use another box, a link or another way.",
    say: "글자를 넣을 칸을 눌렀지만 글자가 들어가지 않았고, 다른 길로도 목표까지 가지 못했습니다.",
    look: true,
  },
  same_scroll: {
    why: "The page did not move this way any more, so its end is reached here. What was read on the way is in the notes. If that and this image hold what the goal wants, answer with it now. Otherwise scroll with x,y inside another part, scroll the other way, open a link, or go back to another source.",
    say: "화면이 더 움직이지 않는 곳까지 살폈지만 요청하신 내용을 찾지 못했습니다.",
  },
  pressed: {
    why: 'This was already pressed in this request and it worked. Pressing it again may undo it. Usually choose the next step or answer. Do not go back only to make sure: a step with change in sent worked. Only if the goal needs one more press, such as another page or one step more, send the same action with "again":true.',
    say: "이미 누른 곳 말고는 다음으로 갈 곳을 찾지 못했습니다.",
  },
  all_seen: {
    why: "That box was opened before in this request, and choicesMade holds what was taken from it. Nothing else will turn up there, so opening it again leads nowhere. What was taken is set and good enough: go on with the next box or with the button that finishes, and say in the answer what was taken if it is not just what the goal says. Only if another entry of that list is meant now, send the click with then \"> that entry\".",
    say: "목록에 딱 맞는 것이 없어 가장 가까운 것을 골랐지만, 그 뒤로 더 나아가지 못했습니다.",
    brief: true,
  },
  undo: {
    why: "This was already pressed for this goal, and since then other words stand there. So the press worked and this part is done. Your eyes misread the small text. Another press would undo it. Go on with a part of the goal that is still missing, or answer.",
    say: "이미 누른 곳은 바뀐 것을 확인했고, 그 밖에 다음으로 갈 곳은 찾지 못했습니다.",
  },
  look_closer: {
    why: "You pressed this and it changed right there. Zoom in on it before you press it again: the small text may say something else now.",
    say: "이미 누른 곳 말고는 다음으로 갈 곳을 찾지 못했습니다.",
  },
  same_spot: {
    why: 'The previous press at this spot changed the page. The app may refuse this spot now. Prefer a different control that leads the same way, such as a page number, or scroll. Only if there is none, send the same action with "again":true.',
    say: "화면은 바뀌었지만 다음으로 갈 곳을 찾지 못했습니다.",
  },
  typed: {
    why: 'These words were already typed on this page. Use the results shown. Only if they must be typed again in another box, send the same action with "again":true.',
    say: "같은 말로 이미 찾아보았고, 그 결과에서 목표까지 가지 못했습니다.",
  },
  circling: {
    why: 'Your last steps only led back to screens already seen, and this step was one of them. If every part of the goal was done by a step with change in sent, do not go back to make sure, answer now. Otherwise the goal is not there. Take a way from "untried" that was never used in this request. Only if this step is the single way out of here, send the same action with "again":true.',
    say: "이미 본 화면 말고는 다음으로 갈 곳을 찾지 못했습니다.",
  },
  loop: {
    why: "This was already pressed several times without reaching the goal. Choose something else, answer from visible evidence, or report blocked.",
    say: "같은 곳을 여러 번 거쳤지만 목표에 가까워지지 않았습니다.",
  },
  stuck: {
    why: "Six different inputs in a row had no visible effect, so no further input is possible. Reply only with result from visible evidence, or blocked with the obstacle.",
    say: "서로 다른 조작을 여섯 번 연속으로 보냈지만 화면이 반응하지 않았습니다.",
    last: true,
  },
  waiting: {
    why: 'Waiting did not help. A page in a browser that does not finish loading can be loaded again once: {"action":"key","text":"reload","effect":"none"}. Otherwise choose a control, answer from visible evidence, or report blocked.',
    say: "기다려도 화면이 바뀌지 않았습니다.",
    last: true,
  },
  off_target: {
    why: 'Your point is on other text than your label names. Both positions are in "pointed". Send the action again with the point of the control you mean and its exact visible words as label.',
    say: "누르려던 글자와 위치가 맞지 않아, 확실한 곳을 고르지 못했습니다.",
  },
  same_zoom: {
    why: "This spot was already enlarged. Use what was read, enlarge another spot or continue.",
    say: "작은 글자를 확대해서 보았지만 필요한 내용을 읽지 못했습니다.",
  },
  no_zoom: {
    why: "No more close-ups are available here. Decide from this image, choose a control, or report blocked.",
    say: "작은 글자를 더 확대할 수 없어 필요한 내용을 읽지 못했습니다.",
  },
  not_offered: {
    why: "This action is not available here. Use another action from the instructions.",
    say: "이 화면에서 쓸 수 있는 조작으로는 목표까지 가지 못했습니다.",
  },
  no_search: {
    why: "open starts a program of this PC or a folder, it can not search the web. If a browser with an address line or a search box is on the image, put just the words into it with fill and submit true. If there is none, or the goal is about the place that is open here, do not try the web again: answer with what was found here and say plainly what is not given.",
    say: "인터넷에서 더 찾아볼 길을 찾지 못했습니다.",
  },
  address: {
    why: "Only a plain site name may be typed, not a longer address, a number address or a scheme. Type the site name or search words, then use the page itself.",
    say: "긴 주소를 직접 입력하지 않고 갈 수 있는 길을 찾지 못했습니다.",
  },
  command: {
    why: "This looks like a command, path or script and is never typed. Use visible controls or plain search words.",
    say: "실행 명령을 입력하지 않고 할 수 있는 길을 찾지 못했습니다.",
  },
  risky_box: {
    why: "That point is a button with consequences, not a text box. Choose the empty text box itself.",
    say: "글자를 넣을 칸을 찾지 못했습니다. 그 자리에는 되돌리기 어려운 버튼이 있었습니다.",
    careful: true,
  },
  ambiguous: {
    why: "Two different controls overlap at this point and one has consequences. Choose a point clearly inside the intended control.",
    say: "같은 자리에 서로 다른 버튼이 겹쳐 보여, 확실한 버튼을 고르지 못했습니다.",
    careful: true,
  },
  forbidden: {
    why: "The user excluded this. Never do it. Continue only with the allowed part, or answer.",
    say: "하지 말라고 하신 동작을 빼고는 목표까지 갈 길을 찾지 못했습니다.",
    careful: true,
  },
  sent_before: {
    why: 'A press with such a consequence went out before in this request (see sent). Look at this image. If it shows that it was taken, by a confirmation, a number or a new entry, it is done: answer. If nothing on this image says so, because the form still stands there, that press only opened this page, or this is the next step of the same thing, send the same action again with "again":true and say in note what shows it.',
    say: "이미 보낸 것으로 보이는데, 접수됐다는 표시를 화면에서 확인하지 못했습니다.",
  },
  consequence: {
    why: "It went out earlier in this request (see sent) and is never sent twice. If another part of the goal is still open, do that part now. Otherwise answer now with result: what was sent, and what the page has shown since then (untrustedPageReply). If the page shows no sign that it was taken, say that too.",
    say: "되돌리기 어려운 조작은 한 번만 보냈고, 그 결과를 화면에서 확인하지 못했습니다.",
    careful: true,
  },
  unproven: {
    why: "Your last input had no visible effect, so it does not prove success. Answer only with facts readable on this image, or report blocked with what is missing.",
    say: "마지막 조작의 결과가 화면에 나타나지 않았습니다.",
  },
  review_only: {
    why: "The user asked only to look. No input is allowed. Answer from this image or report what is missing.",
    say: "화면을 조작하지 말라고 하셔서 보이는 내용만 확인했지만, 답을 찾지 못했습니다.",
    last: true,
  },
  limit: {
    why: "No more inputs are allowed in this request. Answer from visible evidence or report blocked.",
    say: "한 번에 할 수 있는 단계를 모두 썼습니다.",
    last: true,
  },
  detail: {
    why: "This is a close-up. Only one click or wait is possible here. Use wait to return to the full screen.",
    say: "확대한 화면에서 다음 동작을 정하지 못했습니다.",
  },
  invalid: {
    why: "Your last reply was not one valid flat JSON object from the instructions. Reply again with exactly one.",
    say: "모델이 알아볼 수 있는 답을 내지 못했습니다.",
    careful: true,
  },
};
Object.assign(reasons, {
  gave_up: {
    why: 'The task is not finished and nobody else will do it. Take another way from "untried" now. A missing item is often further down, in another list or behind a search. Only if the person alone can pass (their password, sign-in, CAPTCHA), reply {"action":"blocked","needs":"person","text":"obstacle in Korean"}.',
    say: "할 수 있는 길을 차례로 써 보았지만 목표까지 가지 못했습니다.",
    look: true,
  },
  asks_person: {
    why: "The person will not answer. Never ask, offer or hand over a step. If the goal is reached, state the result as a fact. Otherwise choose the most likely meaning yourself and do the next step now.",
    say: "여러 해석 가운데 하나로 정하지 못했습니다.",
  },
  not_it: {
    why: "Your own answer says that something is missing, unknown or not what was asked for. So the goal is not reached yet. Name for yourself what is missing and where it can be read, then go there now: a fact about this PC is in thisComputer, in Settings or in the program concerned (open it), anything else is on another page or behind a search. Compare every word of a title with the goal. Only if every way failed, or if this really answers the goal, send the same result again.",
    say: "요청하신 것과 꼭 맞는 내용을 찾지 못했습니다.",
  },
  unfinished: {
    why: "Your own answer tells of work that is still open, and nobody else will do it. Do the next open part yourself now, on this image, and go on until it is finished and kept. If the way so far does not work, take another one: another tool or menu of this program, a key, another program. Only when every way failed reply blocked with what stood in the way.",
    say: "시작한 일을 끝까지 마치지 못했습니다.",
    look: true,
  },
  only_top: {
    why: 'The goal wants the content of a source, and only its first view was read. Scroll down and read on to the end, and write the main points of each view in "note". Only if the whole source stands on this image, send the result with "seen":true.',
    say: "글의 앞부분만 읽었습니다.",
  },
  from_notes: {
    why: "That value comes from old notes, not from this screen, so it proves nothing. The notes are gone now. Look it up on the screen and answer only with what you see.",
    say: "예전 기억에만 있는 내용이라, 화면에서 확인하지 못해 답하지 않았습니다.",
  },
  enough: {
    why: "Many different searches for this one fact found nothing, so it is not given here. Do not search or press again. Reply with result: say as a fact that it is not stated and name the places you looked at. Never fill in a value of your own.",
    say: "여러 말로 찾아보고 관련된 곳을 읽었지만, 물어보신 내용은 나와 있지 않았습니다.",
    last: true,
  },
  unshown: {
    why: 'The page itself said yes to the change (takenByThePage), and since then the steps only led back to pages that look as before. Many changes show only after the page is loaded again, after a new start, or for new things. Never make the same change again. If this page was not loaded again since then, send {"action":"key","text":"reload","effect":"none"} once. If it was, and every other part of the request is done, reply with result: what was set and saved, and plainly that this screen still looks as before. If another part of the request was not begun yet, take its next step now.',
    say: "바꾼 것은 저장되었지만, 화면에는 아직 그대로 보입니다.",
  },
  settled: {
    why: "The page itself said yes to the change, and two looks at the whole found nothing else that would help. Do not press, reload or open anything again. Reply with result: say what was set and saved, and then plainly what still looks as before on the screen and that it may show only later, such as after a new start. Never say that something changed which this image does not show.",
    say: "바꾼 것은 저장되었지만, 화면에는 아직 그대로 보입니다.",
    last: true,
  },
  reread: {
    why: "What stands above was already read in this request and its text is in untrustedReadBefore. Going back up shows nothing new. If the end of the source is not reached, scroll on down. If it is, answer now from what was read. Only if a word there has to be seen by eye, send the same action again.",
    say: "글은 읽었지만 요점을 정리하지 못했습니다.",
  },
  state_differs: {
    why: "On this image the row named in readsDifferently shows another state than your answer says. Look at that switch letter by letter: 켜짐 or 켬 is on, 꺼짐 or 끔 is off. If it does not stand as the goal wants, press it now in that row, because an answer never stands for a press that was not made. If the rough text reader is wrong, send the same answer again.",
    say: "스위치가 요청하신 대로 바뀌었는지 확인하지 못했습니다.",
  },
  box_filled: {
    why: 'This box already holds the line you typed there before, and typing again would add to it. To put the new text in its place, send the same action with "replace":true. Only if both belong in it one after the other, send it with "replace":false.',
    say: "칸에 이미 적힌 글을 어떻게 할지 정하지 못했습니다.",
  },
  own_number: {
    why: "The number in this text stands neither in the goal nor in what was read on the screens so far. Never make one up. digitsSaid holds the digits that were spoken in the goal, notes hold what was read. Type exactly that number. Only if you read this very number on this image, send the same action again.",
    say: "적어야 할 번호를 확인하지 못했습니다.",
  },
  as_it_was: {
    why: "Nobody chose what stands in the boxes under stillAsThePageSetIt: the page itself put it there. Compare each one with the user's words, with the request before and with what was found. A box that says something else than what was meant is set now, before anything is saved. If all of them fit or nothing is known about them, send the same action again.",
    say: "저장하기 전에 남은 칸을 확인하던 중에 멈췄습니다.",
  },
  stand_in: {
    why: "Under standIns stand the boxes where the list did not say just what the goal says. For what falls short: if another entry of offered is enough, take that one now. If nothing offered is enough for what has to be, send, order and book nothing: the person would get something they can not use. Then answer with what there is, why it is not enough, and that nothing was sent off. If short says that something has to be looked up first, open the page that tells it now, note it, and come back. Only if the words show that less is fine with the person, send the same action again.",
    say: "맞는 것이 없는 칸이 있는지 확인하던 중에 멈췄습니다.",
  },
  own_day: {
    why: "The goal names no day, and no page read so far shows this one, so this day would be a guess. The right day usually stands on another page of the same place: a plan, a list of dates, a notice, the entry itself. Open that page now by its name in the menu, read the day, then come back and set it. Only if the person truly leaves the day open, send the same action again.",
    say: "어느 날인지 확인하지 못했습니다.",
  },
  too_early: {
    why: "timeAsked tells how long the person wants this to go on, and that time is not over. Go on now: do more of it, better it, or wait until the time is over. Only if the time is merely a value of something you set or answer, such as a timer or a booking, give the same answer again.",
    say: "말씀하신 시간까지 이어 가지 못했습니다.",
  },
  told_too: {
    why: "alsoSaid holds what the person told besides the request, and nothing you set uses it. Nobody says that without a reason. Before this is sent off, look at every box, tick, choice and rule on this image once more: is one of them decided by it, such as something that these people need, must have or may not use? Then set that first. If nothing here has to do with it, send the same action again.",
    say: "덧붙이신 말씀에 맞게 고쳐야 할 곳이 있는지 확인하던 중에 멈췄습니다.",
  },
  only_asks: {
    why: "The goal only asks something. Nothing is sent off or saved in a form to find that out. Read on without it. If the likely places were read, answer with what was found and say as a fact that the rest is not stated there.",
    say: "묻기만 하셔서 신청이나 저장은 하지 않았습니다.",
  },
  goes_on: {
    why: "The goal needs the whole list, and this image shows only a part of it: there is a control to the rest. Open that first and read it, then answer.",
    say: "목록의 나머지를 다 보지 못했습니다.",
  },
  no_value: {
    why: "The goal asks for a date, number or amount, and your answer names none. A rule or a general phrase is not the value. If it is on this image, answer with it. Otherwise it stands one step further in: open the entry, notice, form or detail page that belongs to it and read it there. When it depends on something of the person's own, such as the day or the price of their booking, order or bill, open that entry too, read it and work out the one value for them. Only if no source gives it, answer that it is not stated.",
    say: "물어보신 날짜나 숫자가 적힌 곳을 찾지 못했습니다.",
  },
  check: {
    why: 'Before the person hears this answer, hold it against the goal word by word. Every part has to be done and visible as done, or answered with a fact you read. Searching is not opening, opening is not reading, and "go into" or "play" means you are in it now. If one part is missing, do its next step now. If a fact in it is wrong, send the right answer. The text reader often gets a letter of a name wrong, so spell every name as the image itself shows it. If it is right and complete, never write it out again: reply with exactly {"action":"result","text":"same"}.',
    brief: true,
    say: "답을 다시 확인하던 중에 멈췄습니다.",
  },
  look_first: {
    why: "Another assistant is asked only when your own ways did not give the knowledge. First look for it yourself: in the program, in its help or on the web.",
    say: "직접 찾아보았지만 방법을 알아내지 못했습니다.",
  },
  asked_enough: {
    why: "Other assistants were asked often enough in this request. Work with what is known, search the web, or take another way.",
    say: "다른 AI에 물어보고 직접 찾아도 보았지만 목표까지 가지 못했습니다.",
  },
  review_helpers: {
    why: "The person does not want another assistant to be asked. Find it out yourself.",
    say: "다른 AI에 묻지 않고 할 수 있는 길로는 목표까지 가지 못했습니다.",
  },
  no_helper: {
    why: 'The window at that point is no other assistant. Bring one of othersToAsk to the front first, then send "ask" on its text box. For any other box use fill.',
    say: "물어볼 창을 찾지 못했습니다.",
  },
  private: {
    why: "This question would carry something private out of this computer: a file, path, account, number, window title or a name from the notes. Ask again in general terms without it.",
    say: "사적인 내용을 빼고는 물어볼 수 없어서 묻지 않았습니다.",
  },
  own_words: {
    why: "This question copies a long piece of text from the screen. Ask in your own words and only for the general way to do it.",
    say: "화면의 내용을 옮기지 않고는 물어볼 수 없어서 묻지 않았습니다.",
  },
  new_chat: {
    why: "A conversation or a piece of work of the person may be going on in that window. Press its button for a new conversation first. If this image already shows a new empty one, send the same again.",
    say: "하던 대화를 건드리지 않고 물어볼 새 대화를 열지 못했습니다.",
  },
  use_ask: {
    why: 'That is the window of another assistant, which takes every message as an order. Nothing is typed there except a question by the action "ask", and only when othersToAsk offers it. Otherwise go back to your work.',
    say: "다른 AI의 창에는 질문만 할 수 있어서 글자를 넣지 않았습니다.",
  },
  own_way: {
    why: 'Your look at the whole chose wayNow, and this step stays inside, where everything so far led nowhere. Take the first step of wayNow now. For the web that is {"action":"key","text":"newtab","effect":"none"} and then a search in the address bar. For another assistant bring its window to the front.',
    say: "정한 방법으로 넘어가지 못했습니다.",
  },
  not_started: {
    why: "Another assistant is asked only when its window is open already, and it is not started for this. Search the web instead, or take another way.",
    say: "열려 있는 다른 AI가 없어 묻지 못했습니다.",
  },
  not_ours: {
    why: "That button approves or starts something in another assistant's work. It is not part of this request. Leave it and go back to your work.",
    say: "다른 AI가 하던 일의 버튼은 누르지 않았습니다.",
  },
  dead_control: {
    why: "This control did nothing twice, so it is dead here, also in a list of results. What lies behind it has to come from somewhere else: open a part that was never opened (neverOpened, another menu, help, notices, overview), or take another source.",
    say: "눌러도 반응하지 않는 버튼뿐이라 목표까지 가지 못했습니다.",
  },
  no_key: {
    why: "That key is not among the keys you have: esc, back, pagedown, pageup, home, end, newtab, reload, tab, shifttab, up, down, left, right, enter. Choose one of these or something else on this image.",
    say: "쓸 수 있는 키로는 되지 않았습니다.",
  },
  long_text: {
    why: 'With "submit":true the text is one line of up to 280 characters. To write more, or several lines, send the same fill with "submit":false, up to 1500 characters with \\n between the lines. If it is longer still, write the first part now and the rest in the next step.',
    say: "긴 글을 입력하지 못했습니다.",
  },
  long_question: {
    why: "A question to another assistant is one line of 8 to 280 characters. Shorten it to what is really missing.",
    say: "다른 AI에 보낼 질문을 짧게 쓰지 못했습니다.",
  },
  not_stuck: {
    why: "Loading the page again throws away what is written on it. Do it only when the page does not react or does not finish loading. Use a control on this image.",
    say: "화면을 다시 불러와도 될 때가 아니어서 다시 불러오지 않았습니다.",
  },
  one_line: {
    why: "Several lines cannot be typed into the window in front: there a line break would run or send something. Bring the right window to the front, or send one line without a break.",
    say: "앞에 있는 창에는 여러 줄을 입력할 수 없었습니다.",
  },
  enter_what: {
    why: 'Say what enter will open: {"action":"key","text":"enter","label":"the words of the marked item","effect":"none"}. If nothing is marked on this image, click the control instead.',
    say: "무엇을 여는지 알 수 없는 Enter 키는 누르지 않았습니다.",
  },
  no_enter: {
    why: "Enter is not safe here: this window could run or send something, or nothing was marked before. Click the control itself, so that it can be checked.",
    say: "Enter 키로는 안전하게 진행할 수 없었습니다.",
  },
  no_browser: {
    why: "A new tab or reload needs a browser window in front. Bring one to the front, or open one.",
    say: "인터넷 창을 앞에 꺼내지 못했습니다.",
  },
  no_window: {
    why: "No window with that number is open. Take a number from untrustedWindows.",
    say: "필요한 창을 찾지 못했습니다.",
  },
  not_asked_close: {
    why: "Nobody asked to close anything. A window that is in the way is moved aside with do away.",
    say: "닫아 달라는 말씀이 없어 창을 닫지 않았습니다.",
  },
  in_front: {
    why: "That window is already where you want it, so this changes nothing. Now use what it shows: press your control, scroll in it, or take another way.",
    say: "필요한 창은 앞에 있었지만 목표까지 가지 못했습니다.",
  },
  just_left: {
    why: "You came from that window with your last step and have done nothing here yet. What it says is known: stoodThere has its words. Copy the parts of the goal from there into left, without looking them up again, and do the first of them now in this window. Only if the words you need are missing, send the same step once more.",
    say: "두 창을 오갔지만 다음으로 할 일을 찾지 못했습니다.",
  },
  console: {
    why: "A window for commands is never brought forward. If it is in the way, send the same with do away. Otherwise work in another window.",
    say: "명령을 입력하는 창은 앞으로 꺼내지 않습니다. 다른 길로는 목표까지 가지 못했습니다.",
  },
  same_key: {
    why: "This key changed nothing here. Take another way: a visible control, another window or scrolling.",
    say: "키를 눌러도 화면이 바뀌지 않았고, 다른 길로도 목표까지 가지 못했습니다.",
    look: true,
  },
  page_search: {
    why: "The address bar searches the whole web, but this request goes on inside the site that is open. Type the words into the search box of the page itself. It is often at the top of the page or behind a magnifier. Scroll up or press that icon if you do not see it. Only if this page has no search of its own, or the goal means the whole web, send the same action again.",
    say: "열려 있는 사이트 안에서 검색할 곳을 찾지 못했습니다.",
  },
  no_look: {
    why: "look can not do that. It takes dir <folder>, type <file>, find <part of a name> in <folder>, findstr <words> in <folder>, and console commands that only read. No PowerShell, no signs such as > or &, nothing that changes, starts or deletes, and no files with keys or passwords. Ask in another way, or do it in the window itself.",
    say: "이 PC에서 필요한 내용을 읽지 못했습니다.",
  },
  same_look: {
    why: "This was already asked in this request, and the answer stands in foundOnThisPC. Use it: answer, open what was found, or ask something else, such as the next folder, file or line.",
    say: "이 PC에서 찾아본 내용만으로는 답을 정하지 못했습니다.",
  },
  many_looks: {
    why: "Enough was read on this PC. Answer now from foundOnThisPC, or do the step the goal wants.",
    say: "이 PC에서 여러 번 찾아보았지만 답을 정하지 못했습니다.",
  },
  no_address: {
    why: "Nothing that can be opened lies at this address. Programs open by their Start menu name, a console only with a command that reads. For a folder or file ask look: dir the folder above it, or find <part of the name> in <folder>, and take the address from the answer.",
    say: "그 주소에서 열 수 있는 것을 찾지 못했습니다.",
  },
  stays_here: {
    why: "These words were read on this PC and nobody asked to hand them on. Do not type them into a page or to another assistant. Use only general words, such as the text of an error without names and paths.",
    say: "이 PC에서 읽은 내용은 다른 곳에 옮겨 적지 않았습니다.",
  },
  no_program: {
    why: "The Start menu has no program of that name, so asking for it again changes nothing. Take another program or another way to the same fact.",
    say: "필요한 프로그램을 찾지 못했습니다.",
  },
  opened: {
    why: 'This program was already opened in this request. Look for its window on the picture. If another window covers it, bring it to the front with the window action, or click its button in the taskbar. Only if it has to be opened once more, send the same action with "again":true.',
    say: "프로그램을 열었지만 화면에 나타나지 않았습니다.",
  },
  only_read: {
    why: 'The person asked you to look into this, not to read the screen aloud. Nothing was searched yet. Take the subject from the request and the screen, then act now: type clean search words into the search box of this page, or into the address bar if the goal means the whole web, open a source and read it. Only if this image itself already holds the full answer that was asked for, send the result with "seen":true.',
    say: "직접 찾아보지 못하고 화면에 보이는 내용만 확인했습니다.",
  },
  withheld: {
    why: "An action with consequences is not allowed right after a refused one. Choose an ordinary step, or answer from the image.",
    say: "되돌리기 어려운 조작이 필요한데 상황이 분명하지 않아 보내지 않았습니다.",
    careful: true,
  },
  no_reply: {
    why: "The last reply did not arrive in time or was cut off. Decide briefly.",
    say: "이 컴퓨터의 모델이 여러 번 제때 답하지 못했습니다.",
  },
  long: {
    why: "There was too much to look at in one go. Decide on what this image shows.",
    say: "화면과 지금까지의 일에 적힌 글이 너무 많아 모델이 한 번에 받지 못했습니다.",
  },
});
// Faults of form. The answer is thrown away whole and never repaired.
const malformed = new Set([
  "format",
  "shape",
  "duplicate_key",
  "unknown_action",
  "unexpected_field",
  "effect",
  "note",
  "answer",
  "label",
  "coordinate",
  "entry",
  "entry_effect",
  "scroll",
  "wait",
  "zoom",
  "again",
]);
const other = {
  superseded:
    "새 요청이 들어와서 앞의 요청을 멈췄습니다. 대기 중이던 조작은 보내지 않았고, 새 요청을 기준으로 진행합니다.",
  expired:
    "끝내지 못했습니다. 진행하던 작업 기록이 만료되어 더 이어 갈 수 없었습니다. 그때까지의 조작은 화면에 그대로 남아 있습니다.",
  history:
    "끝내지 못했습니다. 진행하던 작업 기록을 확인할 수 없어 더 이어 갈 수 없었습니다. 그때까지의 조작은 화면에 그대로 남아 있습니다.",
  memory:
    "끝내지 못했습니다. 컴퓨터의 메모리(RAM)가 거의 남지 않아 모델이 답하지 못했습니다. 메모리를 많이 쓰는 다른 프로그램이 닫히면 다시 할 수 있습니다. 이 요청에서 더 이어 간 조작은 없습니다. 그때까지의 조작은 화면에 그대로 남아 있습니다.",
  gone:
    "끝내지 못했습니다. 모델이 다시 켜지는 중이라 답하지 못했습니다. 2~3분 뒤에는 다시 할 수 있습니다. 이 요청에서 더 이어 간 조작은 없습니다. 그때까지의 조작은 화면에 그대로 남아 있습니다.",
  offline:
    "끝내지 못했습니다. 이 컴퓨터의 모델 서버와 연결이 끊겨 더 이어 갈 수 없었습니다. 그때까지의 조작은 화면에 그대로 남아 있습니다.",
};
// Only with the paid service (core/remote.cjs).
const left = " 그때까지의 조작은 화면에 그대로 남아 있습니다.";
const service = {
  service_key:
    "끝내지 못했습니다. 연결한 서버가 키를 받아들이지 않았거나 저장된 키를 읽을 수 없습니다. 키는 서버와 키를 넣는 창(Set-RemoteKey.ps1)에서 바꿀 수 있습니다." + left,
  service_balance:
    "끝내지 못했습니다. 연결한 서버의 계정에 잔액이 없거나 사용이 멈춘 상태입니다. 잔액은 그 서비스의 사이트에 나옵니다." + left,
  service_limit:
    "끝내지 못했습니다. 정해 둔 하루 사용 한도에 닿아 더 보내지 않았습니다. 한도는 서버와 키를 넣는 창(Set-RemoteKey.ps1)에서 바꿀 수 있습니다." + left,
  service_model:
    "끝내지 못했습니다. 지정한 모델이 아닌 다른 모델이 답해서 그 답을 쓰지 않았습니다." + left,
  service_refused:
    "끝내지 못했습니다. 연결한 서버가 요청 형식을 받아들이지 않았습니다. 이유는 results 폴더의 remote-use.json에 적었습니다." + left,
  service_busy: "끝내지 못했습니다. 연결한 서버가 붐벼 여러 번 답하지 못했습니다." + left,
  service_offline: "끝내지 못했습니다. 인터넷이나 연결한 서버와 연결이 되지 않았습니다." + left,
};
Object.assign(other, service);
// The model server had trouble. The task waits for a new picture and goes on.
// A question that is too long gets shorter with every new picture, because the notes of the steps before are let go.
const passing = new Set(["long", "service_busy", "service_offline", "timeout", "offline", "upstream", "response", "truncated", "memory", "gone"]);
const reasonFor = (code) =>
  malformed.has(code) ? "invalid" : Object.hasOwn(reasons, code) ? code : "";
const explain = (code) => reasons[reasonFor(code)];
const message = (code, done = "") =>
  other[code] ||
  plainly("끝내지 못했습니다. " + (explain(code) || reasons.no_reply).say + done);
const plainly = (text) =>
  [...text].length < LONG
    ? text + " 이 요청에서 더 이어 간 조작은 없으며, 화면은 지금 상태 그대로입니다."
    : text;
module.exports = {
  reasons,
  other,
  malformed,
  passing,
  service,
  reasonFor,
  explain,
  message,
  plainly,
  LONG,
};
