// The zen-tab-tree mod (next to this mod) together with expand-on-hover: link tabs nest under their
// opener, the expanded sidebar indents them, the fold toggle hides them, a close moves the children up,
// a move out of the subtree makes a tab top-level, and SessionStore keeps the parent.
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, d, g } = T;
const TT = T.MOD.replace(/zen-expand-on-hover\/$/, "zen-tab-tree/");
const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
sss.loadAndRegisterSheet(Services.io.newURI("file://" + TT + "chrome.css"), sss.USER_SHEET);
const sb = Cu.Sandbox(w, { sandboxPrototype: w, wantXrays: false });
Cu.evalInSandbox(await IOUtils.readUTF8(TT + "tab-tree.uc.js"), sb, "latest", "chrome://browser/content/tab-tree.uc.js", 1);
T.check("tab tree loaded", !!w.__zenTabTree);
const sys = Services.scriptSecurityManager.getSystemPrincipal();
// Open a tab from opener as a link does.
const open = async opener => { g.selectedTab = opener; const t = g.addTab("about:robots", { triggeringPrincipal: sys, relatedToCurrent: true }); await T.sleep(300); return t; };
const A = g.addTab("about:robots", { triggeringPrincipal: sys });
await T.sleep(300);
const B = await open(A), C = await open(B), D = await open(A);
await T.sleep(300);
Object.assign(T, { A, B, C, D });
T.info = () => [T.A, T.B, T.C, T.D].map(t => t.isConnected ? `${g.tabs.indexOf(t)}:${t.getAttribute("ztt-depth") || 0}${t.hasAttribute("ztt-hidden") ? "h" : ""}` : "x");
T.check("order A B C D, depths 0 1 2 1", g.tabs.indexOf(B) === g.tabs.indexOf(A) + 1 && g.tabs.indexOf(C) === g.tabs.indexOf(B) + 1 && g.tabs.indexOf(D) === g.tabs.indexOf(C) + 1
  && ["", "1", "2", "1"].every((v, i) => ([A, B, C, D][i].getAttribute("ztt-depth") || "") === v), T.info());
T.check("SessionStore keeps the parent", SessionStore.getCustomTabValue(C, "ztt-parent") === B.getAttribute("ztt-id"));
const x = t => Math.round(t.querySelector(".tab-icon-stack").getBoundingClientRect().x);
T.check("collapsed sidebar: icons in one column", x(A) === x(C), [x(A), x(B), x(C)]);
Services.prefs.setBoolPref("zen.view.sidebar-expanded", true);
await T.sleep(1200);
T.check("expanded sidebar: children indented 16px per level", x(B) - x(A) === 16 && x(C) - x(A) === 32 && x(D) === x(B), [x(A), x(B), x(C), x(D)]);
T.attrs = t => [...t.attributes].filter(a => a.name.startsWith("ztt-") && !["ztt-id", "ztt-parent"].includes(a.name)).map(a => a.name.slice(4)).sort().join(" ");
// A's line (level 1) runs from B to D with gaps at B (start) and D (end). B's line (level 2) is only beside C.
T.check("counts and line ends", A.getAttribute("ztt-count") === "3" && B.getAttribute("ztt-count") === "1"
  && T.attrs(B) === "count depth t1" && T.attrs(C) === "b2 depth t2" && T.attrs(D) === "b1 depth",
  [A, B, C, D].map(T.attrs));
// A row's lines are before its highlight. Returns [line x, highlight start] for a row.
T.line = t => [t.getBoundingClientRect().x + parseFloat(w.getComputedStyle(t, "::before").left), t.querySelector(".tab-background").getBoundingClientRect().x];
T.check("lines are before the row highlights", [B, C, D].every(t => T.line(t)[0] < T.line(t)[1] - 1)
  && T.line(C)[0] + 16 < T.line(C)[1] - 1, [B, C, D].map(T.line));
