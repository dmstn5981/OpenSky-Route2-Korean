// Changed here: the sheet that drawings lie on. A clear window of its own that takes no clicks and no keys. On the desktop it lies
// under every window, over the screen it lies on top. It stays until it is wiped.
const strokes = require("./strokes");
const STAYS = 15000;
function canvas({ make, bounds, low, high, stays = STAYS }) {
  let win = null, on = "", ready = null, fade = null;
  const names = [];
  function open(where) {
    if (!win || win.isDestroyed()) {
      win = make();
      ready = new Promise((resolve) => win.webContents.once("did-finish-load", resolve));
      on = "";
    }
    if (on !== where) {
      on = where;
      win.setBounds(bounds());
      win.setAlwaysOnTop(where === "screen", "screen-saver");
      win.showInactive();
      (where === "screen" ? high : low)?.(win);
    }
    return ready;
  }
  function wipe() {
    clearTimeout(fade);
    if (win && !win.isDestroyed()) {
      win.webContents.send("clear");
      win.hide();
    }
    on = "";
    names.length = 0;
  }
  return {
    is: strokes.is,
    parse: strokes.parse,
    async run(text) {
      const d = strokes.parse(text);
      if (!d) throw Error("Unsupported drawing");
      if (d.clear) {
        wipe();
        return;
      }
      clearTimeout(fade);
      await open(d.on);
      win.webContents.send("mark", d);
      // Arrows and circles go by themselves. Drawings stay until they are wiped.
      if (strokes.points(d)) (fade = setTimeout(wipe, stays)).unref?.();
      names.push(...d.parts.filter((p) => p.kind === "text").map((p) => p.words));
    },
    // What lies there now, for the list that goes with each picture.
    now: () => (on ? { on, words: names.slice(-6) } : null),
    close: () => clearTimeout(fade) || (win && !win.isDestroyed() && win.destroy()),
  };
}
module.exports = { canvas };
