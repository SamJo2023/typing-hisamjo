# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Qwerty Learner — a desktop typing/word-memorization tool that pairs English vocabulary practice with keyboard muscle-memory training. Built as a React SPA (Vite), with an optional Tauri desktop shell (`src-tauri/`) and an Nginx Dockerfile for self-hosting.

User-facing language is primarily Simplified Chinese; dictionary data covers EN/JA/DE/Code/Kazakh/Indonesian (multiple `PronunciationType`/`LanguageType` values in `src/typings/index.ts`).

## Common Commands

```sh
yarn install        # install deps (uses Yarn classic; .yarnrc is committed)
yarn dev            # vite dev server (alias of `yarn start`, default http://localhost:5173)
yarn start          # same as dev
yarn build          # cross-env CI=false vite build --base=./  (outputs to ./build)
yarn lint           # eslint .
yarn prettier       # prettier --write .
yarn test:e2e       # playwright test (see tests/e2e/)
yarn prepare        # husky install (sets up pre-commit: lint-staged + eslint --fix + prettier)
```

E2E tests (`playwright.config.ts`) run against the **deployed** site at `https://qwerty.kaiyi.cool` by default (no `webServer` block). They are not a fast inner loop — for quick verification use `yarn dev` and click around.

There is no unit test suite — `yarn test` is a stub (`echo "No tests"`).

`scripts/install.{ps1,sh}` and `scripts/pre-check.{ps1,sh}` exist to bootstrap Node/Yarn on fresh Windows/macOS machines. `scripts/update-dict-size.js` regenerates the `length` field on each dictionary entry after editing `public/dicts/*.json`.

## Tech Stack

