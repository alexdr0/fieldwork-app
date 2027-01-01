# Fieldwork

A website that trains you to speak and understand Spanish, French and Russian. It works without AI or an account, offline, and as a Home Screen app on iPhone.

Each session is set by time. It runs spaced recall, new phrases, ear training, drills, a role-play mission, timed speaking and a story, in that order of need. The Method page in the app says where each part comes from, with links to the studies.

## Run it

```
npm install
npm run dev        # develop
npm run build      # type check and build to dist/
npm test           # unit tests, then the local server against a stand-in for OpenAI
npm run preview    # serve dist/, then `node e2e.mjs` walks every station in Chrome
```

It is a static site. Progress is kept in the browser's localStorage; Settings can export and import it.

## ChatGPT

- On the hosted site, Live opens ChatGPT with a briefing for the current unit. You paste the corrections back and they become review cards.
- `npm run local` serves the app on your own computer at http://127.0.0.1:1455 and adds chat inside the app on your ChatGPT plan. OpenAI offers plan sign-in only to open-source and locally run apps; a hosted site has to [apply](https://openai.com/form/sign-in-with-chatgpt-interest/). The sign-in is kept in `~/.fieldwork/chatgpt.json`, readable only by you. It has been tested against a stand-in, not a real account.

## Change the course

Edit `content/uNN-NN.txt` and `content/ears.json`, then:

```
npm run content                                    # checks the text, writes src/data/course.json
python scripts/make_audio.py MODELS_DIR            # records only the missing clips
```

`MODELS_DIR` holds the unpacked `vits-piper-*` folders from the sherpa-onnx releases. Russian is written with stress marks. The voice engine gets some stresses wrong; `FIX` in `make_audio.py` corrects them.

All colours, key shading and type are at the top of `src/style.css`.

## Credits

Voices are synthetic, made with [Piper](https://github.com/rhasspy/piper): Sharvard (CC BY 3.0), DaveFX (CC0), Ald (Unlicense), Daniela (CC BY-SA 4.0), SIWIS (CC BY 4.0), UPMC (CC BY-SA 4.0), Denis and Dmitri (CC0), and Irina, whose licence is not stated. Check that one before selling this. Word frequencies come from OpenSubtitles through [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0). Scheduling is [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
