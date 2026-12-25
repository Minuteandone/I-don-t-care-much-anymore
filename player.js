
const $=id=>document.getElementById(id);
$('file').onchange=async()=>{if($('file').files[0])$('src').value=await $('file').files[0].text()};
const ascii=s=>Array.from(s,c=>c.charCodeAt(0)), be=(n,k)=>Array.from({length:k},(_,i)=>(n>>>((k-i-1)*8))&255);
function vlq(n){let a=[n&127];while(n>127){n>>>=7;a.unshift((n&127)|128)}return a}
function track(events,end){let a=[],last=0;events.sort((x,y)=>x[0]-y[0]);for(const [t,m] of events){a.push(...vlq(t-last),...m);last=t}a.push(...vlq(end-last),255,47,0);return ascii('MTrk').concat(be(a.length,4),a)}
function convert(source,repeats){
let code=[],labels=new Map(),channels=[],scope='',warnings=new Set(),tempos=[],tracks=[],ends=[],voices=[];
for(let raw of source.split(/\r?\n/)){let line=raw.split(';')[0].trim();if(!line)continue;let l=line.match(/^([\w.]+):{0,2}$/);if(l&&(line.endsWith(':')||line.startsWith('.'))){let name=l[1];if(!name.startsWith('.'))scope=name;labels.set(name.startsWith('.')?scope+name:name,code.length);continue}let [op,...tail]=line.split(/\s+/);let a=tail.join(' ').split(',').map(s=>s.trim());if(op==='channel')channels.push([+a[0],a[1]]);code.push([op,a,scope])}
if(!channels.length)throw Error('No channel declarations found');
let pitches=['C_','C#','D_','D#','E_','F_','F#','G_','G#','A_','A#','B_'];
for(let [num,label] of channels){if(![1,2,3,4].includes(num))throw Error('Unsupported channel');let ch=num===4?9:num-1,pc=labels.get(label),t=0,oct=4,speed=12,vol=12,stack=[],counts=new Map(),events=[],done=false,duty=2,pan=0,env=0,offset=0,kit=0,vib=[0,0,0],level=1;
if(ch!==9)events.push([0,[192+ch,num<3?80:38]]);
for(let step=0;step<200000;step++){if(!code[pc])throw Error('Missing label or channel fell off end: '+label);let here=pc,[op,a,sc]=code[pc++];let target=s=>labels.get(s.startsWith('.')?sc+s:s);
switch(op){
case 'channel_count':break;case 'octave':oct=+a[0];break;
case 'note_type':case 'drum_speed':speed=+a[0];if(a.length>1){vol=+a[1];env=+a[2]||0};break;
case 'volume_envelope':vol=+a[0];env=+a[1]||0;break;
case 'tempo':if(num===1)tempos.push([t,[255,81,3,...be(Math.round(60000000*+a[0]/19112.8),3)]]);break;
case 'force_stereo_panning':case 'stereo_panning':pan=a[0]===a[1]?0:a[0]==='TRUE'?-1:1;events.push([t,[176+ch,10,a[0]===a[1]?64:a[0]==='TRUE'?0:127]]);break;
case 'note':case 'drum_note':case 'rest':{let d=+a.at(-1)*speed*10;if(!Number.isSafeInteger(d)||d<=0)throw Error('Invalid duration');if(op!=='rest'){let p=op==='drum_note'?35+(+a[0]-1)%12:12*(oct+1)+pitches.indexOf(a[0]);if(p<0||p>127||(op==='note'&&!pitches.includes(a[0])))throw Error('Invalid pitch');let v=num===4?90:num===3?([0,100,50,25][vol]??100):Math.max(0,Math.min(127,Math.round(vol*127/15)));if(v){events.push([t,[144+ch,p,v]],[t+d,[128+ch,p,0]]);voices.push({num,p,v,t,d,duty,pan,env,offset,kit,vib:[...vib],level,vol,oct,pitch:pitches.indexOf(a[0]),drum:+a[0]})}}t+=d;break}
case 'sound_call':stack.push(pc);pc=target(a[0]);break;
case 'sound_ret':if(stack.length)pc=stack.pop();else done=true;break;
case 'sound_loop':{let n=+a[0]||repeats,c=(counts.get(here)||0)+1;if(c<n){counts.set(here,c);pc=target(a[1])}else{counts.delete(here);if(+a[0]===0)done=true}break}
case 'sound_jump':pc=target(a[0]);break;
case 'transpose':case 'pitch_slide':case 'duty_cycle_pattern':warnings.add(op);break;case 'duty_cycle':duty=+a[0];break;case 'pitch_offset':offset=Number(a[0].replace('$','0x'))||0;break;case 'vibrato':vib=a.map(number);if(vib.length===2)vib=[vib[0],vib[1]>>4,vib[1]&15];break;case 'volume':level=a.length===1?((number(a[0])>>4)+(number(a[0])&15)+2)/16:(number(a[0])+number(a[1])+2)/16;break;case 'toggle_noise':kit=a[0]?number(a[0]):0;break;
default:throw Error('Unsupported command: '+op)
}if(done)break}if(!done)throw Error('Instruction limit exceeded');tracks.push(track(events,t));ends.push(t)}
let end=Math.max(...ends);tracks.unshift(track(tempos.length?tempos:[[0,[255,81,3,7,161,32]]],end));return {voices,tempos,end,bytes:new Uint8Array(ascii('MThd').concat(be(6,4),be(1,2),be(tracks.length,2),be(480,2),...tracks)),report:ends.map((t,i)=>'Channel '+channels[i][0]+': '+(t/480).toFixed(2)+' beats').join('\n')+'\n'+(new Set(ends).size>1?'Warning: unequal channel lengths.\n':'')+'Approximate MIDI instruments and percussion. Ignored hardware effects: '+[...warnings].join(', ')}}
$('go').onclick=()=>{try{let n=+$('loops').value;if(!Number.isInteger(n)||n<1||n>32)throw Error('Choose 1–32 loops');let r=convert($('src').value,n),url=URL.createObjectURL(new Blob([r.bytes],{type:'audio/midi'})),a=document.createElement('a');a.href=url;a.download='converted.mid';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);$('status').textContent=r.report}catch(e){$('status').textContent=e.message}};

