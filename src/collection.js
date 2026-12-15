const storageKey='ludo3.collection.v1'
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export const cosmetics=[
  {id:'outfit_rose',type:'outfit',name:'Rose Satin',detail:'A warm rose scarf and jacket',cost:2},
  {id:'outfit_moon',type:'outfit',name:'Moonlit Blue',detail:'A cool evening-blue scarf and jacket',cost:3},
  {id:'accessory_crown',type:'accessory',name:'Table Crown',detail:'A tiny gold headpiece',cost:3},
  {id:'accessory_halo',type:'accessory',name:'Star Halo',detail:'A softly glowing halo',cost:4},
  {id:'dice_wood',type:'dice',name:'Rosewood',detail:'Warm grain with an amber roll trail',cost:1},
  {id:'dice_crystal',type:'dice',name:'Crystal',detail:'Ice-blue crystal with a cool trail',cost:3},
  {id:'dice_neon',type:'dice',name:'Neon',detail:'Bright cyan die and light trail',cost:3},
  {id:'dice_gold',type:'dice',name:'Metallic',detail:'Polished gold with a rich trail',cost:4},
  {id:'board_moon',type:'board',name:'Moon Garden',detail:'Blue moonlit board accents',cost:4},
  {id:'board_aurora',type:'board',name:'Aurora',detail:'Violet-green board accents',cost:5},
  {id:'victory_confetti',type:'emote',name:'Confetti',detail:'A festive six-player table gesture',cost:4},
]
const defaults=()=>({
  stars:0,games:0,wins:0,captures:0,finishes:0,dailyGoals:0,
  owned:[],equipped:{outfit:'default',accessory:'none',dice:'ivory',board:'classic',emote:'classic'},
  day:today(),daily:{rolls:0,captures:0,finishes:0,claimed:[]},
  match:'',lastSeq:0,matchProgress:{}
})
function state(){
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey)||'null')
    if(!saved||!Array.isArray(saved.owned)||!Number.isFinite(saved.stars))return defaults()
    return {...defaults(),...saved,equipped:{...defaults().equipped,...saved.equipped},
      daily:{...defaults().daily,...saved.daily}}
  }catch{return defaults()}
}
function save(data){try{localStorage.setItem(storageKey,JSON.stringify(data))}catch{}}
const goals=[
  {id:'rolls',label:'Roll the die five times',target:5},
  {id:'captures',label:'Capture a pawn',target:1},
  {id:'finishes',label:'Bring a pawn home',target:1},
]
function unlockMilestones(data){
  const unlock=(id,condition)=>{if(condition&&!data.owned.includes(id))data.owned.push(id)}
  unlock('outfit_rose',data.wins>=1)
  unlock('dice_wood',data.games>=2)
  unlock('accessory_crown',data.wins>=3)
  unlock('outfit_moon',data.wins>=5)
  unlock('dice_crystal',data.games>=6)
  unlock('dice_neon',data.captures>=10)
  unlock('board_moon',data.wins>=8)
  unlock('victory_confetti',data.dailyGoals>=3)
  unlock('dice_gold',data.wins>=12)
  unlock('board_aurora',data.wins>=15)
  unlock('accessory_halo',data.wins>=20)
}
function newDay(data){
  const day=today()
  if(data.day===day)return
  data.day=day
  data.daily={rolls:0,captures:0,finishes:0,claimed:[]}
}
export function beginMatch(match){
  const data=state()
  if(data.match!==match){
    if(data.match) data.matchProgress[data.match] = data.lastSeq
    data.match=match
    data.lastSeq=Object.hasOwn(data.matchProgress,match) ? data.matchProgress[match] : 0
  }
  newDay(data);save(data)
}
export function recordMatch(s,seats=[0],eligible=true,matchId){
  const data=state()
  newDay(data)
  const match=matchId ?? data.match
  const last=Object.hasOwn(data.matchProgress,match) ? data.matchProgress[match] : match===data.match ? data.lastSeq : 0
  if(!eligible||!match||!s.seq||s.seq<=last)return
  delete data.matchProgress[match]
  if(match===data.match) data.lastSeq=s.seq
  data.matchProgress=Object.fromEntries([...Object.entries(data.matchProgress),[match,s.seq]].slice(-200))
  const previousStars=data.stars,previousOwned=new Set(data.owned),previousGoals=new Set(data.daily.claimed)
  const active=Array.isArray(seats)?seats:[seats]
  if(s.phase==='throw'&&active.includes(s.turn))data.daily.rolls++
  if(s.phase==='moving'&&active.includes(s.turn)){
    if(s.event.hits.length){data.captures++;data.daily.captures++}
    if(s.event.to===56){data.finishes++;data.daily.finishes++}
  }
  const didWin=s.phase==='won'&&active.some(p=>s.rules.format==='teams'?s.turn%2===p%2:s.turn===p)
  if(s.phase==='won'&&!s.forfeit){
    data.games++
    data.stars++
    if(didWin){data.wins++;data.stars++}
  }
  for(const goal of goals){
    if(data.daily[goal.id]>=goal.target&&!data.daily.claimed.includes(goal.id)){
      data.daily.claimed.push(goal.id)
      data.dailyGoals++
      data.stars++
    }
  }
  unlockMilestones(data)
  save(data)
  return {
    stars:data.stars-previousStars,
    unlocked:data.owned.filter(id=>!previousOwned.has(id)),
    goals:goals.filter(goal=>!previousGoals.has(goal.id)&&data.daily.claimed.includes(goal.id)).map(goal=>goal.label),
  }
}
export function snapshot(){
  const data=state()
  newDay(data)
  unlockMilestones(data)
  save(data)
  return {...data,goals:goals.map(g=>({...g,value:Math.min(g.target,data.daily[g.id]),complete:data.daily.claimed.includes(g.id)}))}
}
export function owns(id){return snapshot().owned.includes(id)}
export function restoreProfileDice(id) {
  const data = state()
  if (id !== 'ivory' && !cosmetics.some(item => item.type === 'dice' && item.id === id)) return
  if (id !== 'ivory' && !data.owned.includes(id)) data.owned.push(id)
  data.equipped.dice = id
  save(data)
}
export function equip(id){
  const isDefault = ['ivory', 'classic'].includes(id)
  const item = isDefault ? {type: id === 'ivory' ? 'dice' : 'board'} : cosmetics.find(v=>v.id===id)
  if(!item)return {ok:false}
  const data=state()
  unlockMilestones(data)
  if(!isDefault&&!data.owned.includes(id))return {ok:false}
  data.equipped[item.type]=id
  save(data)
  return {ok:true,equipped:{...data.equipped}}
}
export function buy(id){
  const item=cosmetics.find(v=>v.id===id)
  const data=state()
  unlockMilestones(data)
  if(!item||data.owned.includes(id))return {ok:false}
  const stats={games:data.games,wins:data.wins,captures:data.captures,dailyGoals:data.dailyGoals}
  const ready=(
    (id==='outfit_rose'&&stats.wins>=1)||
    (id==='dice_wood'&&stats.games>=2)||
    (id==='accessory_crown'&&stats.wins>=3)||
    (id==='outfit_moon'&&stats.wins>=5)||
    (id==='dice_crystal'&&stats.games>=6)||
    (id==='dice_neon'&&stats.captures>=10)||
    (id==='board_moon'&&stats.wins>=8)||
    (id==='victory_confetti'&&stats.dailyGoals>=3)||
    (id==='dice_gold'&&stats.wins>=12)||
    (id==='board_aurora'&&stats.wins>=15)||
    (id==='accessory_halo'&&stats.wins>=20)
  )
  if(ready){data.owned.push(id);save(data);return {ok:false,unlocked:true}}
  if(data.stars<item.cost)return {ok:false,short:item.cost-data.stars}
  data.stars-=item.cost
  data.owned.push(id)
  data.equipped[item.type]=id
  save(data)
  return {ok:true,equipped:{...data.equipped}}
}
export function appearance(value){
  const fallback=defaults().equipped
  if(!value||typeof value!=='object')return fallback
  const output={...fallback}
  for(const item of cosmetics)if(item.id===value[item.type])output[item.type]=item.id
  return output
}
