/* Puts the speech recognisers in public/ears. They are too big for the repository, so each build takes them from the sherpa-onnx releases and checks them. */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
const FROM = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/', OUT = 'public/ears', KEEP = 'node_modules/.cache/ears', PART = 24e6
const SETS = {
  euro: { dir: 'sherpa-onnx-nemo-fast-conformer-ctc-en-de-es-fr-14288-int8', files: { 'model.int8.onnx': ['model', '85451f03e004d607f86f4d6291ca55a8ca984d7e32dedc828cebe7fe61447511'], 'tokens.txt': ['tokens', '29effa220ddd8fcae96d2d6c78c2e24de4cd9dfaa4ceb86d54dc3d22259c1f93'] } },
  ru: { dir: 'sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16', files: { 'encoder.int8.onnx': ['encoder', 'e0db705e94ec35d803b1df4f40cda23d064e1142977c80ab288430b109777a9d'], 'decoder.onnx': ['decoder', '89b3088a9e20e1ef7f2e85ce1a3478afe6a9c4ac57369cabcc4beb8e95328ea0'], 'joiner.int8.onnx': ['joiner', 'b55784b071ab7512eab4c7c44e4f5478284ef33c83562cc6a249b972515a31e5'], 'tokens.txt': ['tokens', '93bbbc0bae6b78c0bbb743d4aa9fded3bb5ff3aac5f0200e3a769a5a05e0fdf6'] } },
}
const sha = b => createHash('sha256').update(b).digest('hex'), list = {}
for (const [name, { dir, files }] of Object.entries(SETS)) {
  if (!Object.entries(files).every(([f]) => existsSync(`${KEEP}/${dir}/${f}`))) { mkdirSync(KEEP, { recursive: true }); const t = `${KEEP}/${name}.tar.bz2`; execFileSync('curl', ['-fsSL', '--retry', '4', '-o', t, `${FROM}${dir}.tar.bz2`], { stdio: 'inherit' }); execFileSync('tar', ['xjf', t, '-C', KEEP]); rmSync(t) }
  rmSync(`${OUT}/${name}`, { recursive: true, force: true }); mkdirSync(`${OUT}/${name}`, { recursive: true }); list[name] = []
  for (const [f, [as, want]] of Object.entries(files)) {
    const b = readFileSync(`${KEEP}/${dir}/${f}`); if (sha(b) !== want) throw new Error(`${dir}/${f} is not the file this was tested with`)
    const parts = Math.ceil(b.length / PART); for (let i = 0; i < parts; i++) writeFileSync(`${OUT}/${name}/${as}.${i}.bin`, b.subarray(i * PART, (i + 1) * PART))
    list[name].push({ as, size: b.length, parts })
  }
}
writeFileSync(`${OUT}/list.json`, JSON.stringify(list)); console.log('speech recognisers ready', Object.entries(list).map(([k, v]) => `${k} ${Math.round(v.reduce((a, x) => a + x.size, 0) / 1e6)} MB`).join(', '))
