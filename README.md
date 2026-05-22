# face_emotion_in_browser_demo

A small local-only browser demo for facial expression detection. It compares two client-side JavaScript options:

- `@vladmandic/face-api`
- `@vladmandic/human`

This detects facial expressions, not actual emotions.

## What It Does

- Shows a webcam preview.
- Lets you start and stop the camera.
- Lets you switch between FaceAPI and Human.
- Displays the top detected facial expression and confidence score.
- Shows loading, no-face-detected, and error states.
- Includes a collapsible raw/debug output panel.
- Runs model inference in the browser with local model assets.

## Privacy

Webcam frames stay in your browser. The app has no backend, no server-side inference, and no remote expression API calls. Model inference runs client-side through browser JavaScript and TensorFlow.js-compatible browser backends such as WebGL or WASM where supported.

## Quick Start

```sh
npm install
npm run vendor:models
make up
```

The dev server runs on:

```text
http://127.0.0.1:5173/#/
```

## Install Commands

The required detector packages are:

```sh
npm install @vladmandic/face-api
npm install @vladmandic/human
```

The project also uses `gh-pages` for deployment:

```sh
npm install --save-dev gh-pages
```

If dependencies are already installed from `package.json`, one command is enough:

```sh
npm install
```

## Makefile Commands

Start the Vite dev server on port `5173`:

```sh
make up
```

Stop a local dev server on port `5173`:

```sh
make kill
```

Run the smoke test:

```sh
make test
```

There is no separate test framework in this small demo, so `test` runs the production build.

Build the app:

```sh
make build
```

Deploy to GitHub Pages:

```sh
make deploy
```

## npm Scripts

```sh
npm run dev
npm run build
npm run preview
npm run vendor:models
npm run test
npm run deploy
```

## Model Assets

Runtime model URLs are local app assets:

- FaceAPI loads from `/models/face-api/`
  - `tiny_face_detector_model-weights_manifest.json`
  - `tiny_face_detector_model.bin`
  - `face_expression_model-weights_manifest.json`
  - `face_expression_model.bin`
- Human loads from `/models/human/`
  - `blazeface.json`
  - `blazeface.bin`
  - `emotion.json`
  - `emotion.bin`

The files are vendored from installed npm packages into:

- `public/models/face-api`
- `public/models/human`

Refresh local model files after dependency updates:

```sh
npm install
npm run vendor:models
```

CDN-hosted model assets are not used in the final app. If a CDN path is used temporarily while debugging, treat it as non-final and run `npm run vendor:models` before building or deploying.

## GitHub Pages

The Vite `base` is configured as `/` for the custom domain:

```text
https://face-classifier.thefrenchartist.dev/
```

The app uses hash routes so static GitHub Pages hosting can serve every page:

- `/#/` for the demo
- `/#/about` for the about page

The custom domain is stored in `public/CNAME`, and the deploy script also passes:

```sh
gh-pages -d dist --cname face-classifier.thefrenchartist.dev
```

First-time deployment:

1. Run `make deploy`.
2. Open the repository settings on GitHub.
3. Go to Pages.
4. Select the `gh-pages` branch as the Pages source.
5. Confirm the custom domain is `face-classifier.thefrenchartist.dev`.
6. Save the Pages settings.

The deploy script builds `dist` and publishes it with:

```sh
gh-pages -d dist --cname face-classifier.thefrenchartist.dev
```

## Development Notes

- Read `agents.md` before making changes.
- Keep the app browser-only and local-first.
- Use "facial expression detection" rather than "true emotion recognition."
- Avoid duplicate webcam streams when switching libraries.
- Clean up animation frames and media tracks when stopping the camera or unmounting the app.
