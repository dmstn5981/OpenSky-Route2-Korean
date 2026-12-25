// Changed here: which windows are open, the front one first, and what a hand does with
// a window as a whole: bring it forward, lay it out over the screen or a half of
// it, move it out of the way, or close it the way its own button does, so that a
// program can still ask about unsaved work. Titles go only to a model on this computer.
const { setTimeout: wait } = require("node:timers/promises");

const MOST = 10;
const TITLE = 90;
// Typed words would be commands there, so these never get the keyboard from us.
const consoles =
  /^(?:windowsterminal|openconsole|conhost|powershell|powershell_ise|pwsh|cmd|wsl|bash|mintty|regedit|mmc)$/i;
const shell =
  /^(?:Progman|WorkerW|Shell_(?:Secondary)?TrayWnd|NotifyIconOverflowWindow|TopLevelWindowForOverflowXamlIsland|Windows\.UI\.Core\.CoreWindow)$/;
// The step travels as an "open" step, which the app already checks and waits for.
function parse(text) {
  if (String(text) === "window all away") return { id: 0, to: "away" };
  const m = /^window ([1-9]\d{0,3}) (front|away|full|left|right|top|bottom|close)$/.exec(String(text));
  return m && { id: +m[1], to: m[2] };
}
// `api` is the small part of Windows that is needed, so tests can use their own.
function openWindows(api, self = process.pid) {
  // A number stays with its window as long as the program runs.
  const numbers = new Map();
  let next = 1;
  function number(window) {
    const key = api.key(window);
    if (!numbers.has(key)) {
      if (numbers.size > 400) numbers.clear();
      numbers.set(key, { id: next++, window });
    }
    return numbers.get(key).id;
  }
  const find = (id) => {
    const hit = [...numbers.values()].find((n) => n.id === id);
    return hit && api.exists(hit.window) ? hit.window : null;
  };
  function list(area) {
    const out = [];
    let window = api.top();
    for (let i = 0; window && i < 1000 && out.length < MOST; i++, window = api.below(window)) {
      if (!api.visible(window) || api.cloaked(window) || shell.test(api.kind(window))) continue;
      const style = api.style(window);
      // Tool windows and those that never take the keyboard.
      if (style & (0x80 | 0x08000000)) continue;
      const title = api.title(window).replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").trim();
      const pid = api.owner(window);
      if (!title || pid === self) continue;
      const app = api.program(pid);
      const row = { id: number(window), app, title: title.slice(0, TITLE) };
      if (consoles.test(app)) row.console = true;
      if (style & 8) row.onTop = true;
      if (api.minimized(window)) row.min = true;
      else {
        const f = api.frame(window);
        if (!f) continue;
        const part = (v, from, size) => Math.max(0, Math.min(1000, Math.round(((v - from) * 1000) / size)));
        const box = [
          part(f.x, area.x, area.width),
          part(f.y, area.y, area.height),
          part(f.x + f.width, area.x, area.width),
          part(f.y + f.height, area.y, area.height),
        ];
        if (box[2] - box[0] < 8 || box[3] - box[1] < 8) row.other = true;
        else row.box = box;
      }
      out.push(row);
    }
    return out;
  }
  const same = (a, b) => !!a && !!b && api.key(a) === api.key(b);
  async function front(window, laid = false) {
    if (!laid && api.minimized(window)) api.show(window, 9);
    api.focus(window);
    for (let i = 0; i < 8; i++) {
      if (same(api.active(), window)) return;
      await wait(40);
    }
    // Windows may refuse the keyboard to a program in the background. The window
    // can still be laid on top, and the next click in it brings the keyboard.
    const always = api.style(window) & 8;
    if (always) return api.raise(window, 0);
    api.raise(window, -1);
    api.raise(window, -2);
  }
  // The part of the screen's free area that a window is laid over.
  const part = (a, to) => ({
    x: to === "right" ? a.x + Math.floor(a.width / 2) : a.x,
    y: to === "bottom" ? a.y + Math.floor(a.height / 2) : a.y,
    width: ["left", "right"].includes(to) ? (to === "left" ? Math.floor(a.width / 2) : Math.ceil(a.width / 2)) : a.width,
    height: ["top", "bottom"].includes(to) ? (to === "top" ? Math.floor(a.height / 2) : Math.ceil(a.height / 2)) : a.height,
  });
  async function lay(window, to) {
    if (to === "full") {
      // A window that can't be made bigger stays as it is and only comes forward.
      if (api.buttons(window) & 0x10000) api.show(window, 3);
      return front(window, true);
    }
    if (api.minimized(window) || api.maximized(window)) {
      api.show(window, 9);
      for (let i = 0; i < 20 && (api.minimized(window) || api.maximized(window)); i++) await wait(20);
    }
    const free = api.free(window);
    if (free) {
      const want = part(free, to), outer = api.outer(window), seen = api.frame(window);
      // Windows draws the edge of most windows a few pixels inside of what it counts as the window.
      const e = outer && seen ? { x: seen.x - outer.x, y: seen.y - outer.y, w: outer.width - seen.width, h: outer.height - seen.height } : { x: 0, y: 0, w: 0, h: 0 };
      api.place(window, { x: want.x - e.x, y: want.y - e.y, width: want.width + e.w, height: want.height + e.h });
    }
    await front(window, true);
  }
  function away(window) {
    // A window without that button, such as a question, goes behind the others.
    if (api.buttons(window) & 0x20000) api.show(window, 6);
    else api.raise(window, 1);
  }
  return {
    list,
    parse,
    part,
    has: (id) => !!find(id),
    title: (id) => {
      const window = find(id);
      return window ? api.title(window).trim().slice(0, TITLE) : "";
    },
    allowed(step) {
      if (step?.id === 0) return step.to === "away";
      const window = step && find(step.id);
      return (
        !!window &&
        (step.to === "away" || !consoles.test(api.program(api.owner(window))))
      );
    },
    async run(step) {
      // The desk itself: every window steps aside, the lowest one first.
      if (step.id === 0) {
        const rows = list({ x: 0, y: 0, width: 1000, height: 1000 });
        for (const row of rows.toReversed()) if (!row.min && !row.onTop) away(find(row.id));
        return;
      }
      const window = find(step.id);
      if (!window) throw Error("That window is gone.");
      if (step.to === "away") away(window);
      else if (step.to === "close") api.shut(window);
      else if (step.to === "front") await front(window);
      else await lay(window, step.to);
    },
  };
}
function native() {
  const ffi = require("koffi");
  const user = ffi.load("user32.dll"),
    kernel = ffi.load("kernel32.dll");
  const f = {
    top: user.func("void *GetTopWindow(void *)"),
    below: user.func("void *GetWindow(void *, uint32_t)"),
    exists: user.func("int IsWindow(void *)"),
    visible: user.func("int IsWindowVisible(void *)"),
    minimized: user.func("int IsIconic(void *)"),
    maximized: user.func("int IsZoomed(void *)"),
    monitor: user.func("void *MonitorFromWindow(void *, uint32_t)"),
    screen: user.func("int GetMonitorInfoW(void *, _Inout_ uint8_t *)"),
    post: user.func("int PostMessageW(void *, uint32_t, uintptr_t, intptr_t)"),
    long: user.func("int32_t GetWindowLongW(void *, int)"),
    kind: user.func("int GetClassNameW(void *, void *, int)"),
    // For a window of another program this reads what Windows itself keeps. It
    // sends no message, so a program that hangs can't hold it up.
    title: user.func("int GetWindowTextW(void *, void *, int)"),
    owner: user.func("uint32_t GetWindowThreadProcessId(void *, void *)"),
    outer: user.func("int GetWindowRect(void *, void *)"),
    active: user.func("void *GetForegroundWindow()"),
    focus: user.func("int SetForegroundWindow(void *)"),
    show: user.func("int ShowWindowAsync(void *, int)"),
    raise: user.func("int SetWindowPos(void *, intptr_t, int, int, int, int, uint32_t)"),
    attribute: ffi.load("dwmapi.dll").func("int DwmGetWindowAttribute(void *, uint32_t, void *, uint32_t)"),
    open: kernel.func("void *OpenProcess(uint32_t, int, uint32_t)"),
    close: kernel.func("int CloseHandle(void *)"),
    image: kernel.func("int QueryFullProcessImageNameW(void *, uint32_t, void *, _Inout_ uint32_t *)"),
  };
  const text = (read, window, size) => {
    const buffer = Buffer.alloc(size * 2);
    return buffer.toString("utf16le", 0, read(window, buffer, size) * 2);
  };
  const names = new Map();
  return {
    key: (window) => String(ffi.address(window)),
    top: () => f.top(null),
    below: (window) => f.below(window, 2),
    exists: (window) => !!f.exists(window),
    visible: (window) => !!f.visible(window),
    minimized: (window) => !!f.minimized(window),
    maximized: (window) => !!f.maximized(window),
    style: (window) => f.long(window, -20),
    buttons: (window) => f.long(window, -16),
    kind: (window) => text(f.kind, window, 128),
    title: (window) => text(f.title, window, 256),
    cloaked(window) {
      const value = Buffer.alloc(4);
      return !f.attribute(window, 14, value, 4) && value.readUInt32LE() > 0;
    },
    owner(window) {
      const pid = Buffer.alloc(4);
      f.owner(window, pid);
      return pid.readUInt32LE();
    },
    program(pid) {
      if (names.has(pid)) return names.get(pid);
      let name = "";
      const process = f.open(0x1000, 0, pid);
      if (process)
        try {
          const path = Buffer.alloc(2048),
            size = [1024];
          if (f.image(process, 0, path, size))
            name = path.toString("utf16le", 0, size[0] * 2).split("\\").at(-1).replace(/\.exe$/i, "").slice(0, 40);
        } finally {
          f.close(process);
        }
      // Windows gives the number of a program that ended to a new one.
      if (names.size > 60) names.clear();
      if (name) names.set(pid, name);
      return name;
    },
    frame(window) {
      for (const read of [
        (b) => !f.attribute(window, 9, b, 16),
        (b) => !!f.outer(window, b),
      ]) {
        const b = Buffer.alloc(16);
        if (!read(b)) continue;
        const [x, y, right, bottom] = [0, 4, 8, 12].map((n) => b.readInt32LE(n));
        if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
      }
      return null;
    },
    outer(window) {
      const b = Buffer.alloc(16);
      if (!f.outer(window, b)) return null;
      const [x, y, right, bottom] = [0, 4, 8, 12].map((n) => b.readInt32LE(n));
      return { x, y, width: right - x, height: bottom - y };
    },
    // What the task bar leaves free on the screen this window stands on.
    free(window) {
      const b = Buffer.alloc(40);
      b.writeUInt32LE(40);
      if (!f.screen(f.monitor(window, 2), b)) return null;
      const [x, y, right, bottom] = [20, 24, 28, 32].map((n) => b.readInt32LE(n));
      return { x, y, width: right - x, height: bottom - y };
    },
    // The same as its own button at the top right. The program may still ask something.
    shut: (window) => !!f.post(window, 0x10, 0, 0),
    place: (window, r) => !!f.raise(window, 0, r.x, r.y, r.width, r.height, 0x4010),
    active: () => f.active(),
    focus: (window) => !!f.focus(window),
    show: (window, how) => !!f.show(window, how),
    // No size, no move, no keyboard, and never waiting for a program that hangs.
    raise: (window, after) => !!f.raise(window, after, 0, 0, 0, 0, 0x4013),
  };
}
let mine;
const here = () => {
  if (mine === undefined)
    try {
      mine = process.platform === "win32" ? openWindows(native()) : null;
    } catch {
      mine = null;
    }
  return mine;
};
module.exports = {
  openWindows,
  native,
  parse,
  // Only a connection on this very computer may hear what is open.
  local(address) {
    try {
      return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(address).hostname);
    } catch {
      return false;
    }
  },
  // `typing`: the keyboard stands in a text box of the window in front, and what that box is called if it has a name.
  report(area, typing = false) {
    try {
      const rows = here()?.list(area);
      const top = typing && rows?.find((r) => !r.min && !r.onTop);
      if (top) top.typing = typing;
      return rows?.length ? "OPENSKY_WINDOWS " + JSON.stringify(rows) : "";
    } catch {
      return "";
    }
  },
  // A window of this program itself, given by its handle: under all others.
  lowest(handle) {
    try {
      native().raise(require("koffi").decode(handle, "void *"), 1);
    } catch {}
  },
  title: (step) => here()?.title(step.id) || "",
  allowed: (step) => !!here()?.allowed(step),
  run: (step) => here().run(step),
  use: (other) => (mine = other),
};
