# Note Plot

**Plain-text notes on an infinite canvas, with built-in spaced repetition.** For Windows and Linux.

[![CI](https://github.com/rayterion/note-plot/actions/workflows/ci.yml/badge.svg)](https://github.com/rayterion/note-plot/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/rayterion/note-plot)](https://github.com/rayterion/note-plot/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

Every note is a `.txt` file in a folder you choose. Note Plot lays those files out like paper on a desk: drag them around, group them, connect them, search them and study them. Positions, tags and links are stored separately in `.noteplot/`, so your notes stay readable in any editor, with or without the app.

> [!NOTE]
> The app interface and the documents in `docs/` are in Portuguese. This page gives the Portuguese button names in _italics_.

[Download](#download) · [Features](#features) · [Use it with an AI](#use-it-with-an-ai) · [Development](#development) · [License](#license)

## Download

Get the latest version from the [Releases page](https://github.com/rayterion/note-plot/releases/latest):

| System  | File                            | Updates itself? |
| ------- | ------------------------------- | --------------- |
| Windows | `note-plot-setup-<version>.exe` | Yes             |
| Linux   | `note-plot-<version>.AppImage`  | Yes             |
| Linux   | `note-plot_<version>_amd64.deb` | No              |

- **Windows:** the installer is not code-signed, so SmartScreen shows a warning the first time. Choose **More info → Run anyway**.
- **AppImage:** save it in a folder of your own (such as `~/Apps`), run `chmod +x` on it and open it. Ubuntu 22.04 and later also need libfuse2 (`sudo apt install libfuse2t64` on 24.04).
- **.deb:** run `sudo apt install ./note-plot_<version>_amd64.deb`. To update, download and install the newer `.deb`.

On first launch, choose the folder for your notes. The app reopens it from then on.

## Features

### Write

- **Formatted or raw:** notes show headings, lists, tables, callouts (`> [!TIP]`), code and LaTeX formulas (`$x^2$`). Press Ctrl+E to edit the raw text.
- **Checklists:** lines that start with `[ ]` or `[x]` become checkboxes on the card.
- **Version history:** the text from before each editing session is kept, and you can restore any version.

### Organize

- **Categories and links:** connect notes to a category block, or to each other.
- **Areas:** group cards into a colored region (Ctrl+G) that moves as one.
- **Readable from far away:** when you zoom out, cards turn into colors with an icon or initial, while block and area names stay legible.
- **Bulk edits:** Shift+drag selects several notes, to recolor, categorize, tag, move or delete together.
- **Auto-arrange:** _Organizar_ cycles through grid, one column, two columns, by title and most recent.

### Search

- **Results as you type:** matching notes light up on the canvas, and clicking a result takes you to it.
- **Filters:** for example `tag:name`, `cat:name`, `área:name` (inside an area) and `tarefas:abertas` (open checklist items).
- **Search by meaning:** runs on your computer. The model (about 118 MB) is downloaded on first use, and text search works without it.
- **Actions too:** Ctrl+K also creates notes, arranges the canvas, switches theme and more, listed below the notes it finds.

### Work for hours

- **Light and night themes:** the night theme (_Noite_) uses warm text with no pure black or white, and nothing pulses. _Conforto_ adjusts text brightness and color strength.
- **Quiet motion:** animations only show what changed, and they turn off if your system asks for reduced motion.

### Study

- **Flashcards from notes:** a `---` line separates question from answer, and `{{c1::word}}` hides a word until you reveal it.
- **Spaced repetition:** reviews are scheduled with FSRS, and cards fade on the canvas as you become likely to forget them.
- **Review on your iPhone:** an installable web app that works offline and sends your answers back to the computer. Notes are encrypted with a passphrase before they sync. You host the server yourself on Cloudflare's free plan; see the [setup guide](docs/PLANO-CELULAR.md).

## Use it with an AI

The _Prompt para IA_ button copies a prompt with your folder's path and the full protocol for working with it. Paste it into an AI that can access files on your computer (Claude Code, Cursor, Claude Desktop with a file connector) and say what you want done.

While the AI works, the window follows its changes live. You can stop following with the target button, or press _Encerrar_ to interrupt the AI at any time. In the study tab, the button becomes _Prompt de flashcards_ and adds a guide for creating and reviewing decks.

## Development

Note Plot is built with Electron, React and TypeScript. CI uses Node.js 24.

```bash
git clone https://github.com/rayterion/note-plot.git
cd note-plot
npm install
npm run dev            # app with hot reload
```

If your terminal sets `ELECTRON_RUN_AS_NODE=1` (some hosts, such as VS Code, do), run `unset ELECTRON_RUN_AS_NODE` first.

### Tests

| Command                   | What it does                                                              |
| ------------------------- | ------------------------------------------------------------------------- |
| `npm run check`           | Type check, lint and tests                                                |
| `npm test`                | Unit and integration tests (Vitest)                                       |
| `npm run test:fast`       | The same, without the slow tests                                          |
| `npm run test:e2e`        | End-to-end tests of the desktop and phone apps (Playwright)               |
| `npm run verify:worker`   | Runs the sync server on Cloudflare's runtime locally, no account needed   |
| `npm run models:download` | Downloads the search model to `.models/`, which enables its skipped tests |

The phone end-to-end tests use the Chrome installed on your system. On Linux, end-to-end tests run without opening windows. Before a release, also run them with real windows, which catches window manager, clipboard and GPU problems:

```bash
NOTE_PLOT_E2E_HEADED=1 npm run test:e2e
```

### Phone app and sync server

```bash
npm run dev:mobile     # phone app with hot reload
npm run build:mobile   # builds the phone app into dist-mobile/
npm run setup:server   # sets up the sync server on Cloudflare
```

### Installers

Build each installer on its own system, because `sharp` only installs binaries for the current platform:

```bash
npm run dist:linux     # AppImage and .deb, in dist/
npm run dist:win       # Windows installer, in dist/
npm run test:e2e:packaged         # end-to-end tests against dist/linux-unpacked
npm run test:e2e:appimage-update  # tests updating from one AppImage to the next
```

Pushing a version tag (`npm version patch && git push --follow-tags`) builds and publishes the installers for both systems. See the [release guide](docs/RELEASE.md).

### Environment variables

| Variable                        | Effect                                          |
| ------------------------------- | ----------------------------------------------- |
| `NOTE_PLOT_SEMANTIC=off`        | Turns off search by meaning                     |
| `NOTE_PLOT_MODELS_DIR=<folder>` | Uses models already downloaded, for offline use |
| `NOTE_PLOT_UPDATES=off`         | Turns off automatic updates                     |
| `APPIMAGE_EXTRACT_AND_RUN=1`    | Runs the AppImage without libfuse2              |

### Project documents (in Portuguese)

- [PROJETO.md](docs/PROJETO.md): vision, requirements and design decisions
- [PLANO.md](docs/PLANO.md): plan by phases
- [RELEASE.md](docs/RELEASE.md): releases and automatic updates

## License

[GNU AGPL 3.0](LICENSE) (`AGPL-3.0-only`). You may use, study, change and share Note Plot. If you distribute a modified version, or offer one as a network service, you must release its source code under the same license.
