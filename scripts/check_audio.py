"""Listen to every clip again, and retake the ones that don't sound like their text, trying other voices of the same sex.
Usage: python check_audio.py MODELS_DIR [shard n_shards]. Results go to scripts/audio-recheck.N.tsv, and a second run skips what is there."""
import sys,os,subprocess,numpy as np,librosa
import make_audio as m
m.so,m.T=m.load(); import judge
out=f'{m.R}/scripts/audio-recheck.{m.sh}.tsv'
done={tuple(x.split('\t')[1:4]) for x in open(out,encoding='utf8')} if os.path.exists(out) else set(); log=open(out,'a',encoding='utf8')
for i,(l,vi,t,rival) in enumerate(m.jobs()):
    f=f'{m.R}/public/audio2/{l}/{m.key(t)}-{vi}.mp3'
    if i%m.ns!=m.sh or (l,str(vi),t) in done or not os.path.exists(f): continue
    a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ar','16000','-ac','1','-'],capture_output=True).stdout,np.float32)
    s,h=judge.agree(a,l,t,rival); first=s; best=None; own=m.VOICES[l][vi]; k=0
    if s<m.GOOD:
        sex=range(5) if own<5 else range(5,10); others=[v for v in sex if v!=own] if vi<2 else []
        for k,(v,sp) in enumerate([(own,.92),(own,.8)]+[(v,x) for x in (.92,.82) for v in others]+([(own,.86),(own,1),(own,.92)] if vi>1 else []),1):
            x,sr=m.say(l,t,v,sp); r,g=judge.agree(librosa.resample(x,orig_sr=sr,target_sr=16000),l,t,rival)
            if r>s+.02: s,h,best=r,g,(x,sr)
            if s>=m.GOOD: break
    if best: subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(best[1]),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','48k','-ar','24000',f],input=best[0].tobytes(),check=True)
    print(f'{s:.2f}',l,vi,t,f'{first:.2f}',k,h,sep='\t',file=log,flush=True)
