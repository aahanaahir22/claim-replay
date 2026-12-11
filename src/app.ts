import './styles.css';
import {decisionScope, evaluate,metricLabels,splitReport,valueText,type Bounds,type Decision,type Claim,type Plan,type Row,type Snapshot} from './engine.ts';
import {fingerprint,MAX_BYTES,normalize,parseCsv,type Mapping} from './csv.ts';

type Manifest = { before:string; after:string; source:string; zones:string; dataset:string; selection:string; correction:string; sourceSha256:string };
type LocalDraft = { before:Snapshot; after:Snapshot; report:string; bounds:Bounds; overrides:Record<number,string>; decisions?:Record<number,Decision> };
const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
function element<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,className?:string):HTMLElementTagNameMap[K] {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  if (className) node.className=className;
  return node;
}
function button(text:string,action:()=>void, style='secondary') {
  const node=element('button',text,style); node.type='button'; node.addEventListener('click',action); return node;
}
const status = (s: Claim['status']) => element('span',s,'tag '+(s==='Changed'?'changed':s==='Verified'?'verified':'open'));
const STORAGE='claim-replay-v1';
const requestedCase = new URLSearchParams(location.search).get('case');
const earthquakes = requestedCase === 'earthquakes';
const files = earthquakes
  ? {manifest:'quakes-manifest.json', original:'quakes-original.json', simulated:'quakes-simulated.json'}
  : {manifest:'manifest.json', original:'original.json', simulated:'simulated.json'};
