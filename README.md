<div align="center">

# ✏️ Inkboard

**A fast whiteboard for diagrams and sketches, right in the browser.**
Draw shapes and arrows that stay connected, write, pan and zoom an endless board, export, and share a board with a single link. Works offline.

[![Try it live](https://img.shields.io/badge/%E2%96%B6%20Try%20it%20live-inkboard--t2rg.onrender.com-7c9cff?style=for-the-badge)](https://inkboard-t2rg.onrender.com)

[![CI](https://github.com/Niklaskarlsson-1/inkboard/actions/workflows/ci.yml/badge.svg)](https://github.com/Niklaskarlsson-1/inkboard/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline-5A0FC8?logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-47_tests-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-8_E2E-2EAD33?logo=playwright&logoColor=white)

</div>

---

![A sign-up flowchart drawn in Inkboard](docs/board.jpg)

| Styling a selection | Sharing by link |
|---|---|
| ![The style panel next to a selected shape](docs/style.jpg) | ![The share dialog with a link that contains the board](docs/share.jpg) |

## Features

- **Shapes, arrows, lines, freehand pen and text**, with labels inside shapes (double-click or press Enter).
- **Arrows that stay attached.** Draw from one shape to another and the arrow sticks to both edges, following them when they move.
- **Select, move and resize** one element or many (marquee, Shift-click), with Shift for perfect squares, circles and proportions.
- **Endless board** with smooth zoom around the cursor (Ctrl + scroll or pinch) and panning (scroll, Space + drag or the hand tool).
- **Touch gestures:** two fingers pan and zoom the board at the same time.
- **An example on the first visit**, to drag around or clear with one click.
- **Undo and redo** for everything, where a whole drag counts as one step.
- **Style panel** for stroke, fill, width, dash style, font size and opacity, plus layer order.
- **Copy and paste** between tabs, duplicate, nudge with the arrow keys, snap to grid.
- **Share by link:** the board is compressed into the URL itself, so nothing is uploaded.
- **Export** the board or a selection as PNG or SVG, and save or open `.inkboard.json` files.
- **Autosave** in the browser and **offline support** as an installable PWA.
- **Full keyboard control** with a shortcut overview (press `?`).

## How it works

- **No canvas library.** Rendering is plain SVG from React components, and the same component draws the screen and the exports, so they always match. Only elements inside the visible area are rendered, which keeps large boards fast.
- **Pure geometry.** Hit-testing, resizing, the point where an arrow meets an ellipse or diamond, and stroke simplification (Ramer–Douglas–Peucker) are pure functions with unit tests.
- **One store with history.** A small external store (read through `useSyncExternalStore`) holds the board. Gestures call `begin()` and `end()` so the hundreds of updates in a drag collapse into a single undo step, and Escape cancels a gesture cleanly.
- **Links as storage.** Sharing JSON-encodes the board, deflates it with the browser's `CompressionStream` and puts it in the URL fragment, which browsers never send to a server. Opening a link is undoable, and every element is validated before it reaches the board.
- **Accessible by default.** Every control has a label and visible focus, the tools announce their state, messages go to a live region, and everything can be done from the keyboard.

## Tech

| Part | Tech |
|---|---|
| **App** | React, TypeScript, Vite |
| **Offline** | Service worker and web app manifest (vite-plugin-pwa) |
| **Tests** | Vitest and React Testing Library (unit and component), Playwright (end-to-end in Chromium) |
| **CI** | GitHub Actions: typecheck, unit tests, build and Playwright on every push |

```
src/
├── model/    element types, geometry, the store with undo/redo, saving and share links
├── canvas/   the board: rendering, pointer interaction, text editing
├── ui/       toolbar, style panel, menus and dialogs
└── lib/      export, keyboard shortcuts, viewport maths
e2e/          Playwright tests against the production build
```

## Getting started

Requires Node.js 20 or later.

```bash
npm install
npm run dev        # http://localhost:5180
```

## Tests

```bash
npm test           # 47 unit and component tests
npm run e2e        # 8 end-to-end tests in a real browser (run "npm run e2e:install" once first)
```

The end-to-end tests draw a diagram with the mouse, undo and redo, reload the page, open a share link in a fresh browser, export a PNG, drive the app from the keyboard, move the example on a first visit, pinch to zoom on a phone screen and check that it still loads offline.
