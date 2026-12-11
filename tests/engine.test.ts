import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,interpret,runReview,splitReport} from '../src/engine.ts';
import {parseCsv,normalize} from '../src/csv.ts';
import {original,simulation,manifest,cases,primaryReport} from './fixtures.ts';

for (const row of cases) test(row.id,()=>assert.equal(runReview(row.text,row.before,row.after,row.bounds)[0].status,row.expected));
test('published sample fingerprints match the manifest',()=>{
  for(const [file,sha] of [['original',manifest.before],['simulated',manifest.after]]){
    const bytes=readFileSync(new URL('../public/data/'+file+'.json',import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  }
});
test('only the intended twelve pickup classifications change',()=>{
  const touched=simulation.rows.filter((row,i)=>row.zone!==original.rows[i].zone);
  assert.equal(touched.length,12);assert.ok(touched.every(row=>row.zone===132));
  assert.deepEqual(simulation.rows.map(({id,date,fareCents})=>[id,date,fareCents]),
    original.rows.map(({id,date,fareCents})=>[id,date,fareCents]));
});
test('source rows support the full report and corrected wording',()=>{
  const result=runReview(primaryReport.join('\n'),original,simulation);
  assert.deepEqual(result.map(row=>row.status),['Verified','Changed','Verified']);
  const [changed]=result.filter(row=>row.status==='Changed');
  assert.equal(changed.current!.numerator-changed.old!.numerator,12);
  assert.equal(changed.current!.denominator,384);
  assert.ok(changed.changes?.every(change=>simulation.rows.some(r=>r.id===change.id&&r.zone===132)));
  assert.equal(runReview(changed.replacement!,original,simulation)[0].status,'Verified');
});
test('quoted CSV, duplicate records and absent fields are handled explicitly',()=>{
  const map={id:'id',date:'date',zone:'zone',fare:'fare',units:'USD' as const};
  const csv='id,date,zone,fare\r\n"trip,A",2025-01-15,132,14.50\r\nB,2025-01-15,,\r\n';
  const parsed=normalize(csv,map);
  assert.equal(parsed.rows[0].fareCents,1450);
  assert.equal(parsed.rows[0].id,'trip,A');
  assert.equal(parsed.rows[1].fareCents,null);
  assert.throws(()=>normalize(csv+'B,2025-01-15,132,1',map),/unique/);
  assert.throws(()=>parseCsv('id,id\n1,2'),/unique/);
  assert.throws(()=>parseCsv('id,date\n"x,2025-01-15'),/left open/);
  assert.throws(()=>parseCsv('id,date\n1,2,3'),/same number/);
});
test('split decimal values without creating extra claims',()=>{
  assert.deepEqual(splitReport('The average fare was $9.42. The trip count was 8.'),['The average fare was $9.42.','The trip count was 8.']);
  assert.equal(interpret('The average fare was $1,2.').plan,undefined);
});
test('unsupported query and zero denominator fail safely',()=>{
  assert.throws(()=>evaluate({metric:'airportShare',zones:[1],expected:0,decimals:2,bounds:{}},original),/unsupported/);
  assert.throws(()=>evaluate({metric:'airportShare',zones:[132],expected:0,decimals:2,bounds:{}},
    {...original,rows:original.rows.map(row=>({...row,zone:null}))}),/No rows/);
});
