<div align="center">

<img src="docs/images/icon.svg" width="88" height="88" alt="">

# Fieldwork

Learn to speak Spanish, French and Russian, ten minutes at a time.

[Open the app](https://fieldwork-pink-alpha.vercel.app) &nbsp;·&nbsp; [How it works](docs/how-it-works.md) &nbsp;·&nbsp; [Run it yourself](#run-it)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screens-dark.png">
  <img src="docs/images/screens-light.png" alt="Three screens from Fieldwork: the lesson path, a new Spanish phrase to say aloud, and the start of a scenario">
</picture>

</div>

## What it does

**Lessons that adjust as you go.** Every answer moves the lesson back, holds it, or moves it ahead. It aims for about 85 percent right.

**Conversations you talk through.** Each scenario gives you a situation and a partner. Answer in your own words, aloud. What counts is being understood.

**Private by default.** No account and no ads. Your progress stays on your device. Download the listening model once and your voice stays there too; otherwise some browsers send speech to their own servers.

**AI only if you want it.** Every lesson works without it. You can connect a model on your own computer, OpenRouter or ChatGPT for open conversation.

The method draws on the published work of the US government's language schools and on learning research. The app's Method page links to the sources. Fieldwork is not affiliated with any government agency.

## Install it

Open [fieldwork-pink-alpha.vercel.app](https://fieldwork-pink-alpha.vercel.app) and follow the steps for your device. It installs from the browser on iPhone, Android, Mac and Windows. To use it offline, download a language's recordings on the You page.

## Run it

```sh
git clone https://github.com/alexdr0/fieldwork.git
cd fieldwork
npm install
npm run dev
```

On localhost the app opens straight away, with no install step. [How it works](docs/how-it-works.md) covers the lesson engine, the course files, the recordings, AI connections and accounts.

## Contribute

No native speaker has reviewed the course yet, so corrections are the most useful thing you can send. [Open an issue](https://github.com/alexdr0/fieldwork/issues) with the phrase and what it should say, or edit the files in `content/`.

## Licence

The code, course text and artwork are under the [MIT Licence](LICENSE). Some parts come with their own terms:

| Part | Source | Terms |
|---|---|---|
| Word frequencies, `src/data/freq.json` | Adapted from [FrequencyWords](https://github.com/hermitdave/FrequencyWords), built on OpenSubtitles | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Recordings, `public/audio2` | Synthetic voices, made with [Supertonic 3](https://github.com/supertone-inc/supertonic) | The model's [OpenRAIL-M](https://huggingface.co/supertone-oss-archive/supertonic-3/blob/main/LICENSE) use restrictions |
| Spanish and French listening model, downloaded at build | [NVIDIA FastConformer](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_multilingual_fastconformer_hybrid_large_pc_blend_eu) | NGC terms of use |
| Russian listening model, downloaded at build | [Vosk small streaming ru](https://huggingface.co/alphacep/vosk-model-small-streaming-ru) | Apache 2.0 |

Read the model terms before you sell anything built on this. Reviews are scheduled by [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
