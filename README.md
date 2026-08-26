# MELMII (МЭЛМИЙ)

An AI assistant for blind and visually impaired users. Point the phone
camera at something and ask, in Mongolian, what's in front of you.

SEE → UNDERSTAND → SPEAK.

This is a functional MVP: a real Expo/React Native app talking to a real
Next.js backend. Vision/OCR/STT fall back to mock providers with zero API
keys; Mongolian text-to-speech works for real out of the box with **no key
at all** (see "Text-to-speech" below). A clean provider abstraction means
real keys can be dropped in later for the others without touching app code.

## Project structure

```
MELMII/
  app/      Expo React Native app (TypeScript) — the mobile client
  server/   Next.js API routes (TypeScript) — the backend
```

## Core flow

There is no menu. The app opens straight into one live screen: camera
running, tap anywhere, ask anything, hear the answer, tap again to ask the
next thing.

```
App opens → camera is already live, welcome spoken
          → tap screen → speak your question → tap again to stop
          → speech-to-text (question) + photo captured together
          → backend /api/analyze → vision AI
          → concise, spatial Mongolian answer
          → text-to-speech → user hears the answer
          → back to "ready" — tap again for the next question
```

A separate, always-present strip at the top of the screen is the one
exception to "no menu": SOS. It doesn't depend on speech recognition, on
purpose — see "Features" below.

## Requirements

- Node.js 18+
- npm
- Expo Go app on a physical phone (easiest way to test camera/mic/TTS), or
  an iOS/Android simulator
- Optional: OpenAI and/or Google Cloud API keys for real AI/STT/TTS/OCR.
  Without them, every endpoint runs on mock data so you can test the full
  UX immediately.

## 1. Run the backend

```bash
cd server
npm install
cp .env.example .env.local   # fill in keys if you have them, or leave blank
npm run dev
```

The API is now at `http://localhost:4000`. Open `http://localhost:4000/api/health`
— it lists which providers are active and **warns you in plain language** if
any are still mocks.

### One key makes the camera actually work: `GEMINI_API_KEY`

Without it, `/api/health` reports `"vision":"mock"` and `"stt":"mock"`, which
means the app **doesn't really look at the camera** — it speaks a fixed
"Энэ бол жишээ горим байна…" example answer and ignores what you asked. That
is the single most common "it runs but doesn't work" cause.

Get one free in about a minute, no credit card:

1. Go to <https://aistudio.google.com/apikey>
2. Sign in with any Google account
3. Click **Create API key**
4. Save it with one command from the project root:
   ```bash
   npm run key -- AQ.Ab8…your-key…
   ```
5. Restart the backend (`npm run server`) and re-check `/api/health` — the
   warnings should be gone and `vision` should read `gemini`

