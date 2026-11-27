# CLAUDE.md

## Tech Stack

- Plain HTML, CSS, and JavaScript only.
- No frameworks, no build step. Files open directly in a browser.

## Project Structure

Update this section as files are added.

```
/                              repository root
├── CLAUDE.md                  this file
├── index.html                 portal homepage (list of tool cards)
├── css/styles.css             shared styles and light/dark theme colors
├── js/
│   ├── theme.js               light/dark theme toggle, used by every page
│   ├── expression.js          reads a typed formula and turns it into a function (no eval)
│   └── grapher.js             function grapher: drawing, zoom, and move
└── tools/                     one page per tool
    └── function-grapher.html  the function grapher
```

## Key Requirements

1. Every page must be responsive and work on desktop, tablet, and phone.
2. Users can toggle between a light and a dark theme. The default is the light theme.
3. Text must stay easy to read, with good contrast, in both the light and the dark theme.

## Feature Plan

A portal where students try small Math / Physics web tools.

### Portal structure
- **Homepage (`index.html`):** title, one-line intro, theme toggle, and a list of tool cards.
- **Opening a tool:** click a tool's card on the homepage. Each tool is its own page under `tools/`.
- **Getting back:** every tool page has a "Back to all tools" link and the site title in the header, both leading to the homepage.
- **Adding a tool later:** create one new page in `tools/` and add one card for it on the homepage. Nothing else needs to change.

### Phases
1. **Phase 1:** the portal plus its first tool, a function grapher (type a formula like `y = x^2 - 3`, see its graph, zoom and pan).
   - [x] Portal homepage with a placeholder "Tool 1 — coming soon" card; opening it and going back works.
   - [x] Build the function grapher and replace the placeholder. One formula at a time; zoom and move with buttons, mouse wheel, pinch, drag, and keyboard.
2. **Phase 2:** more tools. Not planned yet.

## Rules for Claude

- Explain technical terms in plain language.
- Ask before making big changes.
- Ask rather than guess when something is unclear.
