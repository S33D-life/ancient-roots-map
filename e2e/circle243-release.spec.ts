import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {installBoundedTreeRendering,drawTreeFrame} from './fixtures/bounded-tree-rendering';
import {disconnectedTransport} from './fixtures/circle237-disconnected-transport';
const circle=JSON.parse(readFileSync('public/council/circle-243/catalogue.json','utf8'));
test.beforeEach(async({context})=>{
 await context.addInitScript(disconnectedTransport);
 await context.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
});
for(const width of [320,390,1440])test(`243: ten contained front/reverse pairs and transcripts at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/council/circle-243/index.html');await expect(page.locator('#question')).toHaveText(circle.question);
 for(const [i,c] of circle.companions.entries()){
  const f=page.locator('circle-243-preview-frame').nth(i),im=f.locator('img');await im.evaluate((v:HTMLImageElement)=>v.decode());const front=await im.boundingBox();expect(front!.width/front!.height).toBeCloseTo(c.width/c.height,2);
  await f.getByRole('button',{name:'Reveal reverse of '+c.label}).focus();await page.keyboard.press('Space');await expect(im).toHaveAttribute('src',c.reverse.artwork);await im.evaluate((v:HTMLImageElement)=>v.decode());const back=await im.boundingBox();expect(back!.width/back!.height).toBeCloseTo(c.reverse.width/c.reverse.height,2);
  await f.getByText('Read the reverse as text',{exact:true}).click();await expect(f.locator('pre')).toHaveText(c.reverse.readableText);await expect(im).toHaveCSS('animation-name','none');await f.getByRole('button',{name:'Return to front of '+c.label}).click();await expect(im).toHaveAttribute('src',c.artwork);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('243 original renderer: ten real front/back textures, 242 round-trip and Staff Room',async({page})=>{
 test.setTimeout(90_000);await page.setViewportSize({width:1440,height:1000});await installBoundedTreeRendering(page);await page.emulateMedia({reducedMotion:'reduce'});
 await page.addInitScript(()=>{window.requestAnimationFrame=cb=>window.setTimeout(()=>cb(performance.now()),250);window.cancelAnimationFrame=id=>clearTimeout(id);});
 await page.goto('/tetol/circle-235/pre-fire/tetol.html?circle=243#staff');await page.waitForFunction(()=>!!(document.querySelector('three-d-stage') as HTMLElement & {_renderer?:unknown})?._renderer);await page.waitForFunction(()=>!!(window as Window & {__tetol?:unknown}).__tetol);await expect(page.getByRole('heading',{name:'Staff Room',exact:true})).toBeAttached();await drawTreeFrame(page);
 await page.locator('#council-time-tree select').selectOption('243');await page.waitForFunction(()=>!!(document.querySelector('three-d-stage') as HTMLElement & {_scene?:unknown})?._scene);
 for(const c of circle.companions){
  await page.locator(`#panel button[data-go="${c.id}"]`).click();const f=page.locator('council-243-frame');
  for(const side of ['front','reverse']){
   if(side==='reverse')await f.getByRole('button',{name:'Reveal reverse of '+c.label}).click();
   await page.waitForFunction(({id,artwork})=>{const stage=document.querySelector('three-d-stage') as HTMLElement & {_scene:{getObjectByName:(name:string)=>{material:{map?:{image?:{src?:string}}}}}};return stage._scene.getObjectByName(id+'_artwork')?.material.map?.image?.src?.endsWith(artwork);},{id:c.id,artwork:side==='front'?c.artwork:c.reverse.artwork});await drawTreeFrame(page);
  }
  await page.getByRole('button',{name:'Return to the Council Deck',exact:true}).click();
 }
 await page.getByRole('link',{name:'← Previous Circle',exact:true}).click();await expect(page.locator('#brandline')).toContainText('242 · PREVIOUS');await drawTreeFrame(page);
 await page.getByRole('link',{name:'Next Circle →',exact:true}).click();await expect(page.locator('#brandline')).toContainText('243 · CURRENT / OPEN');await drawTreeFrame(page);await page.goBack();await expect(page.locator('#brandline')).toContainText('242 · PREVIOUS');
});
