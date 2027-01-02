// Isolated adapter. Trusted session, Field eligibility and private media services
// are explicit dependencies. No production endpoint or browser database role.
import {createHash} from 'node:crypto';
export async function submit({verifySession, approveEncounter, vault, transaction}, request) {
  const actor = await verifySession();
  const {id, owner, body, photoHash, photo} = request;
  if (!actor || actor !== owner || !id || (await approveEncounter(actor,id,body)) !== true)
    throw Error('Field approval required');
  if (photoHash !== null) {
    if (!photo || createHash('sha256').update(photo).digest('hex') !== photoHash)
      throw Error('Original required');
  } else if (photo) throw Error('Unexpected photo');
  // Never upload under a public URL or replace another original. Private staging
  // may survive a failed transaction. Retry only for identical bytes and owner.
  if (photo && !(await vault.putAndVerify(actor,id,photoHash,photo)))
    throw Error('Private photo unconfirmed');
  // An interrupted transfer can outlast the session. Revalidate before admission.
  if (await verifySession() !== actor || await approveEncounter(actor,id,body) !== true)
    throw Error('Field approval expired');
  const saved = await transaction(actor,id,body,photoHash);
  if (saved?.id !== id || typeof saved.created!=='boolean') throw Error('Save unconfirmed');
  return {id,owner:actor,photoHash,created:saved.created};
}
