// zen-tab-tree: the tree comes back after a session restore of the window.
// Zen's restore does not send SSTabRestoring, so the script reads the saved tree on SSWindowRestored.
const T = Services.wm.getMostRecentWindow("navigator:browser").T, { w, g } = T;
const TT = T.MOD.replace(/zen-expand-on-hover\/$/, "zen-tab-tree/");
const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
sss.loadAndRegisterSheet(Services.io.newURI("file://" + TT + "chrome.css"), sss.USER_SHEET);
const sb = Cu.Sandbox(w, { sandboxPrototype: w, wantXrays: false });
Cu.evalInSandbox(await IOUtils.readUTF8(TT + "tab-tree.uc.js"), sb, "latest", "chrome://browser/content/tab-tree.uc.js", 1);
const sys = Services.scriptSecurityManager.getSystemPrincipal();
const open = async opener => { if (opener) g.selectedTab = opener; const t = g.addTab("about:robots", { triggeringPrincipal: sys, relatedToCurrent: !!opener }); await T.sleep(250); return t; };
const X = await open(null), X1 = await open(X), X2 = await open(X1), Y = await open(null), Z = await open(Y);
await T.sleep(500);
// The tabs with tree data. Each tab: its depth, and if it has a parent, the depth of the parent.
const tree = () => g.tabs.filter(t => t.hasAttribute("ztt-id") || t.hasAttribute("ztt-parent")).map(t => {
  const p = t.getAttribute("ztt-parent"), parent = p && g.tabs.find(o => o.getAttribute("ztt-id") === p);
  return (t.getAttribute("ztt-depth") || 0) + (parent ? "<" + (parent.getAttribute("ztt-depth") || 0) : "");
}).join(" ");
const before = tree();
T.check("before: two trees", before === "0 1<0 2<1 0 1<0", before);
SessionStore.setWindowState(w, SessionStore.getWindowState(w), true);
await T.sleep(3000);
// A restore into the same window keeps the old selected tab (Y, with its tree data) at the end.
T.check("after the restore: the same trees", tree().startsWith(before + " "), tree());