// A level's line is in the middle of the space that its indent makes: 8px after the parent's highlight start.
T.mid = (child, parent) => Math.abs(T.line(child)[0] + 0.5 - (T.rect(parent.querySelector(".tab-background")).x + 8)) <= 0.5;
T.check("A's line is in the middle of the indent", T.mid(B, A), { line: T.line(B), parentRow: T.rect(A.querySelector(".tab-background")).x });
g.selectedTab = C;
await T.sleep(300);
// At rest the toggle is at the end of the row: no empty space for the hidden close button.
T.rest = T.rect(A.querySelector(".ztt-twisty"));
T.check("A shows the fold toggle at the end of the row", T.rest.w > 0 && T.rect(A.querySelector(".tab-content")).r - T.rest.r < 16, { twisty: T.rest, content: T.rect(A.querySelector(".tab-content")) });
return { rx: Math.round(T.rect(A).x + 60), ry: Math.round(T.rect(A).cy) };
//@move $
const T = Services.wm.getMostRecentWindow("navigator:browser").T;
await T.sleep(400);
// On hover the close button shows at the end, and the toggle moves before it.
const r = T.rect(T.A.querySelector(".ztt-twisty")), c = T.rect(T.A.querySelector(".tab-close-button"));
T.check("on hover the toggle is before the close button", c.w > 0 && r.r <= c.x + 1 && c.r >= T.rest.r - 2, { twisty: r, close: c, rest: T.rest });
return { rx: Math.round(r.cx), ry: Math.round(r.cy) };
//@down $
//@up
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, d, g } = T;
await T.sleep(500);
T.check("fold hides the subtree and selects A", T.A.hasAttribute("ztt-folded") && [T.B, T.C, T.D].every(t => t.hasAttribute("ztt-hidden") && !t.checkVisibility()) && g.selectedTab === T.A, T.info());
g.selectedTab = T.C;
await T.sleep(400);
T.check("selecting a hidden tab unfolds its parents", !T.A.hasAttribute("ztt-folded") && T.C.checkVisibility(), T.info());
T.par = t => t.hasAttribute("ztt-parent") ? g.tabs.find(p => p.getAttribute("ztt-id") === t.getAttribute("ztt-parent")) : null;
// Moving a parent takes its subtree with it, and it stays a child of A.
g.moveTabAfter(T.B, T.D);
await T.sleep(400);
const order = () => [T.A, T.D, T.B, T.C].map(t => g.tabs.indexOf(t));
T.check("moving B after D takes C along and keeps the tree", order().every((v, i, a) => !i || v === a[i - 1] + 1)
  && T.par(T.B) === T.A && T.par(T.C) === T.B && T.par(T.D) === T.A && T.C.getAttribute("ztt-depth") === "2", { order: order(), info: T.info() });
