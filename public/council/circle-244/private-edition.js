
const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function isPrivateReview(where = location) {
  return loopback.has(where.hostname) && new URLSearchParams(where.search).get('review244') === '1';
}

export const reviewEdition = {
  number: 244,
  state: 'PRIVATE REVIEW',
  canopy: '/council/circle-244/index.html?review244=1'
};
