import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {normalize} from '../src/csv.ts';
import {decisionScope,runReview,type Snapshot} from '../src/engine.ts';

const asset = (name: string) => readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8');
const report = JSON.parse(asset('quakes-report.json'));
const manifest = JSON.parse(asset('quakes-manifest.json'));
const snapshot = (name: string, id: string, origin: Snapshot['origin']): Snapshot => ({
  id,label:name,origin,kind:'earthquake',fields:{zone:false,fare:false,depth:true},
  rows:JSON.parse(asset(name)).map((row: Record<string, unknown>) => ({zone:null,fareCents:null,...row}))
});
export const baseline = snapshot('quakes-original.json',manifest.before,'public extract');
export const revised = snapshot('quakes-simulated.json',manifest.after,'simulation');
const review = () => runReview(report.report.join('\n'),baseline,revised);
test('pinned earthquake extract and simulation change only four documented depths',()=>{
  assert.equal(createHash('sha256').update(asset('quakes-original.json')).digest('hex'),baseline.id);
  assert.equal(createHash('sha256').update(asset('quakes-simulated.json')).digest('hex'),revised.id);
  assert.deepEqual(baseline.rows.map(row=>row.id),revised.rows.map(row=>row.id));
  assert.deepEqual(baseline.rows.map(row=>row.date),revised.rows.map(row=>row.date));
  assert.deepEqual(baseline.rows.filter((row,index)=>row.depthKm!==revised.rows[index].depthKm).map(row=>row.id),manifest.revisedIds);
});
test('second report keeps all statuses and shows the correct evidence records',()=>{
  assert.deepEqual(runReview(report.report.join('\n'),baseline,baseline).map(claim=>claim.status),report.baseline);
  const claims=review();
  assert.deepEqual(claims.map(claim=>claim.status),report.simulation);
  assert.deepEqual(claims[2].changes?.map(row=>row.id),manifest.revisedIds);
  assert.equal(claims[2].old?.numerator,34);
  assert.equal(claims[2].current?.numerator,38);
  assert.equal(claims[2].current?.denominator,40);
});
test('clarification is snapshot scoped and inserts the selected definition into a re-verifiable correction',()=>{
  const text=report.report[1], scope=decisionScope(text,baseline,revised,{});
  assert.deepEqual(review()[1].clarification?.scopes,[10,70]);
  const [changed]=runReview(text,baseline,revised,{}, {}, {0:{scope,depthKm:10}});
  assert.equal(changed.status,'Changed');
  assert.deepEqual([changed.old?.numerator,changed.current?.numerator],[27,31]);
  assert.match(changed.replacement!,/10 km or less.*77\.50%/);
  assert.equal(runReview(changed.replacement!,baseline,revised)[0].status,'Verified');
  const [wide]=runReview(text,baseline,revised,{}, {}, {0:{scope,depthKm:70}});
  assert.deepEqual([wide.old?.numerator,wide.current?.numerator],[34,38]);
  assert.equal(runReview(text,baseline,baseline,{}, {}, {0:{scope,depthKm:10}})[0].status,'Needs clarification');
  assert.equal(runReview(text,baseline,revised,{from:'2025-01-01'}, {}, {0:{scope,depthKm:10}})[0].status,'Needs clarification');
  assert.equal(runReview(text,baseline,revised,{}, {}, {0:{scope,depthKm:99}})[0].status,'Needs clarification');
});
test('local earthquake templates enforce the inclusive depth boundary and preserve blank depths',()=>{
  const fields={id:'id',date:'date',depth:'depth',kind:'earthquake',zone:'',fare:'',units:'USD'} as const;
  const contents='id,date,depth\nA,2025-01-01,10\nB,2025-01-01,10.001\nC,2025-01-01,';
  const local:Snapshot={...normalize(contents,fields),id:'local',label:'Local',origin:'local CSV'};
  const [claim]=runReview('50% of earthquakes were at a depth of 10 km or less.',local,local);
  assert.deepEqual(claim.current,{value:50,numerator:1,denominator:2,excluded:1});
  assert.equal(claim.status,'Verified');
  const noDepth={...local,fields:{...local.fields,depth:false}};
  assert.equal(runReview(claim.text,local,noDepth)[0].status,'Cannot verify');
  assert.throws(()=>normalize(contents.replace('10.001','6 mi'),fields),/depth/);
  assert.throws(()=>normalize(contents.replace('B,','A,'),fields),/unique/);
  assert.equal(runReview('The earthquake count was 1 on 2025-01-02.',local,local)[0].status,'Cannot verify');
});
