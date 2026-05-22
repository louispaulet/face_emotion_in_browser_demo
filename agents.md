# Repository Instructions

Always read this file before starting any task in this repository.

## Project Purpose

This is a local-only browser demo for facial expression detection. It compares:

- `@vladmandic/face-api`
- `@vladmandic/human`

Use the phrase "facial expression detection." Do not describe the app as true emotion recognition.

## Privacy And Architecture

- Keep inference browser-only.
- Do not add a backend.
- Do not add server-side inference.
- Do not add cloud or remote expression APIs.
- Webcam frames must stay in the browser.
- Prefer model files under `public/models`.
- If any CDN model path is temporarily introduced for debugging, clearly mark it as non-final and document how to vendor the files locally.

## Development Commands

- `make up`: install dependencies if needed, vendor models, and start Vite on port `5173`.
- `make kill`: stop a local dev server on port `5173`.
- `make test`: run the build-based smoke test.
- `make build`: vendor models and build the app.
- `make deploy`: vendor models, build, and deploy `dist` with `gh-pages`.

## Implementation Preferences

- Keep the app small and understandable.
- Use React and TailwindCSS patterns already present in the project.
- Avoid duplicate webcam streams when switching detector libraries.
- Clean up animation frames, intervals, and media tracks.
- Handle camera, model-loading, no-face, and unsupported-browser errors gracefully.
- Keep README instructions in sync with scripts, model paths, and deployment behavior.

## Verification

Before finishing code changes, run:

```sh
npm run vendor:models
npm run build
make test
```

For UI changes, also start the app with `make up` or `npm run dev` and check the page locally when practical.

## Git Workflow

After making any repository change, commit and push the change. Do this even when working directly on the `main` branch.