$(earthquakes?'earthquakes-link':'taxi-link').setAttribute('aria-current','page');
const schema = $<HTMLSelectElement>('schema');
if (earthquakes) {
  $('issue-source').textContent='USGS COMCAT · EARTHQUAKES';
  $('issue-date').textContent='January 2025';
  $('issue-summary').textContent='40 catalog events. A simulated revision changes four reported depths.';
  schema.value='earthquake';
}
let manifest:Manifest, original:Snapshot, simulation:Snapshot, before:Snapshot, active:Snapshot, report='';
let officialReport='', bounds:Bounds={}, overrides:Record<number,string>={}, decisions:Record<number,Decision>={}, claims:Claim[]=[];
let selected=0, token=0, worker:Worker|undefined, timeout:number|undefined, ms=0;
let reviewedFor='', local=false, lastLocal:LocalDraft|undefined;
function key() { return JSON.stringify([before.id,active.id,report,bounds,overrides,decisions]); }
function showError(text='') { $('error').textContent=text; $('error').hidden=!text; }
function setNotice(text:string) { $('notice').textContent=text; }
function saveLocal() {
  if (!local) return;
  lastLocal={before,after:active,report,bounds,overrides,decisions};
  try {
    localStorage.setItem(STORAGE,JSON.stringify(lastLocal));
  } catch { setNotice('Could not save the local draft in this browser. Export the review before leaving.'); }
}
async function readAsset<T>(name:string):Promise<T> {
  const response=await fetch('./data/'+name);
  if (!response.ok) throw new Error('Could not load '+name+'. Reload to retry.');
  return response.json() as Promise<T>;
}
function syncHead() {
  $('baseline-name').textContent=before.label; $('active-name').textContent=active.label;
  $('baseline-id').textContent=before.id.slice(0,12)+' · '+before.origin;
  $('active-id').textContent=active.id.slice(0,12)+' · '+active.origin;
  $('report-title').textContent=local?'Local report draft':earthquakes?'Earthquake catalog bulletin':'Yellow taxi dispatch brief';
  $('report-scope').textContent=local?'Custom snapshots · browser-local review':earthquakes?'January 2025 UTC · First 40 catalog events, magnitude 5.0 or higher':'12:00–13:00 New York time · Selected eligible trips';
}
function stop() { worker?.terminate(); worker=undefined; if(timeout) clearTimeout(timeout); }
function review(keepSelection=false, focusInspector=false) {
  stop(); const run=++token, version=key(); syncHead(); showError(); reviewedFor='';
  $('export').setAttribute('disabled','');
  setNotice(claims.length?'Previous review is historical while these inputs are checked.':'Checking the report against the active snapshot…');
  render();
  try {
    worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
    const failed=(message:string)=>{ if(run!==token) return; stop(); showError(message); setNotice('Review interrupted. Inputs are still available.'); render(); };
    timeout=window.setTimeout(()=>failed('The review timed out. Try a smaller snapshot or retry.'),5000);
    worker.addEventListener('error',()=>failed('The local review worker could not start. Retry this snapshot.'));
    worker.addEventListener('message',({data})=>{
      if(data.token!==token || version!==key()) return;
      if(data.error) { failed(data.error); return; }
      if(data.baseline!==before.id || data.active!==active.id) return;
      stop();
      claims=data.claims as Claim[]; ms=Number(data.ms); reviewedFor=version;
      const changed=claims.find(item=>item.status==='Changed');
      selected=keepSelection ? Math.min(selected,claims.length-1) : changed?.id ?? Math.min(selected,claims.length-1);
      const open=claims.filter(item=>item.status==='Cannot verify'||item.status==='Needs clarification').length;
      setNotice(claims.length+' checked · '+claims.filter(item=>item.status==='Changed').length+' changed · '+open+' open');
      $('export').removeAttribute('disabled');
      saveLocal(); render();
      if(focusInspector) $('inspector-title').focus({preventScroll:true});
    });
    worker.postMessage({token:run,report,before,active,bounds,overrides,decisions});
  } catch { showError('The local review worker is unavailable. Reload the page to retry.'); }
}
function readingPanel(claim:Claim) {
  const grid=element('div',undefined,'values');
  for(const [name,reading] of [['Baseline',claim.old],['Active',claim.current]] as const) {
    if(!reading||!claim.plan) continue;
    const panel=element('div',undefined,'value '+(name==='Active'&&claim.status==='Changed'?'flagged':''));
    panel.append(element('span',name),element('strong',valueText(claim.plan.metric,reading.value,Math.max(2,claim.plan.decimals))),
      element('small',claim.plan.metric==='averageFare'?reading.numerator+' cents / '+reading.denominator+' priced trips'
        :claim.plan.metric==='airportShare'?reading.numerator+' pickups / '+reading.denominator+' known zones'
        : claim.plan.metric==='depthShare'?reading.numerator+' within limit / '+reading.denominator+' known depths'
        : reading.numerator+' eligible records'));
    grid.append(panel);
  }
  return grid;
}
function calculation(plan:Plan):string {
  const scope=(plan.bounds.from||plan.bounds.to) ? ' Dates '+(plan.bounds.from||'earliest')+' through '+(plan.bounds.to||'latest')+'.':' All snapshot dates.';
  if (plan.metric==='count'||plan.metric==='eventCount') return 'COUNT(records in scope). Unique record IDs required.'+scope;
  if (plan.metric==='airportShare') return '100 × COUNT(pickup zone in ['+plan.zones?.join(', ')+']) ÷ COUNT(valid pickup zones).'+scope;
  if (plan.metric==='depthShare') return '100 × COUNT(depth ≤ '+plan.depthKm+' km) ÷ COUNT(known depths).'+scope;
  return 'SUM(fare cents) ÷ COUNT(nonblank fares) ÷ 100. Fare amount excludes separate tips and tolls.'+scope;
}
function showInspector(claim?:Claim) {
  const root=$('inspector'); root.replaceChildren();
  if(!claim) {root.append(element('p','Select a report sentence to inspect its calculation.','subdued'));return}
  const current=reviewedFor===key();
  const summary=element('div',undefined,'inspector-hero');
  summary.append(current?status(claim.status):element('span','Historical review','tag open'),
    element('h3',claim.plan?metricLabels[claim.plan.metric]:'Interpretation'),
    element('p',claim.reason));
  if(claim.answeredDepth!==undefined) summary.append(element('p','Reviewer definition: '+claim.answeredDepth+' km or less.','delta-note'));
  root.append(summary);
  if(claim.plan) {
    root.append(readingPanel(claim),element('p',calculation(claim.plan),'calc'));
    if(claim.current?.excluded) root.append(element('p',claim.current.excluded+' record(s) omitted from this calculation.','delta-note'));
    if(claim.changes?.length) {
      const details=element('details'); details.open=true;
      details.append(element('summary','Record differences · first '+claim.changes.length));
      const table=element('table'), head=table.createTHead().insertRow(), body=table.createTBody();
      for(const col of ['Record','Baseline','Active']) head.append(element('th',col));
      for(const change of claim.changes) {
        const row=body.insertRow();
        const idCell=element('td',change.id);
        if(earthquakes && !local) {
          const source=element('a',change.id);
          source.href='https://earthquake.usgs.gov/earthquakes/eventpage/'+encodeURIComponent(change.id)+'/executive';
          idCell.replaceChildren(source);
        }
        row.append(idCell,element('td',change.from),element('td',change.to));
      }
      details.append(table); root.append(details);
    }
  }
  if(claim.replacement && current) {
    const correction=element('div',undefined,'correction');
    const old=element('p'), revised=element('p');
    old.append(element('del',claim.text));
    revised.append(element('ins',claim.replacement));
    correction.append(element('span','Proposed sentence','kicker'),old,revised,
      button('Apply to local draft',()=>{
        report=splitReport(report).map((line,id)=>id===claim.id?claim.replacement!:line).join('\n');
        delete overrides[claim.id]; delete decisions[claim.id];
        if(local) $<HTMLTextAreaElement>('report-input').value=report;
        review(true,true);
      }));
    root.append(correction);
  }
  if(claim.clarification && current) {
    const panel=element('fieldset',undefined,'clarification');
    panel.append(element('legend',claim.clarification.question));
    for (const depthKm of claim.clarification.scopes) {
      panel.append(button(depthKm+' km or less',()=>{
        decisions[claim.id]={scope:decisionScope(overrides[claim.id]??claim.text,before,active,bounds),depthKm};
        review(true,true);
      }));
    }
    root.append(panel);
  } else if(claim.status==='Needs clarification' && current) {
    const panel=element('details');panel.open=true;panel.append(element('summary','Clarify the check'));
    const box=element('textarea');box.setAttribute('aria-label','Clarified claim');box.maxLength=500;box.value=overrides[claim.id]??claim.text;
    panel.append(box,button('Revise draft and check',()=>{if(box.value.trim()){
      report=splitReport(report).map((line,id)=>id===claim.id?box.value.trim():line).join('\n');
      delete overrides[claim.id]; delete decisions[claim.id];
      if(local) $<HTMLTextAreaElement>('report-input').value=report;
      review(true,true);
    }}));
    root.append(panel);
  }
  const trace=element('details');trace.append(element('summary','Execution trace & sources'));
  const steps=element('ol',undefined,'trace');
  for(const entry of claim.trace) steps.append(element('li',entry.step+' · '+entry.detail+' · '+entry.ms.toFixed(2)+' ms'));
  steps.append(element('li','Interpreter · local typed phrase compiler'));
  if (current) {
    steps.append(element('li','Review '+token+' · baseline '+before.id+' · active '+active.id));
    steps.append(element('li','Original sentence · '+claim.text));
  }
  trace.append(steps);
  const sources=element('div',undefined,'buttons');
  if(!local) {
    const link=element('a',earthquakes?'Official USGS source':'Official TLC source');link.href=manifest.source;
    const metadata=element('a','Snapshot manifest');metadata.href='./data/'+files.manifest;
    const baseline=element('a','Original extract rows');baseline.href='./data/'+files.original;
    sources.append(link,metadata,baseline);
    if(active.origin==='simulation') {
      const revised=element('a','Simulated extract rows');revised.href='./data/'+files.simulated;sources.append(revised);
    }
  } else sources.append(element('p','Source · mapped local CSV snapshots. Raw rows are kept out of the exported report.','subdued'));
  trace.append(sources);root.append(trace);
}
function render() {
  const holder=$('claims'); holder.replaceChildren();
  if (!before) return;
  const current=reviewedFor===key();
  for(const item of claims) {
    const node=button('',()=>{selected=item.id;render();holder.querySelector<HTMLElement>('[aria-current=true]')?.focus({preventScroll:true});if(innerWidth<761) $('inspector-title').scrollIntoView({block:'start'});},'claim '+(item.status==='Changed'&&current?'changed':''));
    node.setAttribute('aria-current',String(selected===item.id));
    node.append(current?status(item.status):element('span','Historical','tag open'),element('span',item.text,'text'));
    holder.append(node);
  }
  if(!claims.length) holder.append(element('p','Review results will appear here.','subdued'));
  showInspector(claims.find(item=>item.id===selected));
  const count=$('count-check');
  count.hidden=!(current&&active.id!==before.id&&claims.some(c=>c.status==='Changed')&&before.rows.length===active.rows.length);
  count.textContent=before.rows.length.toLocaleString()+' rows before and after. A matching row total did not catch the change.';
}
function useExample(snapshot:Snapshot) {
  submitSerial++;
  local=false;before=original;active=snapshot;report=officialReport;bounds={};overrides={};decisions={};claims=[];selected=0;review();
}
function download(data:unknown) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=element('a');a.href=url;a.download='claim-replay-review.json';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('replay').addEventListener('click',()=>useExample(simulation));
$('reset').addEventListener('click',()=>useExample(original));
$('missing').addEventListener('click',()=>useExample({...simulation,id:'abstain-'+simulation.id,label:earthquakes?'Demo · depth missing':'Demo · pickup zone missing',
  fields:earthquakes?{...simulation.fields,depth:false}:{...simulation.fields,zone:false},
  rows:simulation.rows.map(item=>earthquakes?{...item,depthKm:null}:{...item,zone:null})}));
