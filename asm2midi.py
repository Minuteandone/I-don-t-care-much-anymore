#!/usr/bin/env python3
"""Convert local RGBDS music assembly to approximate General MIDI.
Usage: python asm2midi.py input.asm output.mid --loops 2
No dependencies. Supports the common Gen II music macros.
"""
import argparse, re, struct
from pathlib import Path

def vlq(n):
    out = [n & 127]
    while n > 127:
        n >>= 7
        out.insert(0, (n & 127) | 128)
    return bytes(out)

def track(events, end):
    data = bytearray()
    last = 0
    for t, msg in sorted(events, key=lambda e: e[0]):
        data += vlq(t-last) + msg
        last = t
    data += vlq(max(end,last)-last) + b'\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I',len(data)) + data

def convert(source, repeats=2):
    code, labels, channels = [], {}, []
    scope = ''
    for raw in source.splitlines():
        line = raw.split(';',1)[0].strip()
        if not line: continue
        if re.fullmatch(r'[\w.]+:{1,2}',line):
            label = line.rstrip(':')
            if not label.startswith('.'): scope = label
            labels[scope+label if label.startswith('.') else label] = len(code)
            continue
        op, _, tail = line.partition(' ')
        if '\t' in op:
            op, tail = line.split(None,1)
        args = [x.strip() for x in tail.split(',')]
        if op == 'channel': channels.append((int(args[0]),args[1]))
        code.append((op,args,scope))
    if not channels: raise ValueError('No channel declarations found')
    tempo_events, tracks, ends = [], [], []
    pitches = dict(zip(['C_','C#','D_','D#','E_','F_','F#','G_','G#','A_','A#','B_'],range(12)))
    for number,label in channels:
        if number not in (1,2,3,4): raise ValueError('Only music channels 1-4 supported')
        ch = 9 if number == 4 else number-1
        pc,t,octave,speed,vol = labels[label],0,4,12,12
        stack,counts,events = [],{},[]
        if ch != 9: events.append((0,bytes([192+ch,80 if number<3 else 38])))
        for _ in range(1000000):
            if pc >= len(code): raise ValueError('Channel fell off end')
            op,a,scope = code[pc]
            here=pc
            pc+=1
            def target(s): return labels[scope+s if s.startswith('.') else s]
            if op == 'octave': octave=int(a[0])
            elif op in ('note_type','drum_speed'):
                speed=int(a[0])
                if len(a)>1: vol=int(a[1])
            elif op=='volume_envelope': vol=int(a[0])
            elif op=='tempo' and number==1:
                us=round(60000000*int(a[0])/19200)
                tempo_events.append((t,b'\xff\x51\x03'+us.to_bytes(3,'big')))
            elif op=='stereo_panning':
                pan=64 if a[0]==a[1] else (0 if a[0]=='TRUE' else 127)
                events.append((t,bytes([176+ch,10,pan])))
            elif op in ('note','drum_note','rest'):
                duration=int(a[-1])*speed*10
                if op!='rest':
                    pitch=35+(int(a[0])-1)%12 if op=='drum_note' else 12*(octave+1)+pitches[a[0]]
                    velocity=90 if ch==9 else (round(100*{0:0,1:1,2:.5,3:.25}.get(vol,1)) if number==3 else round(vol*127/15))
                    if velocity:
                        events.extend([(t,bytes([144+ch,pitch,velocity])),(t+duration,bytes([128+ch,pitch,0]))])
                t+=duration
            elif op=='sound_call': stack.append(pc); pc=target(a[0])
            elif op=='sound_ret':
                if not stack: break
                pc=stack.pop()
            elif op=='sound_loop':
                n=int(a[0]) or repeats
                counts[here]=counts.get(here,0)+1
                if counts[here]<n: pc=target(a[1])
                else:
                    del counts[here]
                    if int(a[0])==0: break
            elif op=='sound_jump': pc=target(a[0])
            elif op in ('duty_cycle','pitch_offset','vibrato','volume','toggle_noise','channel_count'): pass
            else: raise ValueError('Unsupported command: '+op)
        else: raise ValueError('Instruction limit exceeded')
        tracks.append(track(events,t))
        ends.append(t)
        print(f'Channel {number}: {t/480:.2f} beats')
    if len(set(ends))>1: print('Warning: channel lengths differ')
    tracks.insert(0,track(tempo_events or [(0,b'\xff\x51\x03\x07\xa1\x20')],max(ends)))
    return b'MThd'+struct.pack('>IHHH',6,1,len(tracks),480)+b''.join(tracks)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--loops',type=int,default=2)
    a=p.parse_args()
    if a.loops<1: p.error('--loops must be positive')
    a.output.write_bytes(convert(a.input.read_text(),a.loops))
