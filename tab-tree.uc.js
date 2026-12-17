// ==UserScript==
// @name           Zen Tab Tree
// @description    Shows tabs opened from a link as children of the tab that opened them, with fold toggles.
// @include        main
// ==/UserScript==

// Data: each tab in a tree has a "ztt-id". A child has "ztt-parent" (the id of its parent),
// and a folded parent has "ztt-folded". A tab that this script hid has "ztt-hid".
// SessionStore keeps these values over a restart.
// layout() reads them in tab order and sets the attributes that chrome.css uses to draw the tree.
(() => {
	if (
		window.__zenTabTree ||
		location.href !== "chrome://browser/content/browser.xhtml"
	) {
		return;
	}
	window.__zenTabTree = true;

	const MAX_DEPTH = 3; // Deeper children show at this depth.
	const KEYS = ["ztt-id", "ztt-parent", "ztt-folded", "ztt-hid"];
	const tabs = () => gBrowser.tabs;

	// A Zen split view is one row of the tree. Its first tab (the head) keeps the tree data of the row.
	// The other tabs of the split (mates) are not in the tree: they move and hide with the head.
	// A split view in a folder or a tab group is not in the tree.
	const isSplit = (tab) =>
		!!tab?.group?.hasAttribute("split-view-group") && !tab.group.parentElement?.closest("tab-group, zen-folder");
	const head = (tab) => (isSplit(tab) ? tab.group.tabs[0] : tab);
	const isMate = (tab) => isSplit(tab) && head(tab) !== tab;
	// The element of the row: the split view or the tab.
	const rowEl = (tab) => (isSplit(tab) ? tab.group : tab);

	// Tabs that can be in a tree: normal tabs of a space and split view heads. Not pinned tabs,
	// essentials, folders, tab groups or Glance previews.
	const inTree = (tab) =>
		!tab.pinned &&
		!tab.closing &&
		(!tab.group || (isSplit(tab) && !isMate(tab))) &&
		!tab.hasAttribute("zen-essential") &&
		!tab.hasAttribute("zen-glance-tab");
	const space = (tab) => tab.getAttribute("zen-workspace-id") || "";

	function set(tab, key, value) {
		if (value == null) {
			tab.removeAttribute(key);
			SessionStore.deleteCustomTabValue(tab, key);
		} else {
			tab.setAttribute(key, value);
			SessionStore.setCustomTabValue(tab, key, String(value));
		}
	}
	const idOf = (tab) => {
		if (!tab.hasAttribute("ztt-id")) {
			set(tab, "ztt-id", crypto.randomUUID());
		}
		return tab.getAttribute("ztt-id");
	};
	// A child of a split view mate is a child of the split view (its head).
	const parentOf = (tab) => {
		const id = tab.getAttribute("ztt-parent");
		const parent = id ? tabs().find((t) => t.getAttribute("ztt-id") === id) : null;
		return parent && head(parent);
	};
	// The tab and the tabs of its subtree, in tab order.
	function subtree(tab) {
		const out = [tab];
		for (const t of tabs().slice(tabs().indexOf(tab) + 1)) {
			if (isMate(t)) {
				continue;
			}
			const p = parentOf(t);
			if (!p || !out.includes(p) || space(t) !== space(tab)) {
				break;
			}
			out.push(t);
		}
		return out;
	}

	// detach: a child that is not below its parent (for example, after a drag) becomes a top-level tab.
	// Attributes for chrome.css:
	// ztt-depth (1 to MAX_DEPTH), ztt-hidden (in a folded subtree), ztt-count (number of descendants).
	// Like an open folder, each tab with children has a line beside its descendants. A row of depth d shows
	// the lines of levels 1 to d. ztt-t<level> / ztt-b<level>: the line of that level starts in this row
	// (first child) or ends in this row (last shown descendant), so it gets a gap at that end.
	const DRAWN = ["ztt-depth", "ztt-hidden", "ztt-count"];
	for (let level = 1; level <= MAX_DEPTH; level++) {
		DRAWN.push(`ztt-t${level}`, `ztt-b${level}`);
	}
	// Split view mates at the last layout: mate -> its head.
	let mates = new Map();
	// Keeps the tree when a split view starts or ends.
	function updateSplits() {
		// A tab that is not a mate now: it goes after the subtree of its old head, at the level of the head,
		// so that the head keeps its children.
		for (const [tab, oldHead] of mates) {
			if (!isMate(tab) && tab.isConnected && inTree(tab) && oldHead.isConnected && inTree(oldHead)) {
				set(tab, "ztt-parent", oldHead.getAttribute("ztt-parent"));
				moveAfter(tab, unitOf(oldHead).filter((t) => t !== tab).at(-1));
			}
		}
		const now = new Map();
		for (const tab of tabs().filter(isMate)) {
			const h = head(tab);
			if (!mates.has(tab)) {
				// A new mate: its children go after the subtree of the head, as children of the head.
				const id = tab.getAttribute("ztt-id");
				for (const child of id ? tabs().filter((t) => t.getAttribute("ztt-parent") === id) : []) {
					let after = unitOf(h).at(-1);
					for (const t of unitOf(child)) {
						moveAfter(t, after);
						after = t;
					}
					set(child, "ztt-parent", idOf(h));
				}
			}
			// The mate keeps the level of the head, for when the split view ends.
			if (tab.getAttribute("ztt-parent") !== h.getAttribute("ztt-parent")) {
				set(tab, "ztt-parent", h.getAttribute("ztt-parent"));
			}
			now.set(tab, h);
		}
		mates = now;
	}
	function layout(detach = false) {
		updateSplits();
		const stacks = new Map(); // space id -> the chain of tabs from a top-level tab to the last tab
		const chains = new Map(); // tab -> its chain: [top-level tab, ..., parent, tab]
		const firstChild = new Map(); // parent -> its first child
		const lastShown = new Map(); // tab -> its last descendant that is not in a folded subtree
		for (const tab of tabs()) {
			for (const key of DRAWN) {
				tab.removeAttribute(key);
				tab.group?.removeAttribute(key);
			}
			if (isMate(tab)) {
				// A mate is not in the tree, and it does not end the tree. It hides with its head.
				if (head(tab).hasAttribute("ztt-hidden")) {
					tab.setAttribute("ztt-hidden", "true");
					if (tab.selected) {
						unfoldAbove(head(tab));
						return layout(detach);
					}
				}
				continue;
			}
			if (!inTree(tab)) {
				if (!tab.closing) {
					stacks.set(space(tab), []);
				}
				continue;
			}
			const stack = stacks.get(space(tab)) ?? [];
			const parent = parentOf(tab);
			const i = parent ? stack.indexOf(parent) : -1;
			if (parent && i < 0 && detach) {
				set(tab, "ztt-parent", null);
			}
			stack.length = i + 1;
			const hidden = stack.some((t) => t.hasAttribute("ztt-folded"));
			stack.push(tab);
			stacks.set(space(tab), stack);
			chains.set(tab, [...stack]);
			if (i >= 0) {
				if (!firstChild.has(parent)) {
					firstChild.set(parent, tab);
				}
				for (const ancestor of stack.slice(0, -1)) {
					ancestor.setAttribute("ztt-count", Number(ancestor.getAttribute("ztt-count") || 0) + 1);
					if (!hidden) {
						lastShown.set(ancestor, tab);
					}
				}
			}
			if (hidden) {
				tab.setAttribute("ztt-hidden", "true");
				if (tab.selected) {
					unfoldAbove(tab);
					return layout(detach);
				}
			}
		}
		for (const [tab, chain] of chains) {
			const depth = Math.min(chain.length - 1, MAX_DEPTH);
			// The indent and the lines of a split view are on the split view element.
			const el = rowEl(tab);
			if (depth) {
				el.setAttribute("ztt-depth", depth);
			}
			// The line of level k belongs to the ancestor chain[k - 1].
			for (let level = 1; level <= depth; level++) {
				const owner = chain[level - 1];
				el.toggleAttribute(`ztt-t${level}`, firstChild.get(owner) === tab);
				el.toggleAttribute(`ztt-b${level}`, lastShown.get(owner) === tab);
			}
			if (tab.hasAttribute("ztt-count")) {
				addTwisty(tab)?.setAttribute("count", tab.getAttribute("ztt-count"));
			} else if (tab.hasAttribute("ztt-folded")) {
				// A folded tab that has no children now is not folded.
				set(tab, "ztt-folded", null);
			}
		}
		// Hide the tabs of folded subtrees with Firefox's hideTab, not only with CSS: Firefox's drag and drop,
		// Ctrl+Tab and the tab lists then skip them, as the tabs of a collapsed group.
		// "ztt-hid" (kept by SessionStore) marks the tabs that this script hid, so it never shows a tab that
		// something else hid.
		for (const tab of tabs()) {
			const hide = tab.hasAttribute("ztt-hidden");
			if (hide && !tab.hidden) {
				gBrowser.hideTab(tab);
				if (tab.hidden) {
					set(tab, "ztt-hid", "true");
				}
			} else if (!hide && tab.hasAttribute("ztt-hid")) {
				set(tab, "ztt-hid", null);
				gBrowser.showTab(tab);
			}
		}
	}
	let queued = false;
	let queuedDetach = false;
	function queueLayout(detach = false) {
		queuedDetach ||= detach;
		if (!queued) {
			queued = true;
			window.requestAnimationFrame(() => {
				queued = false;
				const d = queuedDetach;
				queuedDetach = false;
				safe(() => layout(d))();
			});
		}
	}

	function unfoldAbove(tab) {
		for (let p = parentOf(tab); p; p = parentOf(p)) {
			set(p, "ztt-folded", null);
		}
	}
	function toggleFold(tab) {
		const fold = !tab.hasAttribute("ztt-folded");
		set(tab, "ztt-folded", fold || null);
		// Folding hides the selected tab (or the split view row that has it): select the folded tab.
		if (fold && subtree(tab).slice(1).includes(head(gBrowser.selectedTab))) {
			gBrowser.selectedTab = tab;
		}
		layout();
	}

	// The fold toggle: the number of descendants and a chevron, before the close button.
	function addTwisty(tab) {
		const content = tab.querySelector(".tab-content");
		let twisty = content?.querySelector(".ztt-twisty");
		if (content && !twisty) {
			twisty = document.createXULElement("hbox");
			twisty.className = "ztt-twisty";
			twisty.setAttribute("align", "center");
			// Before the close button. The hidden close button takes no space, so at rest the toggle is at the end.
			content.insertBefore(twisty, content.querySelector(".tab-close-button"));
		}
		return twisty;
	}

	// An error in a handler must not break tab handling. Log it and continue.
	const safe =
		(fn) =>
		(...args) => {
			try {
				return fn(...args);
			} catch (e) {
				console.error("[tab-tree]", e);
			}
		};

	function onOpen(e) {
		const tab = e.target;
		// A tab opened from a split view tab is a child of the split view row.
		const opener = tab.openerTab && head(tab.openerTab);
		if (
			!opener ||
			!inTree(tab) ||
			!inTree(opener) ||
			space(opener) !== space(tab)
		) {
			return;
		}
		set(tab, "ztt-parent", idOf(opener));
		// Firefox puts the tab after the opener's last child, which can be inside that child's subtree.
		// Put it after the opener's whole subtree.
		moveAfter(tab, subtree(opener).filter((t) => t !== tab).at(-1));
		queueLayout();
	}

	// Moves by the user that this script did not plan (keyboard, Zen commands, a drag of more than one tab).
	// The moved tab takes its subtree with it, and gets its level from its new place.
	const INDENT = 16; // --ztt-indent in chrome.css
	let ownMoves = 0; // more than 0 while this script moves tabs: these moves are not user moves
	const moved = new Set();
	let dragging = false;
	function own(fn) {
		ownMoves++;
		try {
			fn();
		} finally {
			ownMoves--;
		}
	}
	// A move of a split view tab moves the split view. A move next to a split view tab goes next to the
	// split view, not into it.
	function moveAfter(tab, after) {
		after = isSplit(after) ? after.group.tabs.at(-1) : after;
		const list = tabs();
		if (after && head(after) !== head(tab) && list[list.indexOf(after) + 1] !== head(tab)) {
			own(() => gBrowser.moveTabAfter(rowEl(tab), rowEl(after)));
		}
	}
	function moveBefore(tab, before) {
		before = before && head(before);
		const list = tabs();
		const last = isSplit(tab) ? tab.group.tabs.at(-1) : tab;
		if (before && before !== head(tab) && list[list.indexOf(before) - 1] !== last) {
			own(() => gBrowser.moveTabBefore(rowEl(tab), rowEl(before)));
		}
	}
	// The tab and all its descendants (also the hidden ones), in tab order.
	const unitOf = (tab) => [tab, ...tabs().filter((t) => isAncestor(tab, t) && space(t) === space(tab))];
	// Puts the tab (with its descendants) before or after ref, with a new parent.
	function place(tab, { before, after, parent }) {
		const unit = unitOf(tab);
		if (before) {
			moveBefore(tab, before);
		} else {
			moveAfter(tab, after);
		}
		unit.slice(1).forEach((t, i) => moveAfter(t, unit[i]));
		if (parent) {
			set(parent, "ztt-folded", null);
		}
		set(tab, "ztt-parent", parent ? idOf(parent) : null);
		layout(true);
	}
	const isAncestor = (a, tab) => {
		for (let p = parentOf(tab); p; p = parentOf(p)) {
			if (p === a) {
				return true;
			}
		}
		return false;
	};
	const depthOf = (tab) => {
		let depth = 0;
		for (let p = parentOf(tab); p; p = parentOf(p)) {
			depth++;
		}
		return depth;
	};
	// The tab next to tab in the same space, or null if that tab is not in a tree.
	const neighbor = (tab, step) => {
		const list = tabs();
		let i = list.indexOf(tab) + step;
		while (list[i]?.closing || isMate(list[i])) {
			i += step;
		}
		const t = list[i];
		return t && space(t) === space(tab) && inTree(t) ? t : null;
	};

	function onMove(e) {
		if (ownMoves) {
			return;
		}
		if (!inTree(e.target)) {
			queueLayout(true);
			return;
		}
		moved.add(e.target);
		if (!dragging) {
			window.requestAnimationFrame(safe(applyMoves));
		}
	}
	function applyMoves() {
		const list = [...moved];
		moved.clear();
		for (const tab of list) {
			// A tab that moves with a moved ancestor is done with that ancestor.
			if (!tab.isConnected || !inTree(tab) || list.some((t) => isAncestor(t, tab))) {
				continue;
			}
			// Bring the descendants after the tab, in their order.
			const unit = unitOf(tab);
			const bring = () => unit.slice(1).forEach((t, i) => moveAfter(t, unit[i]));
			bring();
			// The new level: the old level if the old parent is still above the tab (the tab above or one of
			// its ancestors), else the level of the tab above.
			let above = neighbor(tab, -1);
			const parent0 = parentOf(tab);
			const keep = !parent0 || (above && (above === parent0 || isAncestor(parent0, above)));
			const depth = keep ? depthOf(tab) : above ? depthOf(above) : 0;
			// The tabs after it that are deeper would lose their parent (the tab is in the middle of a tree,
			// for example: Firefox drops a tab on the last tab before that tab). Move the tab after them,
			// at its level.
			let end = null;
			for (let t = neighbor(unit.at(-1), 1); t && parentOf(t) && depthOf(t) > depth; t = neighbor(t, 1)) {
				end = t;
			}
			if (end) {
				moveAfter(tab, end);
				bring();
				above = end;
			}
			let parent = null;
			if (depth > 0) {
				parent = above;
				while (depthOf(parent) > depth - 1) {
					parent = parentOf(parent);
				}
				set(parent, "ztt-folded", null);
			}
			set(tab, "ztt-parent", parent && idOf(parent));
		}
		layout(true);
	}

	// Tab drag and drop (as in Tree Style Tab). The position of the pointer on a row gives the result:
	// - top quarter: before the row, at the level of the row.
	// - middle half: into the row, as its first child.
	// - bottom quarter: after the row (and its folded children), at the level of the row.
	//   If the row shows its children, the place after the row is its first child.
	// - below the last tab: after the last tab, top-level.
	// During the drag, a line at the new level (or an outline on the new parent) shows the result.
	// Only the vertical position counts: a sideways movement does not change the result.
	const TAB_DROP_TYPE = "application/x-moz-tabbrowser-tab";
	function planFor(event) {
		const source = event.dataTransfer?.mozGetDataAt?.(TAB_DROP_TYPE, 0);
		// A drag of a split view tab drags the split view row.
		const dragged = source?.ownerDocument === document ? head(source) : null;
		if (
			document.documentElement.getAttribute("zen-sidebar-expanded") !== "true" ||
			!dragged ||
			!inTree(dragged) ||
			// A drag of more than one row: Zen's move.
			(source._dragData?.movingTabs ?? []).some((t) => head(t) !== dragged)
		) {
			return null;
		}
		const unit = unitOf(dragged);
		const others = (list) => list.filter((t) => inTree(t) && space(t) === space(dragged) && !unit.includes(t));
		// Find the row by the pointer height, not by the event target: during a real drag, the dragged
		// tab moves with the pointer and is often the event target.
		const found = gBrowser.visibleTabs.find((t) => {
			const r = t.getBoundingClientRect();
			return !unit.includes(head(t)) && event.clientY >= r.top && event.clientY < r.bottom;
		});
		const row = found && head(found);
		if (!row) {
			const last = others(gBrowser.visibleTabs).at(-1);
			if (!last || event.clientY < rowEl(last).getBoundingClientRect().bottom) {
				return null;
			}
			return { tab: dragged, row: last, where: "end", after: others(tabs()).at(-1), parent: null, level: 0 };
		}
		if (!inTree(row) || space(row) !== space(dragged)) {
			return null;
		}
		const r = rowEl(row).getBoundingClientRect();
		const ratio = (event.clientY - r.top) / r.height;
		const shows = row.hasAttribute("ztt-count") && !row.hasAttribute("ztt-folded");
		const level = depthOf(row);
		if (ratio < 0.25) {
			return { tab: dragged, row, where: "before", before: row, parent: parentOf(row), level };
		}
		if (ratio <= 0.75 || shows) {
			return { tab: dragged, row, where: "into", after: row, parent: row, level: level + 1 };
		}
		return { tab: dragged, row, where: "after", after: others(subtree(row)).at(-1) ?? row, parent: parentOf(row), level };
	}

	let shownPlan = null;
	let line = null;
	function showPlan(plan) {
		const into = plan?.where === "into" ? rowEl(plan.row) : null;
		const shownEl = shownPlan && rowEl(shownPlan.row);
		if (shownEl && shownEl !== into) {
			shownEl.removeAttribute("ztt-drop-target");
		}
		into?.setAttribute("ztt-drop-target", "true");
		shownPlan = plan;
		document.documentElement.toggleAttribute("ztt-dropping", !!plan);
		if (!plan || into) {
			if (line) {
				line.hidden = true;
			}
			return;
		}
		if (!line) {
			line = document.createElement("div");
			line.id = "ztt-drop-line";
			gNavToolbox.appendChild(line);
		}
		// The line starts where the row highlight of a tab at the new level starts.
		const el = rowEl(plan.row);
		const r = el.getBoundingClientRect();
		const bg = (el.querySelector(":scope > .tab-group-container, .tab-background") ?? el).getBoundingClientRect();
		const shift = (Math.min(plan.level, MAX_DEPTH) - Math.min(depthOf(plan.row), MAX_DEPTH)) * INDENT;
		line.style.top = `${Math.round(plan.where === "before" ? r.top : r.bottom) - 1}px`;
		line.style.left = `${bg.left + shift}px`;
		line.style.width = `${Math.max(0, bg.right - bg.left - shift)}px`;
		line.hidden = false;
	}

	function patchDragAndDrop() {
		const dnd = gBrowser.tabContainer.tabDragAndDrop;
		if (!dnd?.handle_dragover || !dnd.handle_drop) {
			return;
		}
		const dragover = dnd.handle_dragover;
		const drop = dnd.handle_drop;
		// Zen shows a split view preview when the pointer stays on the middle of a tab. The tree uses
		// the same area to nest a tab, so the tree turns the preview off when it has a plan.
		const toSplit = dnd._handle_tabDragOverToSplit;
		if (toSplit) {
			dnd._handle_tabDragOverToSplit = function (event) {
				if (safe(planFor)(event)) {
					return this._clearDragOverSplit?.();
				}
				return toSplit.call(this, event);
			};
		}
		dnd.handle_dragover = function (event) {
			const result = dragover.call(this, event);
			safe(() => {
				const plan = planFor(event);
				showPlan(plan);
				if (plan) {
					// Also below the last tab, where Zen does not accept a drop.
					event.preventDefault();
					event.dataTransfer.dropEffect = "move";
				}
			})();
			return result;
		};
		dnd.handle_drop = function (event) {
			const plan = safe(planFor)(event);
			showPlan(null);
			if (plan) {
				// Zen's drop animation slides the tabs to Zen's own drop place, not to the planned place.
				// Without this, a tab shows at the wrong place for a moment.
				this.handle_drop_transition = undefined;
			}
			try {
				return drop.call(this, event);
			} finally {
				delete this.handle_drop_transition;
				// Zen's drop moved the tab to its own place: put it at the planned place.
				if (plan?.tab.isConnected) {
					moved.delete(plan.tab);
					safe(place)(plan.tab, plan);
				}
			}
		};
	}

	function onDrag(e) {
		if (e.type === "dragstart") {
			dragging = !!e.target.closest?.(".tabbrowser-tab");
		} else if (e.type === "dragover") {
			if (shownPlan && !gBrowser.tabContainer.contains(e.target)) {
				showPlan(null);
			}
		} else if (e.type === "dragend") {
			dragging = false;
			showPlan(null);
			window.requestAnimationFrame(safe(applyMoves));
		}
	}

	// Change the level of a tab without a drag.
	// Out one level (or to the top level): the tab goes after the subtree of its old parent (or of its
	// top-level ancestor), so that the tabs after it keep their parent.
	function moveOut(tab, toTop = false) {
		const parent = parentOf(tab);
		if (!parent) {
			return;
		}
		let root = parent;
		while (toTop && parentOf(root)) {
			root = parentOf(root);
		}
		const unit = unitOf(tab);
		const after = unitOf(root).filter((t) => !unit.includes(t)).at(-1);
		place(tab, { after, parent: toTop ? null : parentOf(parent) });
	}
	// In one level: the tab becomes the last child of the tab before it at its level (its previous sibling).
	function moveIn(tab) {
		let prev = neighbor(tab, -1);
		while (prev && depthOf(prev) > depthOf(tab)) {
			prev = neighbor(prev, -1);
		}
		if (prev && parentOf(prev) === parentOf(tab)) {
			place(tab, { after: neighbor(tab, -1), parent: prev });
		}
	}
	function addCommands() {
		const keyset = document.createXULElement("keyset");
		keyset.id = "ztt-keyset";
		const commands = document.createXULElement("commandset");
		commands.id = "ztt-commandset";
		const add = (id, keycode, fn) => {
			const command = document.createXULElement("command");
			command.id = id;
			command.addEventListener(
				"command",
				safe(() => {
					const tab = head(gBrowser.selectedTab);
					if (inTree(tab)) {
						fn(tab);
					}
				}),
			);
			commands.append(command);
			const key = document.createXULElement("key");
			key.id = `${id}-key`;
			key.setAttribute("keycode", keycode);
			key.setAttribute("modifiers", "alt,shift");
			key.setAttribute("command", id);
			keyset.append(key);
		};
		add("ztt-cmd-out", "VK_LEFT", (tab) => moveOut(tab));
		add("ztt-cmd-in", "VK_RIGHT", moveIn);
		document.documentElement.append(commands, keyset);

		const menu = document.getElementById("tabContextMenu");
		if (menu) {
			const item = document.createXULElement("menuitem");
			item.id = "ztt-menu-out";
			item.setAttribute("label", "Move Out of Tree");
			item.addEventListener(
				"command",
				safe(() => TabContextMenu.contextTab && moveOut(head(TabContextMenu.contextTab), true)),
			);
			const anchor = document.getElementById("context_moveTabOptions");
			anchor ? anchor.after(item) : menu.append(item);
			menu.addEventListener("popupshowing", (e) => {
				if (e.target === menu) {
					const tab = TabContextMenu.contextTab && head(TabContextMenu.contextTab);
					item.hidden = !tab || !inTree(tab) || !parentOf(tab);
				}
			});
		}
	}
	function onClose(e) {
		// The children of a closed tab move up one level. The children of a closed split view head go to
		// the next tab of the split view, which keeps the row.
		const tab = e.target;
		const id = tab.getAttribute("ztt-id");
		const heir = isSplit(tab) && !isMate(tab) ? tab.group.tabs.find((t) => t !== tab && !t.closing) : null;
		if (id) {
			for (const t of tabs()) {
				if (t.getAttribute("ztt-parent") === id) {
					set(t, "ztt-parent", heir ? idOf(heir) : tab.getAttribute("ztt-parent"));
				}
			}
		}
		queueLayout();
	}
	function onRestoring(e) {
		for (const key of KEYS) {
			const value = SessionStore.getCustomTabValue(e.target, key);
			value ? e.target.setAttribute(key, value) : e.target.removeAttribute(key);
		}
		queueLayout();
	}
	function onClick(e) {
		const twisty = e.target.closest?.(".ztt-twisty");
		if (!twisty) {
			return;
		}
		// Do not select, drag or close the tab.
		e.stopPropagation();
		e.preventDefault();
		if (e.type === "click" && e.button === 0) {
			toggleFold(twisty.closest(".tabbrowser-tab"));
		}
	}

	function init() {
		const container = gBrowser.tabContainer;
		container.addEventListener("TabOpen", safe(onOpen));
		container.addEventListener("TabClose", safe(onClose));
		container.addEventListener("TabMove", safe(onMove));
		patchDragAndDrop();
		addCommands();
		for (const type of ["dragstart", "dragover", "dragend"]) {
			window.addEventListener(type, safe(onDrag), true);
		}
		container.addEventListener("TabSelect", () => queueLayout());
		for (const type of [
			"TabPinned",
			"TabUnpinned",
			"TabGrouped",
			"TabUngrouped",
			"ZenSplitViewTabsSplit",
			"ZenTabRemovedFromSplit",
			"ZenWorkspaceAttached",
		]) {
			container.addEventListener(type, () => queueLayout(true));
		}
		container.addEventListener("SSTabRestoring", safe(onRestoring));
		// A window restore does not always send SSTabRestoring (Zen's session restore), so read the
		// saved tree again for all tabs when the window restore is done.
		window.addEventListener("SSWindowRestored", safe(() => tabs().forEach((tab) => onRestoring({ target: tab }))));
		for (const type of ["mousedown", "mouseup", "click", "dblclick"]) {
			window.addEventListener(type, safe(onClick), true);
		}
		// Tabs restored before the script ran.
		for (const tab of tabs()) {
			onRestoring({ target: tab });
		}
		layout();
	}

	gBrowser._initialized
		? init()
		: window.addEventListener("load", init, { once: true });
})();
