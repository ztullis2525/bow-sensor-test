// Reads a screenshot with Claude. Only runs when you ask for it, on pictures you chose.
const Anthropic = require('@anthropic-ai/sdk');

const KINDS = ['weapon', 'ammo', 'magazine', 'armor', 'rig', 'helmet', 'headset', 'backpack', 'medkit', 'bleed',
  'painkiller', 'surgery', 'grenade', 'other'];
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const JOBS = {
  gear: {
    prompt: `These are Escape from Tarkov screenshots of one player's stash or inventory, possibly several scroll positions of the same stash.
List every item you can identify, worn, in containers and in the stash.
- label: the short name exactly as printed on the item's cell. Empty if none is readable.
- fullName: the item's full English name as the game writes it.
- count: the stack number printed on the cell, or 1. Add up separate cells of the same item.
- When screenshots overlap, count each item once.
- Leave out anything you cannot identify. Do not guess at items you cannot see.`,
    schema: obj({ items: { type: 'array', items: obj({ label: { type: 'string' }, fullName: { type: 'string' },
      kind: { type: 'string', enum: KINDS }, count: { type: 'integer' } }) } }),
  },
  tasks: {
    prompt: `These are Escape from Tarkov screenshots of a player's task list.
List the name of every task shown as active or in progress, exactly as written, including any "Part 1" style number.
Leave out tasks shown as completed, failed, locked, or available but not yet accepted.`,
    schema: obj({ tasks: { type: 'array', items: { type: 'string' } } }),
  },
};

async function readShots(job, images, apiKey) {
  const { prompt, schema } = JOBS[job];
  const client = new Anthropic({ apiKey });
  let msg;
  try {
    msg = await client.beta.messages.stream({
      model: 'claude-opus-5-6',
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: [
        ...images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
        { type: 'text', text: prompt },
      ] }],
    }).finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude did not accept that API key. Check it in Settings.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude is busy with your account right now. Try again in a minute.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Claude. Check your internet connection.');
    if (e instanceof Anthropic.APIError) throw new Error(`Claude returned an error: ${e.message}`);
    throw e;
  }
  if (msg.stop_reason === 'max_tokens') throw new Error('Too much to read at once. Try fewer screenshots.');
  if (msg.stop_reason !== 'end_turn') throw new Error('The screenshot could not be read. Try again.');
  return JSON.parse(msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

module.exports = { readShots };
