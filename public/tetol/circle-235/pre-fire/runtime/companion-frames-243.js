import '/council/circle-243/frame.js';
import { loadEdition, root } from '/council/circle-243/edition.js';
import { connectLivingScene, spatialSide } from '/council/circle-239/living-frame.js';

export function connectLivingFrames(scene) {
  connectLivingScene(scene, {element:'council-243-frame', reverseRoot:root, extension:'webp'});
}

export async function installCompanionFrames(D) {
  const circle = await loadEdition();
  const companions = circle.companions;
  // Reuse the earlier Council guard: the opening quiet question must not disable
  // the real panel buttons or #grab. Scope this to the loaded 243 edition only.
  const style = document.createElement('style');
  style.textContent = 'body.grace-p.g-arriving aside#panel,body[data-q] aside#panel #grab,body[data-q] aside#panel .pbody>*{opacity:1!important;pointer-events:auto!important}';
  document.head.append(style);
  D.nodes.c243 = {...D.nodes.c233, name:'Circle 243', circle:243, parent:'croom', question:circle.question, actions:[], relations:[], lives:[]};
  D.council.circles[243] = {node:'c243', number:243, status:'open', companions:companions.map((item, index) => {
    D.nodes[item.id] = {...D.nodes.yewc233, name:item.label, sub:item.kind, circle:243, parent:'croom',
      purpose:'Circle 243 companion', actions:[], relations:[], lives:[]};
    return {id:item.id, kind:item.kind, seat:Math.PI/2+index*Math.PI/5,
      repr:{form:'circleFrame', artwork:item.artwork, width:item.width, height:item.height, frameFamily:'yew'}};
  })};
  D.council.active = 243;
  D.council.current = 'c243';
  D.circleFrameCompanions = companions;
  Object.assign(D.council.place, {name:'Circle 243 Fire', sub:'No scheduled gathering'});
  Object.assign(D.nodes.live_fire, {circle:243, parent:'croom', name:'The Fire · Circle 243', sub:'No scheduled Fire', question:null, actions:[], lives:[], where:[], relations:[]});
  Object.assign(D.nodes.seat_you, {circle:243, parent:'croom', name:'A place to pause', actions:[], relations:[]});
  Object.assign(D.nodes.croom, {question:circle.question, purpose:'No scheduled Fire.', actions:[], lives:[],
    relations:companions.map(item => ({to:item.id, dim:'place', text:item.label}))});
}

export function companionPanel(D, id, esc) {
  const items = D.circleFrameCompanions;
  const item = items.find(entry => entry.id === id);
  if (!item && !['croom','c243','live_fire','seat_you'].includes(id)) return null;
  const button = (target, label) => `<button type="button" class="act" data-go="${esc(target)}">${esc(label)}</button>`;
  const content = item
    ? `<council-243-frame context="spatial" companion-key="${esc(item.key)}" label="${esc(item.label)}" front="${esc(item.artwork)}" front-alt="${esc(item.alt)}" side="${spatialSide(item.key)}"></council-243-frame>${button('croom','Return to the Council Deck')}`
    : id === 'live_fire' ? '<p>No scheduled gathering.</p>'+button('croom','Return to the Council Deck') : id === 'seat_you' ? button('croom','Return to the Council Deck') : button('live_fire','Visit the Fire')+items.map(entry => button(entry.id, entry.label)).join('');
  return `<button type="button" class="grab" id="grab" aria-expanded="false" aria-label="Explore Circle 243"><i></i></button>
    <div class="pbody"><h2 class="pname">${esc(item?.label ?? 'Circle 243')}</h2>
    <p class="psub">No scheduled Fire</p>
    ${D.nodes.c243.question && !item ? `<p>${esc(D.nodes.c243.question)}</p>` : ''}${item?.scientificName ? `<p><i>${esc(item.scientificName)}</i></p>` : ''}${content}
    <a href="/council/circle-243/index.html" class="act">Visit the 2D Circle 243</a></div>`;
}

export function buildCompanionPresence() { return null; }