$('export').addEventListener('click',()=>{
  if(reviewedFor!==key()) return;
  download({baseline:before.id,active:active.id,origin:active.origin,mode:'local typed phrase compiler',bounds,
    runId:token,executionMs:ms,claims:claims.map(({changes,...item})=>item)});
});

type SourceControl = { read: (label:string, cached?:Snapshot)=>Promise<Snapshot> };
function sourceControl(name:string):SourceControl {
  const group=element('fieldset');group.append(element('legend',name));
  const file=element('input');file.type='file';file.accept='.csv,text/csv';file.setAttribute('aria-label',name+' CSV file');
  const area=element('textarea');area.setAttribute('aria-label',name+' CSV contents');area.placeholder='Paste CSV or load a file';area.maxLength=MAX_BYTES;
  const map=element('div',undefined,'mapping');
  const names=[['id','Record ID'],['date','Record date'],['zone','Pickup zone · optional'],['fare','Fare · optional'],['depth','Depth (km) · optional']] as const;
  const selections=Object.fromEntries(names.map(([key,label])=>{
    const select=element('select');select.setAttribute('aria-label',name+' '+label);const wrap=element('label',label);wrap.append(select);map.append(wrap);return [key,select];
  })) as Record<'id'|'date'|'zone'|'fare'|'depth',HTMLSelectElement>;
  const units=element('select');units.setAttribute('aria-label',name+' Fare units');
  for(const unit of ['USD','cents']) { const option=element('option',unit);option.value=unit;units.append(option); }
  const label=element('label','Fare units');label.append(units);map.append(label);
  const info=element('p',undefined,'subdued');
  function inspect(){
    try {
      const {headers,data}=parseCsv(area.value);
      for(const [field,select] of Object.entries(selections)) {
        const former=select.value;select.replaceChildren(element('option','—'));
        select.options[0].value='';
        for(const h of headers){ const option=element('option',h);option.value=h;select.append(option); }
        const aliases:Record<string,string[]>={id:['trip_id','event_id','id'],date:['pickup_date','event_date','date'],zone:['pickup_zone','zone','pulocationid'],fare:['fare_usd','fare_cents','fare_amount','fare'],depth:['depth_km','depthkm','depth']};
        select.value=headers.includes(former)?former:headers.find(h=>aliases[field].includes(h.toLowerCase()))??'';
      }
      if(selections.fare.value.toLowerCase().includes('cents')) units.value='cents';
      info.textContent=data.length+' rows · '+headers.length+' columns';
    } catch(error) {info.textContent=area.value?String((error as Error).message):'';for(const select of Object.values(selections)) select.replaceChildren();}
  }
  function showMapping() {
    const quakes=schema.value==='earthquake';
    for (const field of ['zone','fare'] as const) selections[field].parentElement!.hidden=quakes;
    label.hidden=quakes;
    selections.depth.parentElement!.hidden=!quakes;
  }
  schema.addEventListener('change',showMapping);
  showMapping();
  area.addEventListener('input',inspect);
  file.addEventListener('change',async()=>{
    const picked=file.files?.[0]; if(!picked) return;
    try { if(picked.size>MAX_BYTES||!picked.name.toLowerCase().endsWith('.csv')) throw new Error('Select a CSV file below 350 KB.');
      area.value=await picked.text();inspect();
    } catch(error){info.textContent=(error as Error).message}
    finally{file.value=''}
  });
  group.append(file,area,map,info);$('source-controls').append(group);
  return {async read(label:string,cached?:Snapshot){
    const kind=schema.value==='earthquake'?'earthquake':undefined;
    if(!area.value.trim() && cached?.kind===kind && cached) return cached;
    if(!area.value.trim()) throw new Error('Provide '+name.toLowerCase()+' CSV contents.');
    const mapping={...Object.fromEntries(Object.entries(selections).map(([field,select])=>[field,select.value])),units:units.value,kind} as Mapping;
    const snapshot=normalize(area.value,mapping);
    return {...snapshot,id:await fingerprint(JSON.stringify([area.value,mapping])),label,origin:'local CSV'};
  }};
}
const inputBaseline=sourceControl('Baseline'),inputActive=sourceControl('Active');
let submitSerial=0;
$('custom-form').addEventListener('submit',async event=>{
  event.preventDefault();showError();
  const request=++submitSerial;
  const draft=$<HTMLTextAreaElement>('report-input').value;
  const from=$<HTMLInputElement>('from').value,to=$<HTMLInputElement>('to').value;
  if(from&&to&&from>to) {showError('The start date must be before or equal to the end date.');return}
  try {
    const [a,b]=await Promise.all([inputBaseline.read('Local baseline',lastLocal?.before),inputActive.read('Local active',lastLocal?.after)]);
    if(request!==submitSerial) return;
    local=true;before=a;active=b;report=draft;bounds={from,to};overrides={};decisions={};
    claims=[];selected=0;saveLocal();review();
  } catch(error) {if(request===submitSerial) showError((error as Error).message)}
});
$('clear').addEventListener('click',()=>{
  submitSerial++;lastLocal=undefined;$<HTMLFormElement>('custom-form').reset();
  schema.value=earthquakes?'earthquake':'taxi';schema.dispatchEvent(new Event('change'));
  for(const area of document.querySelectorAll<HTMLTextAreaElement>('#custom-form textarea')) area.dispatchEvent(new Event('input'));
  try{localStorage.removeItem(STORAGE)}catch{showError('Browser storage could not be accessed.')}
  if(original) useExample(original);
});

