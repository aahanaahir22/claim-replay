import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {original,simulation,missing} from '../tests/fixtures.ts';
import {decisionScope,runReview,type Claim,type Row,type Snapshot} from '../src/engine.ts';

const oldCommit='6a931754c1d61e72f3eff3585431cd71f4078633';
const source=execFileSync('git',['show',oldCommit+':src/engine.ts'],{encoding:'utf8'});
const old=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64')) as {runReview:typeof runReview};
const data=(name:string)=>new URL('../public/data/'+name,import.meta.url);
const load=<T>(url:URL)=>JSON.parse(readFileSync(url,'utf8')) as T;
const meta=load<{before:string;after:string}>(data('quakes-manifest.json'));
const base:Snapshot={id:meta.before,label:'USGS extract',origin:'public extract',kind:'earthquake',
  fields:{zone:false,fare:false,depth:true},rows:load<Row[]>(data('quakes-original.json'))};
const update:Snapshot={...base,id:meta.after,label:'Simulated depth revision',origin:'simulation',rows:load<Row[]>(data('quakes-simulated.json'))};
const noDepth:Snapshot={...update,id:'absent-depth',fields:{...base.fields,depth:false}};
const sources={
  'taxi-update':[original,simulation],'taxi-original':[original,original],'taxi-missing':[original,missing],
  'quakes-update':[base,update],'quakes-original':[base,base],'quakes-missing':[base,noDepth]
} satisfies Record<string,[Snapshot,Snapshot]>;
type Status=Claim['status'];
type Case={id:string;source:keyof typeof sources;text:string;expected:Status;answer?:number;afterAnswer?:Status};
const corpus=load<Case[]>(new URL('../evaluation/challenge-v1.json',import.meta.url));
const answered=(status:Status)=>status==='Verified'||status==='Changed';
const literal=/^the (?:trip count|average fare|share of pickups at JFK or LaGuardia|earthquake count|share of earthquakes at a depth of \d+ km or less) was /i;
const summarize=(claim:Claim)=>({status:claim.status,before:claim.old??null,active:claim.current??null,evidence:claim.changes??[]});

function expectedCalculation(item:Case,before:Snapshot,active:Snapshot) {
  if (!answered(item.expected) && item.answer===undefined) return null;
  // Challenge gold readings come from direct fixture tallies, independently of the runtime plan.
  const threshold=item.answer??(item.text.includes('70 km')?70:10);
  const measure=(rows:Row[])=>{
    if(item.id.includes('count')) return [rows.length,1];
    if(item.id.startsWith('mobility-fare')) return [rows.reduce((sum,row)=>sum+(row.fareCents??0),0),rows.filter(r=>r.fareCents!=null).length];
    if(item.id.startsWith('mobility-')) return [rows.filter(r=>r.zone===132||r.zone===138).length,rows.filter(r=>r.zone!=null).length];
    return [rows.filter(r=>r.depthKm!=null&&r.depthKm<=threshold).length,rows.filter(r=>r.depthKm!=null).length];
  };
  const contribution=(r:Row)=> before.kind==='earthquake'
    ? r.depthKm==null ? 'missing' : String(r.depthKm<=threshold)
    : r.zone==null ? 'missing' : String(r.zone===132||r.zone===138);
  const follow=active.rows.reduce((map,r)=>map.set(r.id,contribution(r)),new Map<string,string>());
  const showEvidence=(item.afterAnswer??item.expected)==='Changed';
  const evidence=showEvidence?before.rows.filter(row=>contribution(row)!==follow.get(row.id)).map(row=>row.id):[];
  return {before:measure(before.rows),active:measure(active.rows),evidence};
}

const routes=corpus.map(item=>{
  const [before,active]=sources[item.source];
  const run=runReview(item.text,before,active)[0];
  const follow=item.answer===undefined?null:runReview(item.text,before,active,{}, {}, {
    0:{scope:decisionScope(item.text,before,active,{}),depthKm:item.answer}
  })[0];
  const prior=old.runReview(item.text,before,active)[0];
  const literalResult=literal.test(item.text)?run.status:'Needs clarification';
  const gold=expectedCalculation(item,before,active);
  const checked=follow??run;
  const measured=summarize(checked);
  const calculationMatches=gold && measured.before && measured.active ?
    [measured.before.numerator,measured.before.denominator,measured.active.numerator,measured.active.denominator]
      .every((part,i)=>part===[...gold.before,...gold.active][i]) : false;
  const ids=measured.evidence.map(row=>row.id);
  return {...item,tally:before.rows.length===active.rows.length?'Verified':'Changed',literal:literalResult,
    prior:prior.status,upgraded:run.status,afterClarification:follow?.status??run.status,reason:checked.reason,gold,measured,
    calculationMatches,evidenceValid:ids.filter(id=>gold?.evidence.includes(id)).length,evidenceShown:ids.length};
});
const keys=['tally','literal','prior','upgraded','afterClarification'] as const;
const scoring=Object.fromEntries(keys.map(key=>{
  const expected=(row:typeof routes[number])=>key==='afterClarification'?(row.afterAnswer??row.expected):row.expected;
  return [key,{
    total:routes.length,matched:routes.filter(row=>row[key]===expected(row)).length,
    answered:routes.filter(row=>answered(row[key] as Status)).length,
    falseVerified:routes.filter(row=>row[key]==='Verified'&&expected(row)!=='Verified').length,
    spuriousChanges:routes.filter(row=>row[key]==='Changed'&&expected(row)!=='Changed').length,
    correctAbstentions:routes.filter(row=>!answered(expected(row))&&row[key]===expected(row)).length
  }];
}));
const samples:number[]=[];
for(let repetition=0;repetition<20;repetition++) for(const item of corpus) {
  const start=performance.now();
  runReview(item.text,...sources[item.source]);
  samples.push(performance.now()-start);
}
samples.sort((a,b)=>a-b);
const result={corpus:'competition challenge v1',oldCommit,scoring,
  calculation:{matched:routes.filter(row=>row.calculationMatches).length,eligible:routes.filter(row=>row.gold).length},
  evidence:{valid:routes.reduce((a,r)=>a+r.evidenceValid,0),shown:routes.reduce((a,r)=>a+r.evidenceShown,0),
    expected:routes.reduce((a,r)=>a+(r.gold?.evidence.length??0),0)},
  runtime:{node:process.version,platform:process.platform,arch:process.arch,samples:samples.length,
    warmEngineP95Ms:Number(samples[Math.ceil(samples.length*.95)-1].toFixed(3))},routes};
const output=JSON.stringify(result,null,2)+'\n';
if(process.argv.includes('--write')) writeFileSync(data('competition-evaluation.json'),output);
process.stdout.write(output);
if (scoring.upgraded.falseVerified || scoring.afterClarification.falseVerified) process.exitCode=1;