const freq=[0xf82c,0xf89d,0xf907,0xf96b,0xf9ca,0xfa23,0xfa77,0xfac7,0xfb12,0xfb58,0xfb9b,0xfbda];
const wt=[[0,2,4,6,8,10,12,14,15,15,15,14,14,13,13,12,12,11,10,9,8,7,6,5,4,4,3,3,2,2,1,1],[0,2,4,6,8,10,12,14,14,15,15,15,15,14,14,14,13,13,12,11,10,9,8,7,6,5,4,3,2,2,1,1],[1,3,6,9,11,13,14,14,14,14,15,15,15,15,14,13,13,14,15,15,15,15,14,14,14,14,13,11,9,6,3,1],[0,2,4,6,8,10,12,13,14,15,15,14,13,14,15,15,14,14,13,12,11,10,9,8,7,6,5,4,3,2,1,0],[0,1,2,3,4,5,6,7,8,10,12,13,14,14,15,7,7,15,14,14,13,12,10,8,7,6,5,4,3,2,1,0],[0,0,2,3,4,5,6,7,8,10,12,7,14,14,15,7,7,15,14,14,13,7,10,8,7,6,5,4,3,2,1,4],...[[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,15],[15,15,14,14,13,13,12,12,11,11,10,10,9,9,8,8],[7,7,6,6,5,5,4,4,3,3,2,2,1,1,0,0]].map(a=>a.flatMap(x=>[0,x])),[...Array(8).fill(15),...Array(8).fill(8),...Array(8).fill(0),...Array(8).fill(8)],...Array.from({length:6},(_,i)=>[...Array(16).fill(15-i),...Array(16).fill(0)])];
const finalWt=[...wt.slice(0,5),[0,0,1,1,2,2,3,3,4,4,3,3,2,2,1,1,15,15,14,14,12,12,10,10,8,8,10,10,12,12,14,14],[0,2,4,6,8,10,12,14,12,11,10,9,8,7,6,5,15,15,15,14,14,13,13,12,4,4,3,3,2,2,1,1],[12,0,10,9,8,7,15,5,15,15,15,14,14,13,13,12,4,4,3,3,2,2,15,1,0,2,4,6,8,10,12,14],[4,4,3,3,2,2,1,15,0,0,4,6,8,10,12,14,15,8,15,14,14,13,13,12,12,11,10,9,8,7,6,5],[1,1,0,0,0,0,0,8,0,0,1,3,5,7,9,10,11,4,11,10,10,9,9,8,8,7,6,5,4,3,2,1]];
const drums=[[],[[32,12,1,51]],[[32,11,1,51]],[[32,10,1,51]],[[32,8,1,51]],[[39,8,4,55],[38,8,4,54],[37,8,3,53],[36,8,3,52],[35,8,2,51],[34,8,1,50]],[[32,5,1,42]],[[33,4,1,43],[32,6,1,42]],[[32,8,1,16]],[[32,8,2,35]],[[32,8,2,37]],[[32,8,2,38]],[[32,10,1,16]],[[32,10,2,17]],[[32,10,2,80]],[[32,10,1,24],[32,3,1,51]],[[34,9,1,40],[32,7,1,24]],[[32,9,1,34]],[[32,7,1,34]],[[32,6,1,34]]];
const kits=[[0,1,2,3,4,5,6,7,8,9,10,11,12],[0,8,9,10,11,12,13,14,15,16,17,18,19],[0,1,17,18,19,5,6,7,8,9,10,11,12]];
const finalDrums=[...drums,[[32,1,1,17]],[],[[32,9,1,51]],[[32,5,1,50]],[[32,8,1,49]],[[32,8,8,107],[32,7,1,0]],[[48,9,1,24]],[[39,9,2,16]],[[51,9,1,0],[51,1,1,0]],[[51,9,1,17],[51,1,1,0]],[[51,8,8,21],[32,6,5,18]],[[51,5,1,33],[51,1,1,17]],[[51,5,1,80],[51,1,1,17]],[[32,10,1,49]],[[32,8,4,18]],[[51,8,1,0],[51,1,1,0]],[[51,8,1,33],[51,1,1,17]],[[32,10,8,107],[32,7,1,0]]];finalDrums[0]=[[32,1,1,0]];
const finalKits=[...kits,[21,22,23,24,25,26,20,27,28,29,21,37,34],[21,20,23,24,25,33,26,35,31,32,36,37,30],[0,17,18,19,27,28,29,5,6,30,24,23,37]];
const number=x=>Number(String(x).replace('$','0x').replace('%','0b'));
function reg(v){return (((freq[v.pitch]-65536)>>Math.max(0,v.oct-1))+v.offset)&2047}
function hz(v,r){return (v.num===3?65536:131072)/(2048-r)}
function env(g,a,b,vol,period,scale){g.setValueAtTime(vol*scale,a);if(period===8)period=0;if(period>8)period=-(period&7);if(period){for(let i=1;i<=15&&a+i*Math.abs(period)/64<b;i++)g.setValueAtTime(Math.max(0,Math.min(15,vol-i*Math.sign(period)))*scale,a+i*Math.abs(period)/64)}g.setValueAtTime(0,b)}
function noiseBuf(ctx,poly,d){let b=ctx.createBuffer(1,Math.max(1,Math.ceil(d*ctx.sampleRate)),ctx.sampleRate),a=b.getChannelData(0),l=32767,phase=0,rate=524288/((poly&7)||.5)/2**((poly>>4)+1);for(let i=0;i<a.length;i++){phase+=rate/ctx.sampleRate;while(phase>=1){phase--;let bit=(l^(l>>1))&1;l=(l>>1)|(bit<<14);if(poly&8)l=(l&~64)|(bit<<6)}a[i]=(l&1)?-1:1}return b}
let audio,master,buses=[],timer=0,run=0;
for(let i=1;i<=4;i++){let l=document.createElement('label');l.style.display='inline-block';l.style.marginRight='16px';let c=document.createElement('input');c.type='checkbox';c.checked=true;c.id='ch'+i;c.onchange=()=>{if(buses[i])buses[i].gain.value=c.checked?1:0};l.append(c,' Channel '+i);$('mix').append(l)}
function stop(){run++;clearInterval(timer);if(audio){audio.close().catch(()=>{});audio=null}buses=[];$('progress').value=0}
$('stop').onclick=stop;
$('volume').oninput=()=>{if(audio&&master)master.gain.setTargetAtTime(+$('volume').value,audio.currentTime,.02)};
$('play').onclick=async()=>{stop();let token=run;try{
let n=+$('loops').value;if(!Number.isInteger(n)||n<1||n>32)throw Error('Choose 1–32 loops');
let r=convert($('src').value,n);audio=new (window.AudioContext||window.webkitAudioContext)();let ctx=audio;await ctx.resume();if(token!==run)return;
master=ctx.createGain();master.gain.value=+$('volume').value;master.connect(ctx.destination);
for(let i=1;i<=4;i++){let g=ctx.createGain();g.gain.value=$('ch'+i).checked?1:0;g.connect(master);buses[i]=g}
let changes=r.tempos.map(([t,m])=>[t,(m[3]*65536+m[4]*256+m[5])/1e6]).sort((a,b)=>a[0]-b[0]);
function seconds(t){let prev=0,rate=.5,s=0;for(let [at,v] of changes){if(at>t)break;s+=(at-prev)*rate/480;prev=at;rate=v}return s+(t-prev)*rate/480}
let waves=[.125,.25,.5,.75].map(d=>{let re=new Float32Array(33),im=new Float32Array(33);for(let k=1;k<33;k++){re[k]=2*Math.sin(2*Math.PI*k*d)/(Math.PI*k);im[k]=2*(1-Math.cos(2*Math.PI*k*d))/(Math.PI*k)}return ctx.createPeriodicWave(re,im)});
let noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
let notes=r.voices.map(v=>({...v,start:seconds(v.t),duration:seconds(v.t+v.d)-seconds(v.t)})).sort((a,b)=>a.start-b.start),start=ctx.currentTime+.08,total=seconds(r.end),idx=0;
function schedule(){if(token!==run)return;let elapsed=ctx.currentTime-start;while(idx<notes.length&&notes[idx].start<elapsed+.25){let v=notes[idx++],at=Math.max(ctx.currentTime,start+v.start),dur=Math.max(.005,v.duration),end=at+dur,g=ctx.createGain(),p=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain();if(p.pan)p.pan.value=v.pan;g.connect(p);p.connect(buses[v.num]);if(v.num===4){let seq=$("engine").value==="final"?finalDrums[finalKits[v.kit]?.[v.drum]??21]:drums[kits[v.kit]?.[v.drum]||0],pos=at;for(let j=0;j<seq.length&&pos<end;j++){let [delay,vol,period,poly]=seq[j],next=j===seq.length-1?end:Math.min(end,pos+((delay&15)+2)/59.7275),ng=ctx.createGain(),o=ctx.createBufferSource();o.buffer=noiseBuf(ctx,poly,next-pos);o.connect(ng);ng.connect(p);env(ng.gain,pos,next,vol,period,.009*v.level);o.start(pos);o.stop(next);o.onended=()=>{o.disconnect();ng.disconnect();if(j===seq.length-1)p.disconnect()};pos=next}g.disconnect();continue}
let o,param,mul=1;if(v.num===3){let w=($("engine").value==="final"?finalWt:wt)[v.env&15]||wt[0],buf=ctx.createBuffer(1,32,ctx.sampleRate);buf.getChannelData(0).set(w.map(x=>(x-7.5)/7.5));o=ctx.createBufferSource();o.buffer=buf;o.loop=true;param=o.playbackRate;mul=32/ctx.sampleRate}else{o=ctx.createOscillator();o.setPeriodicWave(waves[v.duty]||waves[2]);param=o.frequency}
let rr=reg(v);param.value=hz(v,rr)*mul;if($('engine').value==='final'&&v.vib[1]){let [delay,depth,rate]=v.vib;for(let k=0,tt=at+(delay+rate)/59.7275;tt<end;tt+=(Math.max(0,rate)+1)/59.7275,k++){let low=Math.max(0,Math.min(255,(rr&255)+(k%2?-Math.floor(depth/2):Math.ceil(depth/2))));param.setValueAtTime(hz(v,(rr&1792)|low)*mul,tt)}}
if(v.num===3)env(g.gain,at,end,15,0,.012*v.level*([0,1,.5,.25][v.vol]||0));else env(g.gain,at,end,v.vol,v.env,.012*v.level);o.connect(g);o.start(at);o.stop(end+.005);o.onended=()=>{o.disconnect();g.disconnect();p.disconnect()}}

$('progress').value=Math.max(0,Math.min(1,elapsed/total));if(elapsed>total+.1){stop();$('progress').value=1}}
$('status').textContent=r.report+'\nBrowser playback: selected engine instrument bank.';schedule();timer=setInterval(schedule,40);
}catch(e){stop();$('status').textContent=e.message}};
