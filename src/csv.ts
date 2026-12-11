import {validDate,type Row, type Snapshot} from './engine.ts';
export const MAX_BYTES = 350_000;
export const MAX_ROWS = 5000;
export type Mapping = {id: string; date: string; zone: string; fare: string; units: 'USD' | 'cents'; depth?: string; kind?: Snapshot['kind']};

export function parseCsv(text: string): {headers: string[]; data: string[][]} {
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('CSV files must be under 350 KB.');
  text = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false, closed = false;
  const finish = () => {
    row.push(field);
    if (row.some(item => item.trim())) rows.push(row);
    if (rows.length > MAX_ROWS + 1) throw new Error('Limit each data snapshot to 5,000 rows.');
    row = []; field = ''; closed = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === ',' || c === '\n' || c === '\r') {
      if (c === ',') { row.push(field); field = ''; closed = false; }
      else { finish(); if (c === '\r' && text[i + 1] === '\n') i++; }
    } else if (closed) throw new Error('Unexpected text after a quoted CSV field.');
    else if (c === '"') { if (field) throw new Error('Unexpected quote in a CSV field.'); quoted = true; }
    else field += c;
  }
  if (quoted) throw new Error('A quoted CSV field was left open.');
  finish();
  const headers = rows.shift()?.map(value => value.trim()) ?? [];
  if (!headers.length || !rows.length) throw new Error('The CSV needs a header and at least one record.');
  if (headers.length > 35 || headers.some(name => !name || name.length > 80) ||
    new Set(headers.map(value => value.toLowerCase())).size !== headers.length) {
    throw new Error('Use 35 or fewer unique nonempty column names.');
  }
  if (rows.some(row => row.length !== headers.length)) throw new Error('Every row must have the same number of columns as the header.');
  return {headers, data:rows};
}

export function normalize(text: string, mapping: Mapping): Pick<Snapshot,'rows'|'fields'|'kind'> {
  const {headers,data} = parseCsv(text);
  const earthquake = mapping.kind === 'earthquake';
  const zoneField = earthquake ? '' : mapping.zone;
  const fareField = earthquake ? '' : mapping.fare;
  const depthField = earthquake ? mapping.depth || '' : '';
  const columns = [mapping.id,mapping.date,zoneField,fareField,depthField].filter(Boolean);
  if (!mapping.id || !mapping.date || columns.some(column => !headers.includes(column)) ||
      columns.length !== new Set(columns).size) throw new Error('Map record ID and date to distinct columns, plus any optional fields.');
  const indices = [mapping.id,mapping.date,zoneField,fareField,depthField].map(column => headers.indexOf(column));
  const ids = new Set<string>();
  const rows: Row[] = data.map((row,index) => {
    const [id,date,zone,fare,depth] = indices.map(position => row[position]?.trim() ?? '');
    if (!id || id.length > 96 || ids.has(id)) throw new Error('Row ' + (index+2) + ' needs a unique, nonempty record ID shorter than 97 characters.');
    if (!validDate(date)) throw new Error('Row ' + (index+2) + ' needs a valid ISO date (YYYY-MM-DD).');
    ids.add(id);
    if (zone && !/^(?:[1-9]|[1-9]\d|1\d\d|2[0-5]\d|26[0-3])$/.test(zone)) throw new Error('Row ' + (index+2) + ' needs a NYC TLC zone ID from 1 to 263, or a blank.');
    const monetary = mapping.units==='USD' ? /^\d{1,6}(?:\.\d{1,2})?$/ : /^\d{1,8}$/;
    if (fare && !monetary.test(fare)) throw new Error('Row ' + (index+2) + ' has an invalid non-negative fare for the selected units.');
    if (depth && (!/^-?\d{1,4}(?:\.\d{1,4})?$/.test(depth) || Number(depth) < -10 || Number(depth) > 1000)) {
      throw new Error('Row ' + (index+2) + ' needs a depth between -10 and 1,000 km, or a blank.');
    }
    const depths = earthquake ? {depthKm:depth ? Number(depth) : null} : {};
    return {id,date,...depths,zone:zone ? Number(zone) : null,fareCents:fare ? Math.round(Number(fare)*(mapping.units==='USD'?100:1)) : null};
  });
  if (earthquake) return {rows,kind:'earthquake',fields:{zone:false,fare:false,depth:Boolean(depthField)}};
  return {rows,fields:{zone:Boolean(zoneField),fare:Boolean(fareField)}};
}

export async function fingerprint(text: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
    .map(byte => byte.toString(16).padStart(2,'0')).join('');
}
