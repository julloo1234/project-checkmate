import {Chess} from './tempo-rules.js'

// All moves come from the bundled chess.js rules engine. Its internal
// board uses 0x88 indices. Keep this adapter in sync with tempo-rules.js.
const value={p:100,n:315,b:330,r:500,q:925,k:20000}
const settings={
 Starter:[1,.94,280,60], Easy:[1,.72,200,70], Casual:[1,.43,115,80],
 Medium:[1,.19,63,90], Sharp:[2,.13,55,170], Hard:[2,.035,26,240],
 Expert:[3,.01,12,370], Master:[4,0,4,580]
}
function estimate(c){
 let score=0,queens=0,whiteB=0,blackB=0
 for(let i=0;i<120;i++){
  if(i&0x88){i+=7;continue}
  const p=c._board[i]
  if(!p)continue
  let f=i%16,r=i>>4,front=p.color==='w'?7-r:r
  let center=7-Math.abs(3.5-f)-Math.abs(3.5-r)
  let pts=value[p.type]
  switch(p.type){
   case 'p':pts+=front*5+center*3+(front===6?40:0);break
   case 'n':pts+=center*9-(front===0?12:0);break
   case 'b':pts+=center*4-(front===0?12:0);p.color==='w'?whiteB++:blackB++;break
   case 'q':queens++;pts+=center*1.5;break
   case 'r':pts+=front===6?24:0;break
   case 'k':pts+=front===0&&(f===6||f===2)?36:0;break
  }
  score+=(p.color==='w'?pts:-pts)
 }
 if(whiteB>1)score+=25
 if(blackB>1)score-=25
 if(queens){
  for(const color of ['w','b']){
   const pos=c._kings[color]
   score+=(color==='w'?-1:1)*Math.abs((pos>>4)-(color==='w'?7:0))*13
  }
 }
 return c.turn()==='w'?score:-score
}
const priority=m=>(value[m.promotion]||0)+(m.captured?value[m.captured]-.04*value[m.piece]:0)
function choose(fen,tier){
 const c=new Chess(fen),[depth,blunder,noise,budget]=settings[tier]
 const root=c._moves()
 if(!root.length)return null
 const san=m=>c._moveToSan(m,root)
 if(Math.random()<blunder)return san(root[Math.floor(Math.random()*root.length)])
 const until=performance.now()+budget
 let nodes=0,aborted=false
 function search(n,alpha,beta,ply){
  if((++nodes&63)===0&&performance.now()>until){aborted=true;return 0}
  const danger=c.inCheck()
  if(n<=0&&!danger&&depth<3)return estimate(c)
  let list=c._moves()
  if(!list.length)return danger?-100000+ply:0
  if(n<=0){
   if(n<=-2||depth<3)return estimate(c)
   if(!danger){
    const safe=estimate(c)
    if(safe>=beta)return safe
    alpha=Math.max(alpha,safe)
    list=list.filter(m=>m.captured||m.promotion)
   }
  }
  list.sort((a,b)=>priority(b)-priority(a))
  for(const m of list){
   c._makeMove(m)
   let s=-search(n-1,-beta,-alpha,ply+1)
   c._undoMove()
   if(aborted)return 0
   if(s>=beta)return s
   if(s>alpha)alpha=s
  }
  return alpha
 }
 let pick=root[0]
 for(let n=1;n<=depth;n++){
  let best=-Infinity,choice=pick
  root.sort((a,b)=>a===pick?-1:b===pick?1:priority(b)-priority(a))
  for(const m of root){
   c._makeMove(m)
   let score=-search(n-1,-Infinity,-best+noise,1)
   c._undoMove()
   if(aborted)break
   score+=Math.random()*noise
   if(score>best){best=score;choice=m}
  }
  if(aborted)break
  pick=choice
  if(best>99000)break
 }
 return san(pick)
}
function review(moves){
 const c=new Chess()
 for(const played of moves){
  const root=c._moves(),color=c.turn()
  const scored=root.map(m=>{
   const san=c._moveToSan(m,root)
   c._makeMove(m)
   const replies=c._moves()
   let score=replies.length?Infinity:c.inCheck()?10000:0
   for(const reply of replies){
    c._makeMove(reply)
    score=Math.min(score,c.inCheck()&&!c._moves().length?-10000:estimate(c))
    c._undoMove()
   }
   const offer=m.piece!=='k'&&value[m.piece]>(value[m.captured]||0)+200&&replies.some(r=>r.to===m.to&&r.captured)
   c._undoMove()
   return {san,score,offer}
  }).sort((a,b)=>b.score-a.score)
  const best=scored[0],actual=scored.find(x=>x.san===played)
  const loss=best.score-actual.score
  c.move(played)
  self.postMessage({played,color,best:loss===0?played:best.san,score:actual.score*(color==='w'?1:-1),accuracy:Math.round(100*Math.exp(-loss/210)),label:loss===0?(actual.offer&&actual.score>=0?'Brilliant':'Best'):loss<85?'Good':loss<230?'Mistake':'Blunder'})
 }
}
self.onmessage=({data})=>data.review?review(data.review):self.postMessage(choose(data.fen,data.tier))
