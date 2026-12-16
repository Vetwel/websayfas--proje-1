import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
const BASE = 'c0219320ab9f484a31ad51efac758f43072906a7';
const DATA = 'clinic-data-live-20260921.js';
const git = (...args) => execFileSync('git', args, {encoding:'utf8', maxBuffer:64*1024*1024});
const errors = [];
const fail = message => errors.push(message);
const fold = v => v.trim().toLocaleLowerCase('tr-TR').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const key = r => [r.city,r.district,r.name].map(fold).join('|');
function readClinics(source, label) {
  // Data must remain a single JSON array; no executable code is evaluated.
  const m = source.match(/^\s*(?:\/\/[^\n]*\n\s*)*window\.VETWEL_CLINICS\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
  if (!m) throw new Error(label + ': clinic data assignment not recognized');
  const rows = JSON.parse(m[1]);
  if (!Array.isArray(rows)) throw new Error(label + ': not an array');
  const found = new Map();
  for (let i=0;i<rows.length;i++) {
    const r=rows[i];
    if (!r || ['name','city','district','address','phone'].some(f=>typeof r[f]!=='string') || ['name','city','district'].some(f=>!r[f].trim())) throw new Error(label+': invalid clinic at row '+(i+1));
    const k=key(r);
    if (found.has(k)) throw new Error(label+': duplicate clinic identity: '+r.name+' / '+r.city+' / '+r.district);
    found.set(k,r);
  }
  return found;
}
const readAt = (ref,path) => git('show',ref+':'+path);
const treeAt = ref => git('ls-tree','-r','-l','-z',ref).split('\0').filter(Boolean).map(s=>{
  const [meta,path] = s.split('\t');const [mode,type,sha,size] = meta.trim().split(/\s+/);
  return {path,mode,type,sha,size:Number(size)};
});
function protectedFile(p) {
  return !p.startsWith('.') && !p.startsWith('internal-app/') &&
    /\.(?:html?|css|js|mjs|json|xml|txt|pdf|png|jpe?g|webp|svg|ico|gif|woff2?|ttf|mp4|webm)$/i.test(p);
}
const root=resolve('.');
try {
  git('merge-base','--is-ancestor',BASE,'HEAD');
  const actual=readClinics(readFileSync(DATA,'utf8'),'current');
  // Keep all clinics from the known-good snapshot and every committed update since it.
  const history = git('log','--format=%H',BASE+'..HEAD','--',DATA).trim().split(/\s+/).filter(Boolean);
  const required = new Map();
  for (const ref of [BASE,...history.reverse()]) {
    let rows;
    try { rows=readClinics(readAt(ref,DATA),ref); }
    catch(e) { if(ref===BASE) throw e; console.warn('Historical invalid clinic revision skipped: '+ref.slice(0,12)); continue; }
    for (const [k,r] of rows) {
      const old=required.get(k);
      required.set(k,{...r,address:r.address.trim()?r.address:(old?.address||''),phone:r.phone.trim()?r.phone:(old?.phone||'')});
    }
  }
  for (const [k,old] of required) {
    const r=actual.get(k);
    if (!r) fail('Missing clinic: '+old.name+' / '+old.city+' / '+old.district);
    else for(const field of ['address','phone']) if(old[field].trim()&&!r[field].trim()) fail('Lost '+field+': '+r.name);
  }
  if(actual.size<397) fail('Clinic count below verified minimum 397: '+actual.size);
  const currentPage=readFileSync('klinik-bul.html','utf8');
  const scripts=[...currentPage.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(m=>m[1].split('?')[0]);
  if (scripts.filter(s=>s===DATA).length!==1 || scripts.some(s=>/^clinic-(merge|import|data\.js)/.test(s))) fail('Clinic page must load the complete data file exactly once, not legacy partial imports.');
  for(const id of ['hero-clinic-count','clinic-count','clinic-grid','clinic-search','clinic-city','clinic-district']) if(!currentPage.includes('id="'+id+'"')) fail('Clinic page lost required element: '+id);
  const refs=[BASE];
  let previous=process.env.VETWEL_PREVIOUS_SHA;
  if (!previous || /^0+$/.test(previous)) { try {previous=git('rev-parse','HEAD^').trim();}catch{} }
  if(previous && previous!==BASE) {git('merge-base','--is-ancestor',previous,'HEAD');refs.push(previous);}
  const protectedPaths=new Map();
  for(const ref of refs) for(const e of treeAt(ref)) if(e.type==='blob' && protectedFile(e.path)) {
    const existing=protectedPaths.get(e.path);
    if(!existing || e.size>existing.size) protectedPaths.set(e.path,e);
  }
  for(const [path,e] of protectedPaths) {
    if(!existsSync(path)||!statSync(path).isFile()) {fail('Missing site file: '+path);continue;}
    const size=statSync(path).size;
    // Prevent empty files and severe truncation, while allowing ordinary edits.
    if(e.size>0 && (size===0 || (e.size>=512 && size<Math.floor(e.size*0.2)))) fail('Unexpected file truncation: '+path+' ('+size+' vs '+e.size+' bytes)');
  }
  // Source inspection, not a replacement for browser smoke tests.
  console.log('Clinic records: '+actual.size+'; cities: '+new Set([...actual.values()].map(r=>r.city)).size+'; protected site files: '+protectedPaths.size);
} catch (e) {fail(e.message);}
if (errors.length) {console.error('VETWEL SAFETY CHECK FAILED:\n'+errors.map(x=>' - '+x).join('\n'));process.exit(1);}
console.log('VETWEL SAFETY CHECK PASSED');