try {
  const [meta,base,changed]=await Promise.all([readAsset<Manifest>(files.manifest),readAsset<Row[]>(files.original),readAsset<Row[]>(files.simulated)]);
  manifest=meta;
  const fields=earthquakes?{zone:false,fare:false,depth:true}:{zone:true,fare:true};
  original={id:meta.before,label:'Original extract',rows:base,fields,origin:'public extract',kind:earthquakes?'earthquake':undefined};
  simulation={...original,id:meta.after,label:earthquakes?'Simulated depth revision':'Simulated pickup update',rows:changed,origin:'simulation'};
  if (earthquakes) {
    officialReport=(await readAsset<{report:string[]}>('quakes-report.json')).report.join('\n');
  } else {
  const n=evaluate({metric:'count',bounds:{},expected:0,decimals:0},original).value;
  const p=evaluate({metric:'airportShare',zones:[132,138],bounds:{},expected:0,decimals:2},original).value;
  const dollars=evaluate({metric:'averageFare',bounds:{},expected:0,decimals:2},original).value;
  officialReport='The extract recorded '+valueText('count',n)+' eligible trips.\nThe share of pickups at JFK or LaGuardia was '+valueText('airportShare',p)+'.\nThe average fare was '+valueText('averageFare',dollars)+'.';
  }
  for(const id of ['replay','missing','reset']) $(id).removeAttribute('disabled');
  try {
    const draft=JSON.parse(localStorage.getItem(STORAGE)??'null') as LocalDraft|null;
    if(!requestedCase && draft?.before.origin==='local CSV'&&draft.after.origin==='local CSV'&&
      Array.isArray(draft.before.rows)&&draft.before.rows.length<=5000&&Array.isArray(draft.after.rows)&&draft.after.rows.length<=5000&&typeof draft.report==='string'){
      local=true;lastLocal=draft;before=draft.before;active=draft.after;report=draft.report;bounds=draft.bounds??{};overrides=draft.overrides??{};decisions=draft.decisions??{};
      schema.value=before.kind??'taxi';schema.dispatchEvent(new Event('change'));
      $<HTMLTextAreaElement>('report-input').value=report;review();
    } else useExample(original);
  } catch {useExample(original);}
} catch(error) {showError((error as Error).message);}
