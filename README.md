# Fieldwork

A website that trains you to speak and understand Spanish, French and Russian. It works without AI or an account, offline, and as a Home Screen app on iPhone. In a browser it shows only how to install it (`src/gate.tsx`); `src/carry.ts` takes progress from the browser into the app. Copies served from localhost open directly.

Every lesson is ten minutes. A unit is six lessons, and each is cut to the learner: more recall when phrases slip, more new material when they don't, extra minutes for weak sounds and slow patterns (`src/lessons.ts`). A placement quiz picks the starting unit, and the Pace page compares lessons done with the plan. The Method page in the app says where each part comes from, with links to the studies.

## Run it

```
npm install
npm run dev        # develop
npm run build      # type check and build to dist/
npm test           # unit tests, then the local server against a stand-in for OpenAI
npm run preview    # serve dist/, then `node e2e.mjs` walks every station in Chrome
```

It is a static site. Progress is kept in the browser's localStorage, and the You page can export and import it.

Rewards (`src/game.tsx`) use a casino's pacing without its tricks: nothing can be lost or bought, the odds are shown, and the reels never stage a near miss.

## How a lesson works

`src/engine.ts` picks every exercise while the lesson runs. A phrase climbs from picking it out, to building it, to saying it, and each answer moves it up or down. All answers together move the lesson between three zones: back (older and easier, nothing new), hold, and ahead. It aims for about 85 percent right. At the end the plan repeats the lesson, moves on, or skips one (`complete` in `src/lessons.ts`). `src/engine.test.ts` runs it against simulated learners.

`src/play.tsx` draws the exercises, `src/path.tsx` the lesson path, `src/guide.tsx` the character, `src/native.tsx` the sheets and theming. `node scripts/launch.mjs` redraws the iPhone launch screens.

## AI, if you want it

Lessons never need it. Live conversation and the Why? button can use:

- On this device: an open model in the page (WebGPU, one download). Chrome's built-in model on computers, for Spanish and French.
- OpenRouter: free online models, signed in from the page. The key is dropped when the app closes.
- Codex, Apple's model (`fm serve`, macOS 27), Ollama or LM Studio on a Mac: run `npm run helper`, then press Connect this computer in the app installed from Chrome or Edge. Codex runs read-only and every command it asks for is refused. Safari doesn't let a website reach the helper; use `npm run local` there.

### ChatGPT

- On the hosted site, Live opens ChatGPT with a briefing for the current unit. You paste the corrections back and they become review cards.
- `npm run local` serves the app on your own computer at http://127.0.0.1:1455 and adds chat inside the app on your ChatGPT plan. OpenAI offers plan sign-in only to open-source and locally run apps; a hosted site has to [apply](https://openai.com/form/sign-in-with-chatgpt-interest/). The sign-in is kept in `~/.fieldwork/chatgpt.json`, readable only by you. It has been tested against a stand-in, not a real account.

## Accounts and friends

The code is in `src/cloud.ts`, `src/account.tsx`, `src/merge.ts` and `supabase/`. It stays hidden until the build has `VITE_CLOUD_URL` and `VITE_CLOUD_KEY` (a Supabase project's address and publishable key). To set a project up: apply the migration, deploy the `account` and `push` functions with JWT checks off (each checks its caller itself), then run `supabase/cron.sql`.

Accounts are a username, a password and a recovery code, with no email. Tables are closed to clients; everything goes through the functions in the migration. Friends see a username, language, unit, streak and lessons this week.

```
supabase/test.sh        # server rules against a throwaway Postgres 16
supabase/test.sh e2e    # the same in Chrome; serve a build made with VITE_CLOUD_URL=http://127.0.0.1:54396 on port 4174
```

## Change the course

Edit `content/uNN-NN.txt` and `content/ears.json`, then:

```
npm run content                                    # checks the text, writes src/data/course.json
python scripts/make_audio.py MODELS_DIR            # records only the missing clips
```

`MODELS_DIR` holds two unpacked sherpa-onnx releases, named at the top of `make_audio.py`: the voices and a speech recogniser. Every clip is transcribed and scored against its text, and retaken up to six times if it doesn't match. Scores go to `scripts/audio-check.N.tsv`. Russian is written with stress marks, and the voice follows them. Browsers keep clips for a year, so raise the number in `audio2` wherever `src/audio.ts` lists it when you remake a clip that has already shipped.

## Scenarios and listening

`content/scenes-*.txt` holds one scenario per unit: `P` lines are the partner, `A` lines are the replies the learner can give, each with other wordings that also count. `src/scenes.ts` decides whether a reply came across by weighing its rarer words. Getting through with at most one line shown passes the unit.

Safari gives Home Screen apps no speech recognition, so the app runs its own in `src/ears` (ONNX Runtime in a worker). The model is downloaded once per language family, from `/ears`. `scripts/fetch-ears.mjs` fetches it from the sherpa-onnx releases at build time, checks its hash and splits it into parts; `public/ears` is not in git. No sound leaves the device.

`content/draft/` holds units that are written but not recorded yet. The builder ignores them.

From unit 13 on, only phrases are recorded in both voices, to keep the download small. `solo()` in `src/course.ts` and `scripts/make_audio.py` must agree on the rest.

All colours, key shading and type are at the top of `src/style.css`.

## Credits

Voices are synthetic, made with [Supertonic 3](https://github.com/supertone-inc/supertonic) (code MIT, model OpenRAIL-M: read its use terms before selling this). Word frequencies come from OpenSubtitles through [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0). Speech recognition: NVIDIA's multilingual FastConformer (en, de, es, fr), published under the [NGC terms of use](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_multilingual_fastconformer_hybrid_large_pc_blend_eu), so check them before selling this; and [Vosk small streaming ru](https://huggingface.co/alphacep/vosk-model-small-streaming-ru) (Apache 2.0). Scheduling is [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
