import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { euro, ru, tokens, type Net, type Pack } from './core'
import state from './ru-state.json'
import { STORE, type List } from './files'
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { wasm }
const T: any = (t: any, d: any, s: any) => new ort.Tensor(t, d, s), BLOCK: Record<string, number> = { de: 256, es: 512, fr: 768 }
const kit = new Map<Pack, Promise<{ tok: string[]; net: Record<string, Net> }>>()
async function load(p: Pack) {
  const c = await caches.open(STORE), at = async (u: string) => { const r = await c.match(u); if (!r) throw new Error('missing'); return r }
  const list: List = await (await at('/ears/list.json')).json(), net: Record<string, Net> = {}; let tok: string[] = []
  for (const f of list[p]) {
    const b = new Uint8Array(f.size); let n = 0
    for (let i = 0; i < f.parts; i++) { const x = new Uint8Array(await (await at(`/ears/${p}/${f.as}.${i}.bin`)).arrayBuffer()); b.set(x, n); n += x.length }
    if (f.as === 'tokens') tok = tokens(new TextDecoder().decode(b)); else net[f.as] = (await ort.InferenceSession.create(b)) as unknown as Net
  }
  return { tok, net }
}
const get = (p: Pack) => { let k = kit.get(p); if (!k) { k = load(p); kit.set(p, k); k.catch(() => kit.delete(p)) } return k }
onmessage = async (e: MessageEvent<{ id: number; l: string; a?: Float32Array; wants?: string[] }>) => {
  const { id, l, a, wants } = e.data, p: Pack = l === 'ru' ? 'ru' : 'euro'
  try {
    const { tok, net } = await get(p)
    const text = !a ? '' : p === 'ru' ? await ru(net.encoder, net.decoder, net.joiner, tok, a, T, state as unknown as Record<string, number[]>) : await euro(net.model, tok, a, BLOCK[l], T, wants)
    postMessage({ id, text })
  } catch (x: any) { postMessage({ id, err: String(x?.message ?? x) }) }
}
