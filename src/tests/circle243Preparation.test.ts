import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import catalogue from '../../public/council/circle-243/catalogue.json';
import assets from '../../public/council/circle-243/asset-manifest.json';
import tree from '../../public/council/time-tree.json';
import {validateEdition} from '../../public/council/circle-243/edition.js';
import {selectedEdition} from '../../public/council/published-selector.js';
describe('Circle 243 private Council-only release preparation',()=>{
 it('retains the ten selected companions, exact inquiry and no Fire',()=>{
  expect(catalogue.companions.map(c=>c.label)).toEqual(["Milton's Mulberry",'Yew','Rosemary','Acorn','Dawn Redwood','Winter Jasmine','Medlar','Candlesnuff Fungus','Paradise Lost','Robin']);
  expect(catalogue.companions[1].reverse.readableText).toContain('The red flesh of the aril is not toxic, but the seed inside it is poisonous');
  expect(catalogue.companions[1].reverse.readableText).not.toContain('including the red arils, whose seeds are toxic');
  expect(catalogue.question).toBe('What light have we been given to pass on?');expect(catalogue.fire).toBeNull();expect(catalogue.week).toEqual({start:'2026-11-30',end:'2026-12-06'});
 });
 it('admits only owner-cleared release assets on public hosts',()=>{
  expect(catalogue.publicationApproved).toBe(true);
  expect(catalogue.companions.every(c=>!c.learningNote.includes('no publication clearance'))).toBe(true);
  expect(catalogue.companions.every(c=>c.rightsStatus==='OWNER_APPROVED_PUBLIC_COUNCIL_USE' && !c.reverse.privateReview)).toBe(true);
  expect(validateEdition(catalogue,{hostname:'www.s33d.life'})).toBe(catalogue);
  const held=structuredClone(catalogue);held.publicationApproved=false;held.status='PRIVATE_REVIEW';
  expect(validateEdition(held,{hostname:'127.0.0.1'})).toBe(held);
  for(const hostname of ['www.s33d.life','127.0.0.1.example','192.168.0.5'])expect(()=>validateEdition(held,{hostname})).toThrow();
 });
 it('verifies twenty derivative bytes and exact readable transcript bytes',()=>{
  expect(assets).toHaveLength(20);
  for(const a of assets){const b=readFileSync('public/council/circle-243/'+a.file);expect(b.length).toBe(a.bytes);expect(a.bytes).toBeLessThanOrEqual(512000);expect(createHash('sha256').update(b).digest('hex')).toBe(a.sha256);}
  for(const c of catalogue.companions){const text=readFileSync(`public/council/circle-243/transcripts/${c.key}.txt`,'utf8');expect(text).toBe(c.reverse.readableText);expect(createHash('sha256').update(text).digest('hex')).toBe(c.reverse.transcriptSha256);expect(c.reverse.readableText).toContain(catalogue.question);}
 });
 it('retains historical selection and marks only the private reference edition current',()=>{
  expect(selectedEdition(null,tree)).toBe(243);for(let n=234;n<=243;n++)expect(selectedEdition(String(n),tree)).toBe(n);
  expect(tree.editions.find(e=>e.number===242)?.state).toBe('PREVIOUS');expect(tree.editions.filter(e=>e.state==='CURRENT / OPEN')).toHaveLength(1);
 });
 it('does not add account, vote, reward, upload or backend calls',()=>{
  const source=readFileSync('public/tetol/circle-235/pre-fire/runtime/companion-frames-243.js','utf8');expect(source).toContain("from '/council/circle-239/living-frame.js'");expect(source).not.toMatch(/supabase|\.rpc\(|\.insert\(|\.update\(|issueReward|cast_influence_vote|upload\(/);
 });
});
