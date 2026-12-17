# Tab Tree for Zen Browser

Tab Tree shows a tab that you open from a link as a child of the tab that opened it.
The expanded sidebar indents child tabs and shows a line beside them.
A toggle on the parent tab shows the number of descendants. Click the toggle to fold or unfold the children.

The mod has no AI and uses no network.

## Install

Install the mod with [Sine](https://github.com/CosmoCreeper/Sine). Use this URL: `https://github.com/Rishabh672003/zen-tab-tree`.
Restart Zen after you install the mod.

## Use

### Drag and drop

Only the vertical position of the pointer on a row gives the result. A sideways movement does not change the result.

| Drop on | Result |
|---|---|
| Top quarter of a row | Before the row, at the level of the row |
| Middle half of a row | Into the row, as its first child. The row shows an outline. |
| Bottom quarter of a row | After the row and its folded children, at the level of the row |
| Bottom quarter of a parent that shows its children | Into the row, as its first child |
| Below the last tab | At the end, as a top-level tab |

A line shows the new place. The line starts at the new level.
A tab always moves with its children.

### Keyboard and menu

- `Alt+Shift+→`: the selected tab becomes the last child of the tab above it at the same level.
- `Alt+Shift+←`: the selected tab moves out one level. It goes after the children of its old parent.
- Right-click a child tab and select **Move Out of Tree**: the tab becomes a top-level tab after its tree.

### Split views

A Zen split view is one row of the tree.

- The split view keeps the place and the level of its first tab.
- A tab that you open from a tab of the split view becomes a child of the split view.
- When the split view ends, the first tab keeps the children. The second tab goes after them, at the same level.

## Limits

- The tree shows only in the expanded sidebar. The collapsed sidebar shows icons only.
- The indent stops at 3 levels. Deeper tabs show at level 3.
- Pinned tabs, essentials, folders, tab groups and Glance previews are not in the tree.
- When you drag more than one tab, Zen moves the tabs. The tabs keep their level when possible.
- Zen shows a split view preview when you hold a tab on the middle of another tab. The tree uses that area to nest tabs, so the tree turns off that preview.

## Tests

The tests are in `tests/`. Each test runs in its own headless Zen.
The tests use the test runner of [zen-expand-on-hover](https://github.com/Rishabh672003/zen-expand-on-hover) and its hover overlay.
Clone both repositories into the same folder. Then, in `zen-tab-tree`, run:

```sh
python3 ../zen-expand-on-hover/tests/run.py --regress tests             # all tests
python3 ../zen-expand-on-hover/tests/run.py --regress tests tabtreedrag # one test
```

Screenshots and logs go to `/tmp/eoh-tests`.
