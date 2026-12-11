import {readFileSync} from 'node:fs';
import {evaluate,valueText,type Snapshot,type Bounds,type Claim,type Row} from '../src/engine.ts';
const get=<T>(name:string)=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8')) as T;
export const manifest=get<{before:string;after:string;sourceSha256:string}>('manifest.json');
export const original:Snapshot={id:manifest.before,label:'Original extract',origin:'public extract',
  fields:{zone:true,fare:true},rows:get<Row[]>('original.json')};
export const simulation:Snapshot={...original,id:manifest.after,label:'Simulated pickup update',origin:'simulation',
  rows:get<Row[]>('simulated.json')};
const amount=(metric:'count'|'airportShare'|'averageFare')=>valueText(metric,evaluate(
  {metric,zones:[132,138],bounds:{},expected:0,decimals:2},original).value);
export const primaryReport=['The extract recorded '+amount('count')+' eligible trips.',
  'The share of pickups at JFK or LaGuardia was '+amount('airportShare')+'.',
  'The average fare was '+amount('averageFare')+'.'];
export const missing:Snapshot={...simulation,id:'missing-zones',fields:{zone:false,fare:true},
  rows:simulation.rows.map(r=>({...r,zone:null}))};
const local:Snapshot={id:'sample-A',label:'Local scope fixture',origin:'local CSV',fields:{zone:true,fare:true},rows:[
  {id:'1',date:'2025-01-31',zone:132,fareCents:2884},{id:'2',date:'2025-02-01',zone:null,fareCents:null}]};
const den:Snapshot={...simulation,id:'missing-some',rows:simulation.rows.map((r,i)=>i>100?{...r,zone:null}:r)};
export const cases:Array<{id:string,text:string,expected:Claim['status'],before:Snapshot,after:Snapshot,bounds?:Bounds}>=[
  {id:'trip-count-stays',text:primaryReport[0],expected:'Verified',before:original,after:simulation},
  {id:'airport-share-changes',text:primaryReport[1],expected:'Changed',before:original,after:simulation},
  {id:'fare-stays',text:primaryReport[2],expected:'Verified',before:original,after:simulation},
  {id:'original-control',text:primaryReport[1],expected:'Verified',before:original,after:original},
  {id:'unknown-zone-column',text:primaryReport[1],expected:'Cannot verify',before:original,after:missing},
  {id:'known-zones-denominator',text:primaryReport[1],expected:'Changed',before:original,after:den},
  {id:'generic-airport',text:'The share of pickups at the airport was 5%.',expected:'Needs clarification',before:original,after:simulation},
  {id:'vague-claim',text:'Airport fares were stronger.',expected:'Needs clarification',before:original,after:simulation},
  {id:'multiple-metrics',text:'The trip count was 384 and the average fare was $18.50.',expected:'Needs clarification',before:original,after:simulation},
  {id:'wrong-denominator',text:'The share of airport pickups at JFK was 12%.',expected:'Needs clarification',before:original,after:simulation},
  {id:'unknown-scope',text:'The average fare was $18.50 in Queens.',expected:'Needs clarification',before:original,after:simulation},
  {id:'local-date-boundary',text:'The trip count was 1 on 2025-02-01.',expected:'Verified',before:local,after:local},
  {id:'date-disagrees',text:'The trip count was 1 on 2025-02-01.',expected:'Needs clarification',before:local,after:local,bounds:{from:'2025-01-31',to:'2025-01-31'}},
  {id:'empty-period',text:'The trip count was 1 on 2026-09-15.',expected:'Cannot verify',before:local,after:local},
  {id:'round-to-one-decimal',text:'The average fare was $28.8.',expected:'Verified',before:local,after:local},
  {id:'no-priced-trips',text:'The average fare was $28.8 on 2025-02-01.',expected:'Cannot verify',before:local,after:local},
  {id:'negated-assertion',text:'The average fare was not $28.8.',expected:'Needs clarification',before:local,after:local},
];
