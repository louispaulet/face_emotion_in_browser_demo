import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const BASE_URL = import.meta.env.BASE_URL;
const INFERENCE_INTERVAL_MS = 400;
const CAMERA_TIMEOUT_MS = 10000;

const initialResult = {
  status: 'idle',
  topExpression: null,
  confidence: null,
  raw: null,
  message: 'Start the camera to begin local facial expression detection.',
};

const routes = {
  home: '#/',
  about: '#/about',
};

const humanConfig = {
  backend: 'webgl',
  modelBasePath: `${BASE_URL}models/human/`,
  debug: false,
  warmup: 'none',
  async: true,
  filter: { enabled: false },
  face: {
    enabled: true,
    detector: {
      enabled: true,
      modelPath: 'blazeface.json',
      maxDetected: 1,
      minConfidence: 0.2,
      rotation: false,
      return: false,
    },
    mesh: { enabled: false },
    emotion: {
      enabled: true,
      modelPath: 'emotion.json',
      minConfidence: 0.1,
      skipFrames: 0,
      skipTime: 0,
    },
    iris: { enabled: false },
    description: { enabled: false },
    antispoof: { enabled: false },
    liveness: { enabled: false },
    gear: { enabled: false },
    attention: { enabled: false },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: false },
  segmentation: { enabled: false },
};

function modelBase(path) {
  return `${BASE_URL}models/${path}/`;
}

function pickTopExpression(scores) {
  if (!scores || scores.length === 0) return null;

  if (Array.isArray(scores)) {
    return scores.reduce((best, item) => {
      if (!best || item.score > best.confidence) {
        return { expression: item.emotion, confidence: item.score };
      }
      return best;
    }, null);
  }

  return Object.entries(scores).reduce((best, [expression, confidence]) => {
    if (!best || confidence > best.confidence) return { expression, confidence };
    return best;
  }, null);
}

function confidenceText(value) {
  if (typeof value !== 'number') return 'n/a';
  return `${Math.round(value * 100)}%`;
}

function getRouteFromHash() {
  return window.location.hash === routes.about ? 'about' : 'home';
}

function NavLink({ href, active, children }) {
  return (
    <a
      href={href}
      className={`rounded px-3 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 ${
        active
          ? 'bg-zinc-950 text-white'
          : 'border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100'
      }`}
    >
      {children}
    </a>
  );
}

function friendlyCameraError(error) {
  if (error?.name === 'TimeoutError') {
    return 'Camera access did not complete. Check browser permissions or camera availability and try again.';
  }
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return 'Camera permission was denied. Allow camera access and try again.';
  }
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') {
    return 'No usable camera was found on this device.';
  }
  return error?.message || 'Could not start the camera.';
}