// A top-level tab moved into the middle of a tree (between B and its child C) without a sideways drag
// does not split the tree: it goes after the tree part (after C) and stays top-level.
const X = g.addTab("about:robots", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
await T.sleep(300);
g.moveTabAfter(X, T.B);
await T.sleep(400);
T.check("a top-level tab moved between B and C goes after C and stays top-level", !T.par(X) && T.par(T.C) === T.B && g.tabs.indexOf(X) === g.tabs.indexOf(T.C) + 1,
  { x: [g.tabs.indexOf(X), X.getAttribute("ztt-depth")], c: [g.tabs.indexOf(T.C), T.C.getAttribute("ztt-depth")] });
g.removeTab(X);
await T.sleep(300);
// Keyboard (Alt+Shift+Right / Left) and the tab menu change the level without a drag. Tree: A, D(1), B(1), C(2), E.
const E = g.addTab("about:robots", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
await T.sleep(300);
g.selectedTab = E;
await T.sleep(200);
const keyOf = id => d.getElementById(id + "-key");
T.check("Alt+Shift+Left/Right keys exist", ["ztt-cmd-in", "ztt-cmd-out"].every(id => keyOf(id)?.getAttribute("modifiers") === "alt,shift" && keyOf(id).getAttribute("command") === id));
const E4 = () => [T.par(E) === T.A ? "A" : T.par(E) === T.B ? "B" : T.par(E) ? "?" : "-", E.getAttribute("ztt-depth") || "0", g.tabs.indexOf(E) - g.tabs.indexOf(T.C)].join(" ");
d.getElementById("ztt-cmd-in").doCommand();
await T.sleep(300);
T.check("in: E becomes the last child of A (after C)", T.par(E) === T.A && E4() === "A 1 1", E4());
d.getElementById("ztt-cmd-in").doCommand();
await T.sleep(300);
T.check("in again: E becomes the last child of B (its previous sibling)", T.par(E) === T.B && E4() === "B 2 1", E4());
d.getElementById("ztt-cmd-out").doCommand();
await T.sleep(300);
T.check("out: E goes back to A's level, after B's subtree", T.par(E) === T.A && E4() === "A 1 1", E4());
d.getElementById("ztt-cmd-in").doCommand();
await T.sleep(300);
const menu = d.getElementById("tabContextMenu"), item = d.getElementById("ztt-menu-out");
w.TabContextMenu.contextTab = E;
menu.dispatchEvent(new w.Event("popupshowing"));
const shown = !item.hidden;
item.doCommand();
await T.sleep(300);
T.check("menu 'Move Out of Tree': E becomes top-level after the whole tree", shown && !T.par(E) && E4() === "- 0 1" && T.par(T.C) === T.B, { shown, e: E4() });
g.removeTab(E);
await T.sleep(300);
g.removeTab(T.B);
await T.sleep(600);
T.check("closing B moves C up to depth 1", T.C.getAttribute("ztt-depth") === "1" && T.C.getAttribute("ztt-parent") === T.A.getAttribute("ztt-id"), T.info());
g.moveTabBefore(T.D, T.A);
await T.sleep(600);
T.check("D moved before A becomes top-level", !T.D.hasAttribute("ztt-depth") && !T.D.hasAttribute("ztt-parent"), T.info());
Services.prefs.setBoolPref("zen.view.sidebar-expanded", false);
await T.sleep(1200);
T.x = t => Math.round(t.querySelector(".tab-icon-stack").getBoundingClientRect().x);
T.check("collapsed again: no indent", T.x(T.C) === T.x(T.A), [T.x(T.A), T.x(T.C)]);
return { rx: 40, ry: Math.round(T.rect(T.C).cy) };
//@move $
const T = Services.wm.getMostRecentWindow("navigator:browser").T;
await T.sleep(1200);
// The final screenshot shows the hover overlay: D, A (with its toggle), C indented under A.
// A parent tab's icon is where a tab outside the tree has it (D has no tree attributes now).
// The pointer is on C, so C shows its close button.
T.close = t => T.rect(t.querySelector(".tab-close-button"));
// A is not hovered: its toggle is at the end, in the close button column of C.
T.check("hover overlay: at rest the toggle is in the close button column", Math.abs(T.rect(T.A.querySelector(".ztt-twisty")).r - T.close(T.C).r) <= 4,
  { c: T.close(T.C), twisty: T.rect(T.A.querySelector(".ztt-twisty")) });
return { rx: Math.round(T.rect(T.A).x + 60), ry: Math.round(T.rect(T.A).cy) };
//@move $
const T = Services.wm.getMostRecentWindow("navigator:browser").T;
await T.sleep(400);
T.mask = T.w.getComputedStyle(T.A.querySelector(".tab-label-container")).maskImage;
T.check("hover overlay: a hovered parent has no long title fade", !T.mask.includes("44px"), T.mask);
T.check("hover overlay: on hover the close button is in the same column as other tabs, after the toggle",
  Math.abs(T.close(T.A).r - T.close(T.C).r) <= 1 && T.rect(T.A.querySelector(".ztt-twisty")).r <= T.close(T.A).x + 1,
  { a: T.close(T.A), c: T.close(T.C), twisty: T.rect(T.A.querySelector(".ztt-twisty")) });
T.check("hover overlay: child indented 16px, top-level icons not moved", T.expanded() && T.x(T.C) - T.x(T.A) === 16 && T.x(T.A) === T.x(T.D), { expanded: T.expanded(), x: [T.x(T.A), T.x(T.C), T.x(T.D)] });
T.check("hover overlay: the line is in the middle of the indent", T.mid(T.C, T.A) && T.line(T.C)[0] < T.line(T.C)[1], { line: T.line(T.C), parentRow: T.rect(T.A.querySelector(".tab-background")).x });
