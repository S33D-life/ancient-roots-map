export const root='/council/circle-243/';
export function reviewHost(where=location) {return ['127.0.0.1','localhost','[::1]'].includes(where.hostname);}
export function validateEdition(data, where=location) {
  if(data?.number!==243 || data.fire!==null || data.companions?.length!==10) throw new Error('Circle 243 manifest unavailable');
  if(data.publicationApproved!==true && !(reviewHost(where) && data.status==='PRIVATE_REVIEW' && data.assetsReady===true)) throw new Error('Circle 243 is awaiting release approval');
  for(const [index,item] of data.companions.entries()) {
    if(item.order!==index+1 || item.id!=='c243-'+item.key || item.artwork!==root+item.key+'-front.webp' || item.reverse?.artwork!==root+item.key+'.webp' || !item.reverse.readableText?.trim()) throw new Error('Circle 243 pair unavailable');
  }
  return data;
}
export async function loadEdition() {const r=await fetch(root+'catalogue.json',{cache:'no-store'});if(!r.ok)throw new Error('Circle 243 unavailable');return validateEdition(await r.json());}
