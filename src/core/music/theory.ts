export const NOTE_NAMES = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'] as const;
export const NOTE_COLORS = ['#5da9ff','#ab8cff','#4fd1c5','#ad8cff','#53d6a4','#f2ba5b','#6bc8ff','#ff9b55','#ff8ba7','#ffcc66','#db88ff','#87dba1'];
export const CHORDS: Record<string, {label:string; intervals:number[]}> = {
  major:{label:'Major',intervals:[0,4,7]}, minor:{label:'Minor',intervals:[0,3,7]}, diminished:{label:'Diminished',intervals:[0,3,6]}, augmented:{label:'Augmented',intervals:[0,4,8]}, sus2:{label:'Sus 2',intervals:[0,2,7]}, sus4:{label:'Sus 4',intervals:[0,5,7]}, dom7:{label:'Dominant 7',intervals:[0,4,7,10]}, maj7:{label:'Major 7',intervals:[0,4,7,11]}, min7:{label:'Minor 7',intervals:[0,3,7,10]}, halfdim7:{label:'Half diminished',intervals:[0,3,6,10]}, dim7:{label:'Diminished 7',intervals:[0,3,6,9]}
};
export const SCALES: Record<string,{label:string; steps:number[]}> = {
  major:{label:'Major',steps:[0,2,4,5,7,9,11]}, naturalMinor:{label:'Natural minor',steps:[0,2,3,5,7,8,10]}, harmonicMinor:{label:'Harmonic minor',steps:[0,2,3,5,7,8,11]}, melodicMinor:{label:'Melodic minor',steps:[0,2,3,5,7,9,11]}, pentMajor:{label:'Major pentatonic',steps:[0,2,4,7,9]}, pentMinor:{label:'Minor pentatonic',steps:[0,3,5,7,10]}, blues:{label:'Blues',steps:[0,3,5,6,7,10]}, chromatic:{label:'Chromatic',steps:[0,1,2,3,4,5,6,7,8,9,10,11]}, ionian:{label:'Ionian',steps:[0,2,4,5,7,9,11]}, dorian:{label:'Dorian',steps:[0,2,3,5,7,9,10]}, phrygian:{label:'Phrygian',steps:[0,1,3,5,7,8,10]}, lydian:{label:'Lydian',steps:[0,2,4,6,7,9,11]}, mixolydian:{label:'Mixolydian',steps:[0,2,4,5,7,9,10]}, aeolian:{label:'Aeolian',steps:[0,2,3,5,7,8,10]}, locrian:{label:'Locrian',steps:[0,1,3,5,6,8,10]}
};
export const midiToHz=(midi:number,a4=440)=>a4*2**((midi-69)/12);
export const midiLabel=(midi:number)=>`${NOTE_NAMES[((midi%12)+12)%12]}${Math.floor(midi/12)-1}`;
export const ratio=(a:number,b:number)=>{let x=Math.round(a*10000),y=Math.round(b*10000);const gcd=(p:number,q:number):number=>q?gcd(q,p%q):p;const g=gcd(x,y);return `${x/g}:${y/g}`};
