// zen-tab-tree with a folded tree: Firefox's own tab drag and drop still moves tabs (it did not move them
// when the folded tabs were hidden only with CSS). The drag uses Firefox's drag code with a DataTransfer,
// in the hover overlay. Folded tabs are hidden with hideTab and shown again on unfold.
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, g } = T;
const TT = T.MOD.replace(/zen-expand-on-hover\/$/, "zen-tab-tree/");
const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
sss.loadAndRegisterSheet(Services.io.newURI("file://" + TT + "chrome.css"), sss.USER_SHEET);
const sb = Cu.Sandbox(w, { sandboxPrototype: w, wantXrays: false });
Cu.evalInSandbox(await IOUtils.readUTF8(TT + "tab-tree.uc.js"), sb, "latest", "chrome://browser/content/tab-tree.uc.js", 1);
const sys = Services.scriptSecurityManager.getSystemPrincipal();
const open = async opener => { if (opener) g.selectedTab = opener; const t = g.addTab("about:robots", { triggeringPrincipal: sys, relatedToCurrent: !!opener }); await T.sleep(250); return t; };
// Y on top, roots R and S, then P with its child K as the last tab. P is folded.
const Y = await open(null), R = await open(null), S = await open(null), P = await open(null), K = await open(P);
Object.assign(T, { Y, R, S, P, K });
T.names = new Map([[Y, "Y"], [R, "R"], [S, "S"], [P, "P"], [K, "K"]]);
T.state = () => g.tabs.filter(t => T.names.has(t)).map(t => T.names.get(t) + (t.getAttribute("ztt-depth") || 0)).join(" ");
P.setAttribute("ztt-folded", "true");
g.selectedTab = S;
await T.sleep(400);
T.check("folded child is hidden with hideTab and marked", K.hidden && K.hasAttribute("ztt-hid") && !g.visibleTabs.includes(K), { hidden: K.hidden, hid: K.getAttribute("ztt-hid") });
return { rx: 30, ry: 400 };
//@move $
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, d, g } = T;
await T.sleep(1200);
// A drag with Firefox's drag code: dragstart on src, dragover and drop at the point (x, y) of the element there.
// dy: from the middle of the row dst (rows are 40px: +-15 is the bottom/top quarter, 0 the middle).
// The pointer also moves sideways during the drag: that must not change the result.
// target: the element that gets the events (default: the element at the point).
// wait: the time between two dragover events.
const dnd = async (src, dst, dy, target, wait = 60) => {
  const dt = new w.DataTransfer();
  const r = dst.getBoundingClientRect();
  const y = r.y + r.height / 2 + dy;
  const fire = (el, type, x, yy) => el.dispatchEvent(new w.DragEvent(type, { bubbles: true, cancelable: true, view: w, dataTransfer: dt, clientX: x, clientY: yy, screenX: x + 900, screenY: yy + 900 }));
  const sr = src.getBoundingClientRect();
  fire(src, "dragstart", sr.x + 60, sr.y + sr.height / 2);
  const x0 = r.x + 60, el = target ?? d.elementFromPoint(x0, y);
  fire(el, "dragenter", x0, y);
  for (const x of [x0 - 30, x0, x0 + 40, x0 + 10]) { fire(el, "dragover", x, y); await T.sleep(wait); }
  const line = d.getElementById("ztt-drop-line");
  T.seen = { split: !!d.querySelector("zen-split-fake-tab"), outlined: dst.hasAttribute("ztt-drop-target"), line: line && !line.hidden ? Math.round(line.getBoundingClientRect().x) : null, zen: d.getElementById("zen-drag-indicator")?.checkVisibility() ?? false };
  fire(el, "drop", x0 + 10, y);
  fire(src, "dragend", x0 + 10, y);
  await T.sleep(700);
};
const bgX = t => Math.round(t.querySelector(".tab-background").getBoundingClientRect().x);
T.check("overlay open", T.expanded());
await dnd(T.Y, T.R, 15);
T.check("bottom quarter of R: Y goes below R (line shown, Zen's line hidden)", T.state() === "R0 Y0 S0 P0 K1" && T.seen.line === bgX(T.R) && !T.seen.zen, { state: T.state(), seen: T.seen, r: bgX(T.R) });
await dnd(T.Y, T.S, 15);
T.check("bottom quarter of S: Y goes below S", T.state() === "R0 S0 Y0 P0 K1", T.state());
await dnd(T.Y, T.R, -15);
T.check("top quarter of R: Y goes above R", T.state() === "Y0 R0 S0 P0 K1", T.state());
await dnd(T.Y, T.P, 15);
T.check("bottom quarter of folded P: Y goes after P's hidden child, top-level", T.state() === "R0 S0 P0 K1 Y0" && T.K.hidden, T.state());
await dnd(T.Y, T.R, -15);
const twisty = T.P.querySelector(".ztt-twisty");
twisty.dispatchEvent(new w.MouseEvent("click", { bubbles: true, button: 0 }));
await T.sleep(400);
T.check("unfold shows the child again and removes the mark", !T.K.hidden && !T.K.hasAttribute("ztt-hid") && g.visibleTabs.includes(T.K), { hidden: T.K.hidden });
// The tree is at the bottom of the list.
await dnd(T.Y, T.K, 15);
T.check("bottom quarter of the last nested tab K: Y joins K's level (line indented one level)", T.state() === "R0 S0 P0 K1 Y1" && T.seen.line === bgX(T.R) + 16, { state: T.state(), seen: T.seen, r: bgX(T.R) });
const below = g.visibleTabs.at(-1);
await dnd(T.Y, below, 30);
T.check("below the last tab: Y goes to the end, top-level (line not indented)", T.state() === "R0 S0 P0 K1 Y0" && T.seen.line === bgX(T.R), { state: T.state(), seen: T.seen, r: bgX(T.R) });
// In a real drag, the dragged tab moves with the pointer and gets the events itself.
await dnd(T.Y, T.K, 15);
await dnd(T.Y, T.Y, 15, T.Y);
T.check("last nested tab dragged down over itself: it goes to the top level", T.state() === "R0 S0 P0 K1 Y0", { state: T.state(), seen: T.seen });
// Middle half: into the row.
await dnd(T.S, T.R, 0);
T.check("middle of R: S becomes R's child (R outlined, no line)", T.state() === "R0 S1 P0 K1 Y0" && T.seen.outlined && T.seen.line === null && !T.R.hasAttribute("ztt-drop-target"), { state: T.state(), seen: T.seen });
// Zen shows its split view preview only with the sidebar expanded by its own pref, not in the hover overlay.
const vtm = w.gZenVerticalTabsManager, own = Object.getOwnPropertyDescriptor(vtm, "_prefsSidebarExpanded");
Object.defineProperty(vtm, "_prefsSidebarExpanded", { value: true, configurable: true });
await dnd(T.Y, T.K, 0, undefined, 200);
if (own) { Object.defineProperty(vtm, "_prefsSidebarExpanded", own); } else { delete vtm._prefsSidebarExpanded; }
T.check("held on the middle of a row: no split view preview, no split view", !T.seen.split && !T.Y.splitView && !T.K.splitView, { seen: T.seen });
T.check("middle of K (a child): Y becomes K's child", T.state() === "R0 S1 P0 K1 Y2", T.state());
await dnd(T.Y, T.R, -15);
T.check("top quarter of R: Y goes above R, top-level", T.state() === "Y0 R0 S1 P0 K1", T.state());
await dnd(T.Y, T.S, -15);
T.check("top quarter of R's first child S: Y becomes R's child before S", T.state() === "R0 Y1 S1 P0 K1", T.state());
// Zen's drop animation slides tabs to Zen's own drop place. After a planned drop, it must not run.
// (Headless Zen skips the animation itself, so count the calls.)
const proto = Object.getPrototypeOf(g.tabContainer.tabDragAndDrop), transition = proto.handle_drop_transition;
let transitions = 0;
proto.handle_drop_transition = function (...a) { transitions++; return transition.apply(this, a); };
await dnd(T.Y, T.R, 0);
await dnd(T.Y, T.K, 15);
proto.handle_drop_transition = transition;
T.check("Zen's drop animation does not run after a planned drop", T.state() === "R0 S1 P0 K1 Y1" && transitions === 0, { state: T.state(), transitions });
await dnd(T.Y, T.S, -15);
await dnd(T.Y, T.P, 15);
T.check("bottom quarter of unfolded P: Y becomes P's first child", T.state() === "R0 S1 P0 Y1 K1", T.state());
await dnd(T.P, T.R, -15);
T.check("P dragged above R takes its children along", T.state() === "P0 Y1 K1 R0 S1", T.state());
