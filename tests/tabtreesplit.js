// zen-tab-tree with Zen split views: a split view is one row of the tree. It keeps the place and the
// level of its first tab, it can have children, it moves with a drag, and its first tab keeps the
// children when the split view ends.
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, g } = T;
const TT = T.MOD.replace(/zen-expand-on-hover\/$/, "zen-tab-tree/");
const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
sss.loadAndRegisterSheet(Services.io.newURI("file://" + TT + "chrome.css"), sss.USER_SHEET);
const sb = Cu.Sandbox(w, { sandboxPrototype: w, wantXrays: false });
Cu.evalInSandbox(await IOUtils.readUTF8(TT + "tab-tree.uc.js"), sb, "latest", "chrome://browser/content/tab-tree.uc.js", 1);
const sys = Services.scriptSecurityManager.getSystemPrincipal();
const open = async opener => { if (opener) g.selectedTab = opener; const t = g.addTab("about:robots", { triggeringPrincipal: sys, relatedToCurrent: !!opener }); await T.sleep(250); return t; };
// P has the children A and K. B and Q are top-level.
const P = await open(null), A = await open(P), K = await open(P), B = await open(null), Q = await open(null);
T.names = new Map([[P, "P"], [A, "A"], [K, "K"], [B, "B"], [Q, "Q"]]);
// Each tab: its name, the depth of its row, and "s" for a split view tab.
T.state = () => g.tabs.filter(t => T.names.has(t)).map(t => {
  const row = t.group?.hasAttribute("split-view-group") ? t.group : t;
  return T.names.get(t) + (row.getAttribute("ztt-depth") || 0) + (t.splitView ? "s" : "");
}).join(" ");
T.check("start", T.state() === "P0 A1 K1 B0 Q0", T.state());
w.gZenViewSplitter.splitTabs([A, B], "vsep", 1);
await T.sleep(800);
T.check("child A split with B: the split view row has the place and the level of A, K stays P's child", T.state() === "P0 A1s B1s K1 Q0", T.state());
P.querySelector(".ztt-twisty").dispatchEvent(new w.MouseEvent("click", { bubbles: true, button: 0 }));
await T.sleep(400);
T.check("P folded: the split view row is hidden", !A.group.checkVisibility() && A.hidden && B.hidden, { a: A.hidden, b: B.hidden });
P.querySelector(".ztt-twisty").dispatchEvent(new w.MouseEvent("click", { bubbles: true, button: 0 }));
await T.sleep(400);
const C = await open(B);
T.names.set(C, "C");
T.check("a tab opened from B (the second tab of the split view) is a child of the split view row", T.state() === "P0 A1s B1s C2 K1 Q0", T.state());
Object.assign(T, { P, A, K, B, Q, C });
return { rx: 30, ry: 400 };
//@move $
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, d, g } = T;
await T.sleep(1200);
const x = el => Math.round(el.getBoundingClientRect().x);
T.check("expanded: the split view is indented one level", x(T.A.group.querySelector(".tab-group-container")) === x(T.K.querySelector(".tab-background")), { split: x(T.A.group.querySelector(".tab-group-container")), k: x(T.K.querySelector(".tab-background")) });
const icon = t => x(t.querySelector(".tab-icon-image") || t.querySelector(".tab-icon-stack"));
T.check("expanded: the icons of the nested split view are at the level of K's icon", icon(T.A) === icon(T.K) && icon(T.B) === icon(T.K), { a: icon(T.A), b: icon(T.B), k: icon(T.K) });
//@shot nested
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, d, g } = T;
// A drag with Firefox's drag code (as in tabtreedrag.js). dy: from the middle of the row of dst.
const dnd = async (src, dst, dy) => {
  const dt = new w.DataTransfer();
  const row = dst.group?.hasAttribute("split-view-group") ? dst.group : dst;
  const r = row.getBoundingClientRect(), y = r.y + r.height / 2 + dy, x0 = r.x + 60;
  const fire = (el, type, xx, yy) => el.dispatchEvent(new w.DragEvent(type, { bubbles: true, cancelable: true, view: w, dataTransfer: dt, clientX: xx, clientY: yy, screenX: xx + 900, screenY: yy + 900 }));
  const sr = src.getBoundingClientRect();
  fire(src, "dragstart", sr.x + 60, sr.y + sr.height / 2);
  const el = d.elementFromPoint(x0, y);
  fire(el, "dragenter", x0, y);
  for (const xx of [x0, x0 + 10]) { fire(el, "dragover", xx, y); await T.sleep(60); }
  fire(el, "drop", x0, y);
  fire(src, "dragend", x0, y);
  await T.sleep(700);
};
await dnd(T.B, T.Q, 18);
T.check("split view dragged below Q: it goes there top-level, with its child", T.state() === "P0 K1 Q0 A0s B0s C1" && T.A.group === T.B.group, T.state());
await dnd(T.Q, T.A, 0);
T.check("Q dropped on the middle of the split view row: Q is the first child of the row", T.state() === "P0 K1 A0s B0s Q1 C1", T.state());
g.selectedTab = T.A;
await T.sleep(300);
w.gZenViewSplitter.unsplitCurrentView();
await T.sleep(800);
T.check("split view ends: A keeps the children, B goes after them at A's level", T.state() === "P0 K1 A0 Q1 C1 B0", T.state());