**Use that command rather than editing a file by hand.** The key belongs in
`server/.env.local` and nowhere else. Two easy mistakes it prevents, both of
which look identical from the phone ("Уучлаарай, одоогоор зургийг таньж
чадсангүй"):

- Putting the key in `app/.env` or `.env.example`. The backend never reads
  either, so nothing changes — and `.env.example` is meant to be committed,
  so a key there can end up in git.
- Pasting the key with npm's `--` separator glued to the front
  (`GEMINI_API_KEY=--AQ.…`), which silently makes every request fail auth.
  The script now strips that.

**Note on model choice.** The default is `gemini-3.5-flash-lite`, picked for
*predictable* latency rather than peak capability — a camera that samples
every few seconds needs consistency. Measured on the same image:

| Model | Latency | Notes |
|---|---|---|
| `gemini-3.5-flash-lite` | ~2.3s, steady | No thinking tokens |
| `gemini-3.6-flash` | 0.4s–16s | Sometimes spends the whole token budget thinking and returns no answer |
| `gemini-3.7-flash` | ~18s | Most capable, too slow for continuous watch |

`gemini-2.5-flash` is closed to newly created API keys entirely. Reasoning
models also spend tokens thinking before answering, which is why requests
use a generous `max_tokens` plus `reasoning_effort: "low"` — too small a
limit truncates the JSON reply mid-sentence.

### Spatial detail: direction and distance

Answers are meant to be *navigable*, not just descriptive — "Таны зүүн урд
2 метрт ширээ байна" rather than "Ширээ байна". Two things make that happen,
both in `server/lib/ai/prompts.ts`:

**Direction** uses an eight-point compass (`front`, `front-left`,
`front-right`, `left`, `right`, plus rear points). The diagonals matter: for
someone walking, "зүүн урд" (front-left) is very different guidance from
"зүүн" (directly left). The prompt tells the model to read the frame in
thirds — left third → `left`, between left and centre → `front-left`, and so
on — instead of guessing. Rear directions exist in the type but the prompt
forbids inventing them, since the camera cannot see behind the user.

**Distance** is estimated against known real-world sizes rather than guessed:
a door is ~2m tall, a table ~75cm, a person ~1.7m, a step ~17cm. The model is
told to reason from how much of the frame height an object occupies (full
height ≈ 1–2m away, half ≈ 3–4m, a quarter ≈ 6–8m), to round to whole or half
metres, and — importantly — to return `null` and say "ойрхон"/"холдуу"
instead of inventing a number it isn't sure about.

The response also carries an `objects` array (name + direction + distance,
capped at 8) so a whole room can be described or filtered later. Malformed
entries are dropped rather than trusted: negative/zero/non-numeric distances
become "unknown", direction spellings are normalised (`FRONT_LEFT` →
`front-left`), and nameless entries are discarded — all covered by
`cd server && npm test`.

The prompt also bans every "seeing" verb ("харагдаж байна", "зураг дээр",
…), because the user isn't looking at a screen; the app should sound like
it's describing their actual surroundings.

### How AI calls are kept down

Three layers, cheapest first:

1. **On-device motion gate** (`app/src/services/motionGate.ts`). If the
   accelerometer says the phone hasn't moved, the frame is never captured or
   uploaded — a user holding still costs **zero** API calls. A missing sensor
   counts as "unknown" and still analyses, so a simulator or a phone without
   an accelerometer never goes silent. Unit-tested (`cd app && npm test`)
   precisely because the dangerous failure is skipping too eagerly.
2. **In-flight guard.** While one analysis is running, later ticks return
   immediately rather than queueing duplicate calls for the same scene.
3. **Server-side repeat suppression.** Recently spoken lines go back to the
   model, which replies `shouldSpeak: false` when nothing has changed — so
   even when a call happens, the app stays quiet instead of repeating itself.
   Hazards are exempt and always spoken.

**Why no vector/embedding cache?** It was evaluated and rejected: Gemini's
embedding models (`gemini-embedding-*`) accept **text only** — passing an
image returns `"The text content is empty"`. Image-similarity caching would
need a separate multimodal-embedding service, and that lookup is itself a
network round-trip, so on a cache *miss* it would make things slower, not
faster. The motion gate achieves the same goal (don't re-analyse the same
scene) for zero latency and zero network cost.

### If answers feel slow

Response time is dominated by **image upload**, not by the AI. Measured
end-to-end through the tunnel with the same photo:

| Image sent | Time |
|---|---|
| Full phone resolution (569KB base64) | 44s |
| Downscaled to 1024px (78KB base64) | 2–3s |

The app therefore downscales every frame before sending
(`EXPO_PUBLIC_CAPTURE_WIDTH`, default 1024). If answers are still slow:

1. Lower `EXPO_PUBLIC_CAPTURE_WIDTH` (e.g. 800) and/or
   `EXPO_PUBLIC_CAPTURE_QUALITY` in `app/.env`.
2. Check you're not on the slowest path — a Cloudflare tunnel adds a hop.
   Same-Wi-Fi LAN (`http://<computer-ip>:4000`) is faster when possible.
3. Keep the default model; the reasoning models are slower and less
   predictable (table above).

That one key covers **all three** of vision (describing the camera), speech
recognition (understanding your spoken question), and OCR (reading text).
Note that on Google's free tier, prompts and outputs may be used to improve
their models.

### Backend environment variables (`server/.env.local`)

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | **Recommended.** Free tier. Enables real vision + speech-to-text + OCR from one key (see above) |
| `GEMINI_VISION_MODEL` | Defaults to `gemini-3.6-flash` |
| `AI_PROVIDER` | Force one of `gemini` / `openai` / `anthropic`. Leave blank to auto-pick whichever key is present (Gemini preferred, since it's the free one) |
| `OPENAI_API_KEY` | Paid alternative: OpenAI vision (GPT-4o family) + Whisper speech-to-text |
| `ANTHROPIC_API_KEY` | Paid alternative: Claude vision |
| `GOOGLE_VISION_API_KEY` | Optional dedicated OCR engine; falls back to the vision model above if unset |
| `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` | Optional — switches Mongolian speech synthesis to the officially-supported Azure AI Speech (free up to 500k characters/month). **Not required**: real Mongolian speech already works with no key at all, see below. |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Optional, not required to run the MVP (see Limitations) |

Mongolian text-to-speech is real from the very first run with no key at all
(see next section). Vision/STT/OCR need `GEMINI_API_KEY` to be real rather
than mocks.

### Text-to-speech works with zero setup

`/api/speak` uses Microsoft Edge's free "Read Aloud" voices by default —
the same `mn-MN-YesuiNeural` / `mn-MN-BataaNeural` neural voices Azure sells,
accessed through the open-source [`msedge-tts`](https://www.npmjs.com/package/msedge-tts)
package with no API key or account. This is genuinely functional today (see
`server/lib/ai/ttsProvider.ts` → `EdgeTtsProvider`), not a mock — run
`curl -X POST http://localhost:4000/api/speak -H "Content-Type: application/json" -d '{"text":"Сайн байна уу"}'`
after `npm run dev` and you'll get back real Mongolian audio as base64.

One caveat: it talks to an undocumented Microsoft endpoint that Edge's
browser feature happens to use, not an official public API, so it could
change or get blocked without notice. If that ever happens (or you want a
guaranteed, officially-supported path), set `AZURE_SPEECH_KEY` and
`AZURE_SPEECH_REGION` — the backend automatically switches to Azure's
official API the moment both are set, no code changes needed.

## 2. Run the mobile app

```bash
cd app
npm install
cp .env.example .env
```

Edit `app/.env` and point `EXPO_PUBLIC_API_URL` at your backend:

- Physical device on the same Wi-Fi: `http://<your-computer-LAN-IP>:4000`
  (find it with `ipconfig getifaddr en0`)
- Physical device on a **different** network: see the next section
- iOS simulator: `http://localhost:4000`
- Android emulator: `http://10.0.2.2:4000`

Then:

```bash
npx expo start
```

Scan the QR code with Expo Go (or press `i`/`a` for a simulator).

### Phone on a different network than your computer

`expo start --tunnel` only tunnels **Expo's own JS bundle** — it does *not*
make your backend reachable. If the phone can't reach `EXPO_PUBLIC_API_URL`,
every AI and Mongolian-TTS request fails silently and the app falls back to
the phone's built-in voice, which has no Mongolian and will read the text in
some other language. That symptom ("it runs, but speaks a foreign language")
almost always means this URL is wrong.

Fix: expose the backend with a public URL. From the project root, in three
separate terminals:

```bash
npm run server    # 1. backend on :4000
npm run tunnel    # 2. prints https://<random-words>.trycloudflare.com
npm run app       # 3. Expo, already with --tunnel
```

Copy the `https://….trycloudflare.com` URL from step 2 into `app/.env` as
`EXPO_PUBLIC_API_URL`, then restart Expo clearing its cache so the new env
value is picked up:

```bash
npm run app:clear   # = expo start --tunnel -c
```

Verify it works by opening `https://….trycloudflare.com/api/health` in the
**phone's** browser — you should see `{"ok":true,…}`.

Notes:
- The tunnel URL **changes every time you restart `npm run tunnel`**, so
  update `app/.env` and re-run `npm run app:clear` each time.
- `npm run tunnel` uses `tools/cloudflared`, a binary downloaded once (it's
  gitignored). If it's missing, re-download it:
  ```bash
  mkdir -p tools && curl -L -o /tmp/cf.tgz \
    https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz \
    && tar xzf /tmp/cf.tgz -C tools && chmod +x tools/cloudflared
  ```
  (swap `arm64` for `amd64` on an Intel Mac).

## 3. Build a standalone APK (install by tapping, no dev server needed)

Expo Go is convenient for development, but requires the phone and computer
to be reachable over the network and the dev server to stay running. For a
normal "download and tap to install" experience, build a standalone APK
with [EAS Build](https://docs.expo.dev/build/introduction/):

```bash
cd app
npm install -g eas-cli   # one-time
eas login                # creates/logs into a free Expo account
eas build --platform android --profile preview
```

This queues a cloud build (~10–15 minutes) and gives you a download link for
a `.apk`. Send that link to the phone, open it, allow "install from unknown
sources" if asked, and install — after that it behaves like any other app
icon: tap to open, no computer or dev server required.

The `preview` profile (see `app/eas.json`) builds a standalone release APK
(`distribution: internal`), not a Play Store bundle, so no store listing is
needed to test it on a real device.

## Testing the accessibility flow

The whole point of this app is that it works with almost no visual
interaction — there's no menu to find in the first place:

- **iOS**: Settings → Accessibility → VoiceOver → on. Swipe right/left to
  move between the "ask a question" area and the SOS strip, double-tap to
  activate.
- **Android**: Settings → Accessibility → TalkBack → on. Same swipe/double-tap
  gesture.

The app speaks on its own the moment it opens (what to do, and where SOS
is), so the very first thing a screen-reader or sighted-assistant user
hears already explains the whole app — no reading of button labels
required. Every action after that (recording started/stopped, the AI's
answer, any error) is also spoken automatically.

## Features

There is one screen. No mode buttons — a blind user shouldn't have to find
and choose between several buttons before they can ask a question:

- **Continuous watch** — the camera starts on its own and the app samples a
  frame every ~7s, speaking only what's *new or important*. Recently spoken
  lines are sent back to the model so it stays quiet instead of repeating
  itself, which is also what keeps API usage (and a free Gemini tier)
  viable. Long-press anywhere, or say "зогс", to stop it; long-press again
  to resume.
- **Hazard first** — the model classifies every observation as an event with
  a type and priority. A `hazard` (stairs, a step, an approaching car, a
  drop) is spoken with "Анхаар." in front, interrupts whatever is currently
  being said, is shown on a red high-contrast caption, and is never
  suppressed as a repeat.
- **Ask anything** — tap anywhere and ask out loud ("Миний урд юу байна?",
  "Зүүн талд юу байна?"), tap again to stop. The question and a photo are
  sent together, and an explicit question is never suppressed as a repeat.
- **Voice commands** — spoken instead of hunting for buttons:
  "зогс" (stop talking/watching), "давт" (repeat the last thing),
  "унш" (read the text in front of me), "мөнгө" (identify banknotes and
  total them), "үнэ"/"хугацаа" (product name, price, expiry),
  "энэ юу вэ" (identify one object). Anything unrecognised is passed
  straight to the vision model as a question, so an imperfect Mongolian
  transcript still gets a useful answer.
- **Тусламж (SOS)** — a separate strip fixed at the top of the screen,
  always in the same place, that never depends on speech recognition. Press
  once to arm, press again within a few seconds to confirm. Opens the phone
  dialer to a predefined emergency number and (if available) opens the SMS
  composer prefilled with a help message — optionally including a Google
  Maps link to your current location, only if you've granted location
  permission at that moment. Nothing is dialed or sent silently — the OS's
  own call/SMS confirmation screen is the final step, which is itself fully
  accessible to VoiceOver/TalkBack.

## Architecture notes

### Provider abstractions (the "plug in a real API later" seams)

- `server/lib/ai/visionProvider.ts` — `VisionProvider` interface implemented
  by `MockVisionProvider`, `OpenAIVisionProvider`, `AnthropicVisionProvider`,
  and `GeminiVisionProvider`. Gemini exposes an OpenAI-compatible
  `/chat/completions` endpoint that accepts base64 `image_url` data URIs, so
  `GeminiVisionProvider` just subclasses `OpenAIVisionProvider` with a
  different base URL rather than duplicating request handling.
- `server/lib/ai/sttProvider.ts` — `SttProvider`, implemented by
  `MockSttProvider`, `GeminiSttProvider`, and `OpenAIWhisperProvider`.
  Gemini is natively multimodal, so transcription is a `generateContent`
  call with inline audio — no separate speech API. **Audio format matters
  here**: Gemini accepts wav/mp3/aiff/aac/ogg/flac but *not* m4a/audio-mp4,
  which is why `app/src/services/stt.ts` records AAC on Android and WAV on
  iOS instead of expo-av's default `.m4a` preset. Whisper accepts those two
  formats as well, so the recorder works for either backend provider.
- `server/lib/ai/ttsProvider.ts` — `TtsProvider`, implemented by
  `EdgeTtsProvider` (default, zero-setup, uses Microsoft Edge's free "Read
  Aloud" voices — see "Text-to-speech works with zero setup" above),
  `AzureTtsProvider` (officially-supported alternative, same voices, used
  automatically once `AZURE_SPEECH_KEY`/`AZURE_SPEECH_REGION` are set), and
  `MockTtsProvider` (silent, only via `TTS_PROVIDER=mock`). Both real
  providers use the same Mongolian neural voices — `mn-MN-YesuiNeural`,
  `mn-MN-BataaNeural`; note that **Google Cloud TTS does not support
  Mongolian at all**, which is why it isn't one of the options.
  **To add another Mongolian TTS vendor**: write a class implementing
  `TtsProvider`, add one branch to `getTtsProvider()`. No other file needs
  to change.
- `server/lib/ai/ocrProvider.ts` — `OcrProvider`, implemented by
  `MockOcrProvider`, `GoogleVisionOcrProvider` (dedicated OCR), and
  `VisionLlmOcrProvider` (falls back to asking the vision LLM to read text).
- `app/src/services/tts.ts` — client-side speech: tries the backend's
  `/api/speak` first (better Mongolian voice quality when configured), and
  always falls back to the on-device TTS engine (`expo-speech`), so the app
  keeps talking even fully offline.

All providers pick themselves automatically based on which env vars are
set — nothing to configure in code for the common case.

### API

- `POST /api/analyze` — `{ image, question?, mode: "scene"|"object"|"text" }` → `{ answer, confidence }`.
  The app always sends `mode: "scene"` with the user's actual spoken
  question — the vision model answers whatever was asked (description,
  object ID, or reading text) without the client needing to pick a mode.
- `POST /api/ocr` — `{ image }` → `{ answer, confidence }`. Not currently
  called by the app (folded into `/api/analyze` above), but kept as a
  dedicated endpoint for a client that wants OCR without a spoken question.
- `POST /api/transcribe` — `{ audio, mimeType, language? }` → `{ text }`
- `POST /api/speak` — `{ text, language? }` → `{ audioBase64, mimeType }` (`audioBase64` is `null` when no remote TTS is configured — client falls back to on-device speech)

### Error handling

Every failure path speaks a Mongolian message — the user is never left
without feedback:

- Camera permission denied → "Камер ашиглах зөвшөөрөл шаардлагатай байна."
- Microphone permission denied → "Микрофон ашиглах зөвшөөрөл шаардлагатай байна."
- No internet → "Интернет холболт байхгүй байна."
- AI/server failure → "Уучлаарай, одоогоор зургийг таньж чадсангүй. Дахин оролдоно уу."

## Status against the product blueprint

Checked against *"Монгол AI Харааны Туслах — Product & Technical Blueprint"*
(§7 lists the intended MVP scope).

| Blueprint MVP item | Status |
|---|---|
| Camera auto-start (§2) | ✅ Done |
| Continuous frame sampling (§4) | ✅ Done — interval sampling + repeat suppression, not per-frame streaming |
| Object / scene recognition (§3.1, §3.3) | ✅ Done |
| Mongolian voice output (§3.2) | ✅ Done — real `mn-MN` neural voice, no key needed |
| Basic OCR (§3.4) | ✅ Done — "унш" voice command, or ask about text |
| Basic money recognition (§3.5) | ✅ Done — "мөнгө" voice command (**accuracy unvalidated**, see below) |
| Hazard alert prototype (§3.7, §12) | ✅ Done — event priority, "Анхаар." prefix, interrupts speech, never suppressed |
| Voice commands "юу байна / уншаад өг / зогс" (§3.8) | ✅ Done, plus "давт", "мөнгө", "үнэ" |
| AI event model: type/priority/direction/distance/confidence/cooldown (§6) | ✅ Done |
| Product mode (§3.6) | ✅ Done — "үнэ"/"хугацаа" voice command |
| Onboarding + accessibility settings (§7) | ❌ Not built — the app speaks its own instructions on launch instead |
| Feedback "зөв/буруу" (§7) | ❌ Not built |
| On-device detection layer (§4A) | ❌ Not built — see below |
| Human volunteer help (§3.9) | ⏭️ Blueprint defers this past MVP |
| Auth, subscriptions, usage limits (§13, §16) | ⏭️ Blueprint defers this past MVP |

Two gaps worth knowing about before real-user testing:

- **No on-device detection layer.** The blueprint's §4A calls for on-device
  object detection and motion/change filtering so the cloud is only called
  when something actually changed. This build approximates that with fixed
  interval sampling plus server-side repeat suppression, which achieves the
  same *user-facing* behaviour (it doesn't repeat itself) but not the same
  cost and latency profile. Adding a real on-device model is the single
  biggest remaining piece of §4.
- **Money and hazard accuracy are unvalidated.** Both are implemented as
  prompt-level behaviour against a general vision model, with no Mongolian
  banknote training/benchmark (§9) and no hazard recall testing (§18). The
  blueprint is explicit that these need real accuracy benchmarks and
  visually-impaired user testing (§19) before they're trusted; treat them as
  prototypes. The money prompt is deliberately written to lower confidence
  and ask for another look rather than guess, since a wrong banknote reading
  costs the user money.

## MVP limitations (intentional)

Per the product scope, this MVP does **not** include: login/auth, user
profiles, subscriptions/payments, chat history, social features, in-app
settings screens, or map/navigation UI. The SOS contact number and message
are configured via `app/.env` (`EXPO_PUBLIC_SOS_PHONE_NUMBER`,
`EXPO_PUBLIC_SOS_SMS_MESSAGE`) rather than an in-app settings screen.

Supabase is wired up (`server/lib/supabaseClient.ts`, `server/supabase/schema.sql`)
but not required to run the app — it's a seam for future, non-MVP features
(e.g. an editable SOS contact) rather than something the current flows
depend on.

## Security notes

- `npm audit` on `app/` reports vulnerabilities that live entirely in Expo's
  CLI/build tooling (postcss, tar, cacache, uuid — used by `expo`/`eas`
  commands on your dev machine), not in code that ships inside the app
  bundle running on a phone. Fixing them requires jumping to Expo SDK 57,
  a large breaking upgrade outside this MVP's scope — flagging here rather
  than silently forcing that jump.
- The backend was pinned to `next@14.2.35`, the latest patched Next.js 14.2.x
  release, to close a known CVE present in earlier 14.2.x versions.

## Known constraints to be aware of

- The app targets **Expo SDK 54** (React Native 0.81, React 19) — this
  matches what the current Expo Go app on the App Store/Play Store expects.
  If Expo Go ever reports an SDK mismatch again, that means Expo Go itself
  has moved to a newer SDK; re-run `npx expo install expo@<new-version>`
  followed by `npx expo install --fix` in `app/` to catch up, then
  `npx expo-doctor` to verify.
- `expo-av` (used for recording the voice question and playing remote TTS
  audio) is deprecated as of SDK 53 and still works in SDK 54, but is
  removed in SDK 55 in favor of `expo-audio`/`expo-video`. Only
  `app/src/services/stt.ts` and `app/src/services/tts.ts` touch `expo-av`,
  so migrating later is a two-file change.

- On-device TTS (`expo-speech`) generally has **no** Mongolian voice
  installed on either iOS or Android, so it silently falls back to a
  different-language voice — this is exactly why the app tries the
  backend's real Mongolian voice (`/api/speak`, see above) first and only
  falls back to on-device speech if that request fails.
- Mongolian speech recognition is the weakest link of the three AI pieces.
  Gemini (the default) is untested by us for Mongolian transcription
  accuracy specifically; OpenAI Whisper's Mongolian accuracy is known to be
  limited. Azure AI Speech's Speech-to-Text supports `mn-MN` natively and
  has a free tier, and the app now records in WAV (iOS) / AAC (Android)
  which is closer to what Azure's REST API wants (16kHz WAV/PCM or
  OGG/Opus), so adding an `AzureSttProvider` to
  `server/lib/ai/sttProvider.ts` is a contained change if transcription
  quality turns out to be the bottleneck in real use.
- Voice recording currently uses a manual tap-to-start/tap-to-stop (or a
  12-second auto-stop) rather than silence detection.