- **Build:** Vite 4 + `@vitejs/plugin-react`, with custom Babel plugins for Jotai (`jotai-debug-label`, `jotai-react-refresh`), `rollup-plugin-visualizer` for bundle stats, and `unplugin-icons` (`~icons/*` imports, plus a custom `my-icons/xiaohongshu` collection).
- **UI:** React 18 + Tailwind CSS + Radix UI primitives (`@radix-ui/react-*`) + Headless UI. Some shadcn-style components live in `src/components/ui/` (see `components.json`). Iconography uses `unplugin-icons` (e.g. `~icons/tabler/x`).
- **State:** [Jotai](https://jotai.org/) for global atoms (with `atomWithStorage` for persistence) + `use-immer` for local reducer state. See `src/store/`.
- **Storage:** [Dexie](https://dexiejs.org/) IndexedDB wrapper (`RecordDB` in `src/utils/db/index.ts`) for word/chapter/review records; `dexie-export-import` + `pako` for gzipped user-data export/import.
- **Data fetching:** SWR (`useSWR`) for dictionary JSON.
- **Audio:** Howler / `use-sound` for key sounds and word pronunciation (youdao dictvoice API). See `src/hooks/usePronunciation.ts` and `src/resources/soundResource.ts`.
- **Analytics:** Mixpanel (prod token vs dev token in `src/index.tsx`), Vercel Analytics, and gtag in `index.html`.
- **Lint/format:** ESLint (`eslint-config-prettier`, `eslint-config-react-app`), Prettier with `@trivago/prettier-plugin-sort-imports` and `prettier-plugin-tailwindcss`. Imports are auto-sorted on save (`prettier --write` via lint-staged in `.husky/pre-commit`).
- **Path alias:** `@/*` → `src/*` (both `tsconfig.json` and `vite.config.ts`).
- **CSS Modules:** `localsConvention: 'camelCaseOnly'` (Vite) + `typescript-plugin-css-modules` (TS).

## Top-Level Architecture

```
src/
├── index.tsx                 # React entry; BrowserRouter routes; mixpanel init; mobile/desktop split
├── pages/
│   ├── Typing/               # Main typing page (the heart of the app)
│   │   ├── index.tsx         # Owns TypingContext (useImmerReducer); sets up chapter + saves records
│   │   ├── store/            # typingReducer, TypingStateActionType, TypingState type
│   │   ├── components/       # WordPanel, ResultScreen, Switcher, PronunciationSwitcher, ...
│   │   └── hooks/            # useConfetti, useWordList
│   ├── Analysis/             # Charts (echarts) — heatmap, WPM, accuracy, key-error bars
│   ├── ErrorBook/            # Per-word error records browser (Dexie-backed)
│   ├── Gallery-N/            # Dictionary gallery (current UI); old Gallery/ also exists
│   ├── Mobile/               # Placeholder "use desktop" page when viewport ≤ 600px
│   └── FriendLinks/
├── components/               # Shared: Layout, Header, Footer, Drawer, Tooltip, ui/...
├── store/                    # Global Jotai atoms (config, dict selection, dark mode, ...)
├── resources/
│   ├── dictionary.ts         # Hard-coded dictionary registry (id → url/length/category/...)
│   └── soundResource.ts      # Keyboard sound resources (glob'd from public/sounds/) + LANG_PRON_MAP
├── utils/
│   ├── db/                   # Dexie schema, record classes, export/import, merge helpers
│   ├── mixpanel.ts           # Analytics event helpers (chapter/word logs)
│   ├── wordListFetcher.ts    # SWR fetcher for dictionary JSON (handles /qwerty-learner base path)
│   └── ...
├── hooks/                    # usePronunciation, useKeySounds, useSpeech, useWindowSize, ...
├── constants/                # CHAPTER_LENGTH=20, EXPLICIT_SPACE, defaultFontSizeConfig
├── typings/                  # Shared TS types (Word, Dictionary, PronunciationType, ...)
└── assets/                   # Images, SVGs, flags, sticker images
```

Routing (`src/index.tsx`) uses `react-router-dom` v6 with `BrowserRouter`. Mobile viewport (`window.innerWidth <= 600`) forces a redirect to `/mobile`. The basename is `/qwerty-learner` when `REACT_APP_DEPLOY_ENV === 'pages'` (GitHub Pages build) and empty otherwise — this same env flag is read by `src/utils/wordListFetcher.ts` and `src/resources/soundResource.ts` to prefix asset URLs. The value is injected at build time via `vite.config.ts` `define`.

`src-tauri/` contains a Tauri 1.x wrapper. Its `tauri.conf.json` invokes `yarn build` / `yarn run dev` and points at `distDir: ../build`.

## State Management Model

There are **two parallel state layers** — be careful which one to touch:

1. **Typing state** (`src/pages/Typing/store/`): local to the Typing page, consumed via React context (`TypingContext`). Implemented with `useImmerReducer(typingReducer, initialState)`. All mutations go through `TypingStateActionType` enum (SETUP_CHAPTER, REPORT_CORRECT_WORD, NEXT_WORD, LOOP_CURRENT_WORD, FINISH_CHAPTER, TICK_TIMER, …). The state holds `chapterData`, `timerData` (time/wpm/accuracy), and a handful of flags (`isTyping`, `isFinished`, `isShowSkip`, `isLoopSingleWord`, …).
2. **Global config atoms** (`src/store/index.ts`): Jotai atoms, often persisted via `atomWithStorage`. Holds the current dictionary/chapter, key/pronunciation/dark-mode/dictation/font-size config, review-mode state, etc. `atomForConfig()` (`src/store/atomForConfig.ts`) is a wrapper that fills in missing keys from defaults when reading stale `localStorage` payloads.

Mixpanel event helpers (`useMixPanelWordLogUploader`, `useMixPanelChapterLogUploader` in `src/utils/mixpanel.ts`) snapshot a `ModeInfo` from these atoms at completion time.

## Typing Flow (the core feature)

1. `pages/Typing/index.tsx` reads the current dict/chapter from atoms, calls `useWordList()` (SWR-fetched, sliced into `CHAPTER_LENGTH = 20` words) and dispatches `SETUP_CHAPTER` to seed the reducer.
2. `WordPanel` renders the current word. Per-word rendering lives in `WordPanel/components/Word/index.tsx`, which uses an inner `useImmer` for its own `WordState` (input buffer, letter states, timing, mistake map).
3. Input is captured by `InputHandler`, which picks `KeyEventHandler` (for `en`/`de`/`romaji`) or `TextAreaHandler` (for CJK/code dicts that need IME composition). All input flows through `WordUpdateAction` (`{ type: 'add' | 'delete' | 'composition', ... }`).
4. Each keystroke compares against the target word. A wrong letter sets `hasWrong`, plays the error sound, schedules a 300ms input reset (`setTimeout` in the `hasWrong` effect), and dispatches `REPORT_WRONG_WORD` with the per-letter mistake map (merged via `mergeLetterMistake`).
5. A fully-correct word calls `saveWordRecord` (Dexie → `wordRecords` table) with per-letter timings, then `onFinish` advances — `LOOP_CURRENT_WORD` (single-word loop) → `NEXT_WORD` → `FINISH_CHAPTER` when the last word's last repetition is done.
6. On chapter finish, `useSaveChapterRecord()` writes a `ChapterRecord` to Dexie and the `useMixPanelChapterLogUploader` fires.

Hotkeys (`react-hotkeys-hook`):

- `Tab` (hold) — temporarily reveal the word/translation.
- `Ctrl+J` — play current word pronunciation.
- `Ctrl+Shift+ArrowLeft/Right` — jump to prev/next word.
- `Ctrl+D` — toggle dark mode (Analysis page).

## Persistence & Data

- **Dexie DB `RecordDB`** (`src/utils/db/index.ts`) — three versions declared, current is v3: `wordRecords`, `chapterRecords`, `reviewRecords`. Record shapes are in `src/utils/db/record.ts` (`WordRecord`, `ChapterRecord`, `ReviewRecord`). `RevisionDictRecord` and `RevisionWordRecord` are defined but the `revisionDictRecords`/`revisionWordRecords` tables are not yet declared on the `RecordDB` class — be aware if you wire them up.
- **Localstorage** is used for: `currentDict`, `currentChapter`, `loopWordConfig`, `keySoundsConfig`, `hintSoundsConfig`, `pronunciation`, `fontsize`, `randomConfig`, `phoneticConfig`, `isShowPrevAndNextWord`, `isIgnoreCase`, `isShowAnswerOnHover`, `isTextSelectable`, `reviewModeInfo`, `isOpenDarkModeAtom`, `wordDictationConfig`, `dismissStartCardDate`, `hasSeenEnhancedPromotion`.
- **Export/Import** (`src/utils/db/data-export.ts`) writes a gzipped JSON blob via `dexie-export-import` + `pako` and uses `file-saver` for the download. The ErrorBook page (`src/pages/ErrorBook/DropdownExport.tsx`) ties into this.

## Dictionaries & Assets

- Dictionary JSON files live in `public/dicts/*.json` (CET-4/6, GMAT, GRE, IELTS, TOEFL, 高考, 考研, BEC, Coder Dict, JS/Node/Java/Linux/C# APIs, 日语, 德语, Kazakh, etc.). Each is a `Word[]` of `{ name, trans, usphone, ukphone, notation? }`.
- The registry in `src/resources/dictionary.ts` references these by URL and `length`. `calcChapterCount(length)` (`src/utils/index.ts`) computes chapter count from `CHAPTER_LENGTH`.
- `idDictionaryMap` (built from the same file) is the source of truth — `currentDictInfoAtom` falls back to CET-4 if the saved id is unknown, and `pages/Typing/index.tsx` will reset `currentDictIdAtom` to `'cet4'` when a stale id is detected.
- Keyboard sounds are auto-discovered from `public/sounds/key-sound/*` via `import.meta.glob` (`src/resources/soundResource.ts`).
- Pronunciation uses youdao's dictvoice endpoint — `generateWordSoundSrc()` in `src/hooks/usePronunciation.ts`. Note that `hapin`/`kk` (Kazakh) currently fall back to Russian (`le=ru`).

## Conventions

- **Imports are auto-sorted** by `@trivago/prettier-plugin-sort-imports`. Don't fight the sort order manually.
- Use the `@/` alias for everything under `src/`; do not use `../` chains.
- `no-non-null-assertion` is allowed (many `useContext(TypingContext)!` non-null assertions). The pattern is intentional; don't refactor to optional context.
- React component files default-export React FCs; index.tsx files re-export the default as needed.
- Several `useEffect`s have intentional `// eslint-disable-next-line react-hooks/exhaustive-deps` because deps are managed deliberately (e.g. only re-run when `state.isFinished` changes, not on every state mutation). Read the comment before adding deps.
- For dictionaries, if you change the `length` of a JSON file, run `node scripts/update-dict-size.js` to regenerate the registry's `length` field.
- Mobile is explicitly unsupported — the Typing page even shows an `alert()` if `IsDesktop()` returns false.

## Build & Deploy

- Production build output: `./build/`, with relative-base (`--base=./`) so the same artifact works on Vercel root, GitHub Pages subpath, and the Docker image (`Dockerfile` copies `./build` to nginx).
- Set `REACT_APP_DEPLOY_ENV=pages` to enable the `/qwerty-learner` URL prefix (used by `.github/workflows/deploy-pages.yml` for GitHub Pages + Gitee mirror).
- E2E (`playwright.config.ts`) — `testDir: ./tests/e2e`, baseURL is the live site, runs against `chromium`/`firefox`/`webkit`.
- Vercel deployment: set Output Directory to `build` (see README).

## Known Quirks / TODOs in the Code

- `WordComponent`'s effect that dispatches on every keystroke carries a known dev-mode `setState during render` warning (commented in `WordPanel/components/Word/index.tsx`).
- `RevisionDictRecord`/`RevisionWordRecord` types exist but the corresponding tables are not in `RecordDB`'s version schema.
- `Gallery/` (legacy) and `Gallery-N/` (current) both exist — imports in `src/index.tsx` point to `Gallery-N`.
- Commented-out `webServer` block in `playwright.config.ts` — E2E hits the production URL, not a local dev server.
