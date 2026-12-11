import {cases} from '../tests/fixtures.ts';
import {runReview} from '../src/engine.ts';

const routes=cases.map(c=>{
  const verdict=runReview(c.text,c.before,c.after,c.bounds)[0];
  const simple=/^the (?:trip count|average fare|share of pickups at JFK or LaGuardia) was /i.test(c.text);
  return {
    id:c.id,expected:c.expected,tally:c.before.rows.length===c.after.rows.length?'Verified':'Changed',
    literal:simple?verdict.status:'Needs clarification',replay:verdict.status,
    evidenceShown:verdict.changes?.length??0,
    evidenceValid:verdict.changes?.filter(row=>c.before.rows.some(r=>r.id===row.id)||c.after.rows.some(r=>r.id===row.id)).length??0
  };
});
const scoring=Object.fromEntries((['tally','literal','replay'] as const).map(key=>[key,{
  matched:routes.filter(r=>r[key]===r.expected).length,total:routes.length,
  falseVerified:routes.filter(r=>r[key]==='Verified'&&r.expected!=='Verified').length,
  unnecessaryChanges:routes.filter(r=>r[key]==='Changed'&&r.expected!=='Changed').length,
  correctAbstentions:routes.filter(r=>r[key]===r.expected&&(r.expected==='Needs clarification'||r.expected==='Cannot verify')).length
}]));
const warm=Array.from({length:30},()=>cases.map(c=>{
  const start=performance.now();runReview(c.text,c.before,c.after,c.bounds);return performance.now()-start;
})).flat().sort((a,b)=>a-b);
console.log(JSON.stringify({corpus:'claim-replay-v1 · public extract and labeled synthetic perturbations',
  scoring,routes,evidence:{valid:routes.reduce((sum,r)=>sum+r.evidenceValid,0),shown:routes.reduce((sum,r)=>sum+r.evidenceShown,0)},
  runtime:{node:process.version,samples:warm.length,warmEngineP95Ms:Number(warm[Math.ceil(warm.length*.95)-1].toFixed(3))}},null,2));
if(scoring.replay.matched!==routes.length) process.exitCode=1;
