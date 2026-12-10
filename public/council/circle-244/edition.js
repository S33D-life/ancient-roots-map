
import { isPrivateReview } from './private-edition.js';

export const root = '/council/circle-244/';

export function validateEdition(data, where = location) {
  const preview = data?.status === 'PUBLIC_EDITION_CANDIDATE' &&
    data.publicationApproved === false && isPrivateReview(where);
  const published = data?.status === 'PUBLIC_EDITION_RELEASE' &&
    data.publicationApproved === true;
  if ((!preview && !published) || data.number !== 244 || data.fire !== null ||
      data.assetsReady !== true || data.companions?.length !== 10) {
    throw new Error('Circle 244 is available for private release review only');
  }
  for (const [index, item] of data.companions.entries()) {
    if (item.order !== index + 1 || item.id !== 'c244-' + item.key ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.key) ||
        item.artwork !== root + item.key + '-front.webp' ||
        item.reverse?.artwork !== root + item.key + '.webp' ||
        !(item.width > 0 && item.height > 0 && (item.width * 2 === item.height * 3 || item.width * 3 === item.height * 4)) ||
        !(item.reverse.width > 0 && item.reverse.height > 0 && item.reverse.width * 2 === item.reverse.height * 3) ||
        !item.reverse.readableText?.trim() || item.reverse.privateReview !== preview) {
      throw new Error('Circle 244 proof pair unavailable');
    }
  }
  return data;
}

export async function loadEdition() {
  const response = await fetch(root + 'catalogue.json', {cache: 'no-store'});
  if (!response.ok) throw new Error('Circle 244 proof catalogue unavailable');
  return validateEdition(await response.json());
}
