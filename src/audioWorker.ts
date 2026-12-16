/** Bundled as inline code by build.mjs. Build one cue at a time and transfer the
 * actual arrays so a long train or fanfare never has to be rendered during a frame. */
import { effects, type EffectId } from './score';

for (const id of Object.keys(effects) as EffectId[]) {
  const channels = effects[id].render();
  postMessage({ id, channels }, { transfer: channels.map(channel => channel.buffer) });
}
postMessage(null);