async function requestCameraStream(constraints) {
  let timeoutId;
  let timedOut = false;

  const mediaPromise = navigator.mediaDevices
    .getUserMedia(constraints)
    .then((stream) => {
      if (timedOut) {
        stream.getTracks().forEach((track) => track.stop());
        throw new DOMException('Camera request timed out.', 'TimeoutError');
      }
      return stream;
    });

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => {
      timedOut = true;
      reject(new DOMException('Camera request timed out.', 'TimeoutError'));
    }, CAMERA_TIMEOUT_MS);
  });

  try {
    return await Promise.race([mediaPromise, timeoutPromise]);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export default function App() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastInferenceRef = useRef(0);
  const inFlightRef = useRef(false);
  const runIdRef = useRef(0);
  const detectorsRef = useRef({});

  const [library, setLibrary] = useState('faceapi');
  const [cameraActive, setCameraActive] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [result, setResult] = useState(initialResult);
  const [route, setRoute] = useState(getRouteFromHash);

  const selectedLibraryName = library === 'faceapi' ? 'FaceAPI' : 'Human';

  useEffect(() => {
    const handleHashChange = () => setRoute(getRouteFromHash());
    window.addEventListener('hashchange', handleHashChange);

    if (!window.location.hash) {
      window.history.replaceState(null, '', routes.home);
    }

    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const stopCamera = useCallback(() => {
    runIdRef.current += 1;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    inFlightRef.current = false;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
    setResult(initialResult);
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setResult({
        status: 'error',
        topExpression: null,
        confidence: null,
        raw: null,
        message: 'This browser does not support webcam access with getUserMedia.',
      });
      return;
    }

    try {
      setResult({
        status: 'loading',
        topExpression: null,
        confidence: null,
        raw: null,
        message: 'Starting camera...',
      });

      const stream = await requestCameraStream({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraActive(true);
    } catch (error) {
      setResult({
        status: 'error',
        topExpression: null,
        confidence: null,
        raw: null,
        message: friendlyCameraError(error),
      });
    }
  }, []);

  const loadFaceApi = useCallback(async () => {
    if (!detectorsRef.current.faceapi) {
      const faceapi = await import('@vladmandic/face-api');
      const path = modelBase('face-api');
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(path),
        faceapi.nets.faceExpressionNet.loadFromUri(path),
      ]);
      detectorsRef.current.faceapi = {
        faceapi,
        options: new faceapi.TinyFaceDetectorOptions({
          inputSize: 224,
          scoreThreshold: 0.5,
        }),
        modelPath: path,
      };
    }
    return detectorsRef.current.faceapi;
  }, []);

  const loadHuman = useCallback(async () => {
    if (!detectorsRef.current.human) {
      const { default: Human } = await import('@vladmandic/human');
      const human = new Human(humanConfig);
      await human.load();
      detectorsRef.current.human = {
        human,
        modelPath: humanConfig.modelBasePath,
      };
    }
    return detectorsRef.current.human;
  }, []);

  const detectFaceApi = useCallback(
    async (video) => {
      const detector = await loadFaceApi();
      const detection = await detector.faceapi
        .detectSingleFace(video, detector.options)
        .withFaceExpressions();
      const top = pickTopExpression(detection?.expressions);

      return {
        status: top ? 'detected' : 'no-face',
        topExpression: top?.expression || null,
        confidence: top?.confidence ?? null,
        message: top
          ? 'Facial expression detected locally with FaceAPI.'
          : 'No face detected.',
        raw: {
          library: 'FaceAPI',
          modelPath: detector.modelPath,
          detection: detection
            ? {
                score: detection.detection?.score,
                box: detection.detection?.box,
                expressions: detection.expressions,
              }
            : null,
        },
      };
    },
    [loadFaceApi],
  );

  const detectHuman = useCallback(
    async (video) => {
      const detector = await loadHuman();
      const detection = await detector.human.detect(video);
      const face = detection.face?.[0];
      const top = pickTopExpression(face?.emotion);

      return {
        status: top ? 'detected' : 'no-face',
        topExpression: top?.expression || null,
        confidence: top?.confidence ?? null,
        message: top
          ? 'Facial expression detected locally with Human.'
          : 'No face detected.',
        raw: {
          library: 'Human',
          modelPath: detector.modelPath,
          result: {
            error: detection.error,
            faceCount: detection.face?.length || 0,
            performance: detection.performance,
            face: face
              ? {
                  score: face.score,
                  boxScore: face.boxScore,
                  box: face.box,
                  emotion: face.emotion,
                }
              : null,
          },
        },
      };
    },
    [loadHuman],
  );

  useEffect(() => {
    if (!cameraActive) return undefined;

    const runId = ++runIdRef.current;
    const video = videoRef.current;
    const detect = library === 'faceapi' ? detectFaceApi : detectHuman;

    setResult({
      status: 'loading',
      topExpression: null,
      confidence: null,
      raw: null,
      message: `Loading ${selectedLibraryName} models from local files...`,
    });

    const loop = async (timestamp) => {
      if (runId !== runIdRef.current) return;

      const hasFrame = video?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      const shouldRun =
        hasFrame &&
        !inFlightRef.current &&
        timestamp - lastInferenceRef.current >= INFERENCE_INTERVAL_MS;

      if (shouldRun) {
        inFlightRef.current = true;
        lastInferenceRef.current = timestamp;

        try {
          const nextResult = await detect(video);
          if (runId === runIdRef.current) setResult(nextResult);
        } catch (error) {
          if (runId === runIdRef.current) {
            setResult({
              status: 'error',
              topExpression: null,
              confidence: null,
              raw: {
                library: selectedLibraryName,
                error: error?.stack || error?.message || String(error),
              },
              message:
                error?.message ||
                `${selectedLibraryName} could not load or run in this browser.`,
            });
          }
        } finally {
          inFlightRef.current = false;
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      runIdRef.current += 1;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      inFlightRef.current = false;
    };
  }, [cameraActive, detectFaceApi, detectHuman, library, selectedLibraryName]);

  useEffect(() => stopCamera, [stopCamera]);

  const statusTone = useMemo(() => {
    if (result.status === 'error') return 'border-red-300 bg-red-50 text-red-900';
    if (result.status === 'detected') return 'border-emerald-300 bg-emerald-50 text-emerald-950';
    if (result.status === 'loading') return 'border-amber-300 bg-amber-50 text-amber-950';
    return 'border-zinc-300 bg-white text-zinc-900';
  }, [result.status]);

  const renderHeader = () => (
    <header className="flex flex-col gap-4">
      <nav className="flex items-center gap-2" aria-label="Primary navigation">
        <NavLink href={routes.home} active={route === 'home'}>
          Demo
        </NavLink>
        <NavLink href={routes.about} active={route === 'about'}>
          About
        </NavLink>
      </nav>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-wide text-teal-700">
          Local browser-only demo
        </p>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-normal text-zinc-950 sm:text-4xl">
              Facial Expression Detection
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-700">
              Compare FaceAPI and Human using webcam frames that stay in your
              browser.
            </p>
          </div>
          <div className="rounded border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-700">
            This detects facial expressions, not actual emotions.
          </div>
        </div>
      </div>
    </header>
  );

  const renderAboutPage = () => (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <div className="rounded border border-zinc-300 bg-white p-5">
        <h2 className="text-xl font-semibold text-zinc-950">About this demo</h2>
        <p className="mt-3 text-sm leading-6 text-zinc-700">
          This project is a compact browser demo for facial expression
          detection. It compares two client-side libraries, FaceAPI and Human,
          while keeping camera frames and model inference on the device.
        </p>
        <p className="mt-3 text-sm leading-6 text-zinc-700">
          The labels and confidence scores are model outputs for visible facial
          expressions. They are not proof of a person&apos;s inner state, intent,
          or actual emotion.
        </p>
      </div>

      <div className="grid gap-3 text-sm leading-6 text-zinc-700 sm:grid-cols-2">
        <section className="rounded border border-zinc-300 bg-white p-4">
          <h3 className="font-semibold text-zinc-950">Privacy</h3>
          <p className="mt-2">
            Webcam frames stay in the browser. There is no backend, no
            server-side inference, and no remote expression API.
          </p>
        </section>
        <section className="rounded border border-zinc-300 bg-white p-4">
          <h3 className="font-semibold text-zinc-950">Model assets</h3>
          <p className="mt-2">
            Runtime models are vendored under <code>public/models</code> and
            served as local static assets by Vite and GitHub Pages.
          </p>
        </section>
        <section className="rounded border border-zinc-300 bg-white p-4">
          <h3 className="font-semibold text-zinc-950">Navigation</h3>
          <p className="mt-2">
            The app uses hash routes, so the demo and about page work on static
            hosting without rewrite rules.
          </p>
        </section>
        <section className="rounded border border-zinc-300 bg-white p-4">
          <h3 className="font-semibold text-zinc-950">Deployment</h3>
          <p className="mt-2">
            GitHub Pages serves the app at the custom domain configured by the
            generated CNAME file.
          </p>
        </section>
      </div>
    </section>
  );

  return (
    <main className="min-h-screen bg-[#f7f7f4] px-4 py-6 text-zinc-950 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        {renderHeader()}

        {route === 'about' ? (
          renderAboutPage()
        ) : (
          <>
            <section className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
              <div className="overflow-hidden rounded border border-zinc-300 bg-zinc-950">
                <div className="aspect-video w-full">
                  <video
                    ref={videoRef}
                    className="h-full w-full bg-zinc-950 object-cover"
                    muted
                    playsInline
                    autoPlay
                  />
                </div>
              </div>

              <aside className="flex flex-col gap-4">
                <div className="rounded border border-zinc-300 bg-white p-4">
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto] lg:grid-cols-1">
                    <label className="flex flex-col gap-2 text-sm font-medium text-zinc-800">
                      Library
                      <select
                        value={library}
                        onChange={(event) => setLibrary(event.target.value)}
                        className="rounded border border-zinc-300 bg-white px-3 py-2 text-zinc-950 outline-none ring-teal-500 focus:ring-2"
                      >
                        <option value="faceapi">FaceAPI</option>
                        <option value="human">Human</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={cameraActive ? stopCamera : startCamera}
                      className="rounded bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2"
                    >
                      {cameraActive ? 'Stop camera' : 'Start camera'}
                    </button>
                  </div>
                </div>

                <section className={`rounded border p-4 ${statusTone}`}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-base font-semibold">Live output</h2>
                    <span className="rounded border border-current px-2 py-1 text-xs uppercase">
                      {result.status}
                    </span>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-xs uppercase text-current/70">
                        Top expression
                      </dt>
                      <dd className="mt-1 text-xl font-semibold">
                        {result.topExpression || 'None'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase text-current/70">
                        Confidence
                      </dt>
                      <dd className="mt-1 text-xl font-semibold">
                        {confidenceText(result.confidence)}
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-4 text-sm leading-6">{result.message}</p>
                </section>

                <section className="rounded border border-zinc-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setIsDebugOpen((open) => !open)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-zinc-950"
                  >
                    Raw debug output
                    <span className="text-xs text-zinc-500">
                      {isDebugOpen ? 'Hide' : 'Show'}
                    </span>
                  </button>
                  {isDebugOpen ? (
                    <pre className="max-h-72 overflow-auto border-t border-zinc-200 bg-zinc-50 p-4 text-xs leading-5 text-zinc-800">
                      {JSON.stringify(result.raw || {}, null, 2)}
                    </pre>
                  ) : null}
                </section>
              </aside>
            </section>

            <section className="grid gap-3 text-sm leading-6 text-zinc-700 md:grid-cols-3">
              <p className="rounded border border-zinc-300 bg-white p-4">
                Webcam frames are processed in the browser with JavaScript and
                TensorFlow.js-compatible backends. No backend or cloud
                expression API is used.
              </p>
              <p className="rounded border border-zinc-300 bg-white p-4">
                FaceAPI models load from <code>public/models/face-api</code>.
                Human models load from <code>public/models/human</code>.
              </p>
              <p className="rounded border border-zinc-300 bg-white p-4">
                The detector runs at a controlled cadence so webcam inference
                does not run more often than needed.
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
