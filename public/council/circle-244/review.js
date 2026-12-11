import { LivingFrame239 } from '../circle-239/living-frame.js';
import { loadEdition } from './edition.js';
import { appendLearningNotes } from './learning-notes.js';

async function renderReview() {
  const { question, companions } = await loadEdition();

  class Circle244PreviewFrame extends LivingFrame239 {
    async loadReverse(key) {
      return companions.find(item => item.key === key)?.reverse;
    }

    appendLibraryLinks(container, key) { appendLearningNotes(container, companions.find(item => item.key === key)); }
  }

  customElements.define('circle-244-preview-frame', Circle244PreviewFrame);
  document.querySelector('#question').textContent = question || 'Weekly inquiry awaiting curatorial approval.';
  document.querySelector('#notice').textContent =
    'Explore seven portraits and three reflection folios. Turn any frame for its learning folio and readable transcript.';
  const list = document.querySelector('#companions');
  for (const companion of companions) {
    const item = document.createElement('li');
    item.id = companion.key;
    const heading = document.createElement('h2');
    heading.textContent = companion.label;
    heading.tabIndex = -1;
    const detail = document.createElement('p');
    detail.textContent = companion.author ? companion.kind + ' · ' + companion.author : companion.kind;
    const frame = document.createElement('circle-244-preview-frame');
    frame.setAttribute('label', companion.label);
    frame.setAttribute('companion-key', companion.key);
    frame.setAttribute('front', companion.artwork);
    frame.setAttribute('front-alt', companion.alt);
    item.append(heading, detail);
    if (companion.frontReflection) {
      const reflection = document.createElement('p');
      reflection.textContent = companion.frontReflection;
      item.append(reflection);
    }
    item.append(frame);
    list.append(item);
  }

  const linkedSeat = document.getElementById(location.hash.slice(1));
  if (linkedSeat && linkedSeat.parentElement === list) {
    linkedSeat.querySelector('h2')?.focus({preventScroll: true});
    linkedSeat.scrollIntoView({block: 'start'});
  }
}

renderReview().catch(() => {
  document.querySelector('#notice').textContent = 'The companion folios are temporarily unavailable.';
});
