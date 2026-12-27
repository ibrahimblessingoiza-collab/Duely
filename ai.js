// AI assistant.
//  - Live app (Firebase connected): Gemini through Firebase AI Logic. No API key in the code;
//    Firebase holds it. Can also generate mockup images.
//  - Claude preview: Claude answers through the page's "sample" capability (text + reading images).
//  - Neither: AI buttons explain how to switch it on.

import { MODE, firebaseApp } from './store';
import { FORMATS, fmtDate } from './logic';
import { dataUrlToJpegBlob } from './files';

// Model names change over time: override in .env without touching code.
const TEXT_MODEL = import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash';          // no billing needed
const IMAGE_MODEL = import.meta.env.VITE_GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image'; // needs Blaze billing

let backendP = null;
let gem = null;

export function aiBackend() {
  if (backendP) return backendP;
  backendP = (async () => {
    if (MODE === 'firebase') {
      try {
        const { getAI, getGenerativeModel, GoogleAIBackend, ResponseModality } = await import('firebase/ai');
        const ai = getAI(firebaseApp(), { backend: new GoogleAIBackend() });
        gem = {
          text: getGenerativeModel(ai, { model: TEXT_MODEL }),
          image: getGenerativeModel(ai, { model: IMAGE_MODEL, generationConfig: { responseModalities: [ResponseModality.TEXT, ResponseModality.IMAGE] } }),
        };
        return 'gemini';
      } catch { /* fall through */ }
    }
    try {
      if (!window.claude?.use) return null;
      const s = await Promise.race([window.claude.use('sample'), new Promise((r) => setTimeout(() => r(null), 15000))]);
      if (s) { window.__duelySample = s; return 'claude'; }
    } catch { /* none */ }
    return null;
  })();
  return backendP;
}

const blobToB64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

function parseJson(text) {
  const t = String(text || '').replace(/```(json)?/g, '');
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('The AI did not return the expected format. Try again.');
  const open = t[start], close = open === '{' ? '}' : ']';
  const end = t.lastIndexOf(close);
  return JSON.parse(t.slice(start, end + 1));
}

// Core call. images: array of data URLs.
export async function ask(prompt, { images = [], json = false, onText } = {}) {
  const b = await aiBackend();
  if (!b) throw Object.assign(new Error('AI is not switched on yet. It works in the Claude preview, and in the live app once Firebase AI Logic is enabled.'), { code: 'no_ai' });
  const blobs = await Promise.all(images.slice(0, 4).map((d) => dataUrlToJpegBlob(d)));
  const full = json ? `${prompt}\n\nReply with JSON only, no commentary and no code fences.` : prompt;
  let text;
  if (b === 'gemini') {
    const parts = [full, ...(await Promise.all(blobs.map(async (bl) => ({ inlineData: { mimeType: 'image/jpeg', data: await blobToB64(bl) } }))))];
    try {
      const r = await gem.text.generateContent(parts);
      text = r.response.text();
    } catch (e) {
      const m = String(e?.message || e);
      if (/app.?check|attestation|401|403/i.test(m)) throw new Error('AI was blocked by App Check. Finish Step 5 of the Firebase guide (reCAPTCHA key, or a debug token when testing on your computer).');
      if (/quota|429|exhaust/i.test(m)) throw new Error('Gemini free-tier limit reached for now. Try again in a minute.');
      throw new Error('AI request failed: ' + m.slice(0, 160));
    }
  } else {
    const s = window.__duelySample;
    const opts = { modelTier: 'default' };
    if (blobs.length) opts.images = blobs;
    if (onText) opts.onText = ({ text: tx }) => onText(tx);
    try {
      const r = await s(full, opts);
      text = r.text;
    } catch (e) {
      if (e?.code === 'not_granted') throw new Error('AI permission was declined in this preview.');
      if (e?.code === 'rate_limited') throw new Error('Too many AI requests just now. Wait a minute and try again.');
      throw new Error(e?.message || 'AI request failed.');
    }
  }
  return json ? parseJson(text) : text;
}

export async function canGenerateImages() { return (await aiBackend()) === 'gemini'; }

export async function generateImage(prompt, images = []) {
  if ((await aiBackend()) !== 'gemini') throw new Error('Image generation needs the live app with Gemini connected.');
  const blobs = await Promise.all(images.slice(0, 3).map((d) => dataUrlToJpegBlob(d)));
  const parts = [prompt, ...(await Promise.all(blobs.map(async (bl) => ({ inlineData: { mimeType: 'image/jpeg', data: await blobToB64(bl) } }))))];
  const r = await gem.image.generateContent(parts);
  const img = r.response.inlineDataParts?.()?.[0]?.inlineData;
  if (!img) throw new Error('No image came back. Try rewording.');
  return `data:${img.mimeType};base64,${img.data}`;
}

/* ------------------------------------------------------------------ */
/* Designer-specific prompts                                           */
/* ------------------------------------------------------------------ */
function context(task, client) {
  return [
    `CLIENT: ${client?.name || 'Personal / no client'}`,
    client?.industry && `Industry: ${client.industry}`,
    client?.tone && `Brand tone: ${client.tone}`,
    client?.brief && `Brief: ${client.brief}`,
    client?.brandColors && `Brand colours: ${client.brandColors}`,
    client?.brandFonts && `Brand fonts: ${client.brandFonts}`,
    client?.designGuide && `Client design guide: ${client.designGuide}`,
    '',
    `DELIVERABLE: ${task.title}`,
    `Format: ${FORMATS[task.format]?.label || task.format}`,
    task.platform && `Platform: ${task.platform}`,
    task.postDate && `Post date: ${fmtDate(task.postDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`,
    task.copy && `Copy / on-design text from the social media manager: ${task.copy}`,
    task.caption && `Caption: ${task.caption}`,
    task.designNotes && `Design notes from the content calendar: ${task.designNotes}`,
    task.notes && `Designer's notes: ${task.notes}`,
  ].filter(Boolean).join('\n');
}

const ROLE = 'You are a senior social media graphic designer and copywriter helping a freelance designer deliver on time. Be specific, practical and on-brand. Write in clear British English. Never use em dashes.';

export function suggestCopy(task, client) {
  const shape = task.format === 'carousel'
    ? '{"slides":[{"slide":1,"headline":"...","body":"..."}],"note":"one line on the flow"} with 5 to 8 slides: slide 1 is a scroll-stopping hook, last slide is a clear call to action'
    : task.format === 'motion'
      ? '{"scenes":[{"time":"0-3s","onScreenText":"...","visual":"..."}],"note":"..."} covering 15 to 30 seconds, first 2 seconds must hook'
      : '{"options":[{"headline":"...","subtext":"...","cta":"..."}]} with 3 options; headlines under 8 words';
  return ask(`${ROLE}\n\nThe social media manager has not provided the on-design copy for this piece. Write the text that goes ON the design (not the caption).\n\n${context(task, client)}\n\nReturn JSON shaped like ${shape}.`, { json: true });
}

export function captions(task, client) {
  const n = task.format === 'single' ? 4 : 2;
  return ask(`${ROLE}\n\nWrite ${n} distinct caption options for this post, each with a different angle (e.g. story, value, direct offer, question). Match the brand tone and the platform's style. Include 3 to 6 relevant hashtags per caption where the platform suits it.\n\n${context(task, client)}\n\nReturn JSON: {"captions":[{"angle":"...","text":"..."}]}`, { json: true });
}

export function designDirection(task, client, inspoImages = []) {
  return ask(`${ROLE}\n\nGive visual direction for this deliverable so the designer can start immediately.${inspoImages.length ? ' The attached images are the designer\'s inspiration: say what to borrow from them and how to make it on-brand.' : ''}\n\n${context(task, client)}\n\nReturn JSON: {"concept":"one sentence big idea","layout":"...","colours":"use the brand colours with hex codes","typography":"...","imagery":"...","${task.format === 'motion' ? 'motion' : 'details'}":"...","sizes":["e.g. 1080x1350 (4:5)"],"avoid":["..."],"quickWin":"the fastest way to build this in under the time estimate"}`, { json: true, images: inspoImages });
}

export const PROMPT_TOOLS = ['Nano Banana (Gemini)', 'Midjourney', 'Ideogram', 'Adobe Firefly', 'ChatGPT image', 'Kling / Runway (motion)'];

export function imagePrompt(task, client, inspoImages = [], tool = 'Nano Banana (Gemini)') {
  return ask(`${ROLE}\n\nWrite an AI image${task.format === 'motion' ? '/video' : ''} generation prompt for ${tool} that recreates the look and feel of the attached inspiration${inspoImages.length ? '' : ' (no image attached: work from the brief)'} but adapted to this client and deliverable. Describe subject, composition, lighting, colour palette (brand hex codes), style, camera/lens if photographic, aspect ratio, and leave clear space for text. Do not ask the AI to render long text. Follow ${tool}'s prompt conventions (e.g. Midjourney parameters like --ar).\n\n${context(task, client)}\n\nReturn JSON: {"prompt":"...","negative":"things to avoid, or empty","aspectRatio":"...","tips":["..."]}`, { json: true, images: inspoImages });
}

export async function mockupSvg(task, client, inspoImages = []) {
  const size = task.format === 'motion' || /tiktok|reel|story/i.test(task.platform || '') ? [1080, 1920] : task.format === 'carousel' ? [1080, 1350] : [1080, 1350];
  const text = await ask(`${ROLE}\n\nDesign a layout mockup for this deliverable as a single self-contained SVG, viewBox="0 0 ${size[0]} ${size[1]}". ${task.format === 'carousel' ? 'Show the cover slide.' : task.format === 'motion' ? 'Show the key frame.' : ''} Use the brand colours, a strong type hierarchy with the real headline text, shapes, gradients and simple vector illustration or labelled grey photo placeholders where photography would go. Make it look like a finished, modern social post, not a wireframe. Fonts: use font-family="Inter, Arial, sans-serif" or similar generic families. No external images, no scripts, no foreignObject.${inspoImages.length ? ' Borrow the composition and mood from the attached inspiration.' : ''}\n\n${context(task, client)}\n\nReply with only the SVG markup, starting with <svg.`, { images: inspoImages });
  const m = text.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new Error('The mockup did not come back as an image. Try again.');
  return m[0].replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
}

export function adaptInspiration(image, note, client) {
  return ask(`${ROLE}\n\nThe designer saved this as inspiration${note ? ` with the note: "${note}"` : ''}. Explain how to adapt it for the client below.\n\n${context({ title: 'Inspiration adaptation', format: 'single' }, client)}\n\nReturn JSON: {"whatWorks":"why this inspiration works","adaptation":"how to make it on-brand for this client","copyIdeas":["3 headline ideas"],"visualDirection":"layout, colours (hex), type, imagery","bestFormat":"single|carousel|motion and why","bestTiming":"day/time and a content moment it suits","suggestedTitle":"short task title"}`, { json: true, images: image ? [image] : [] });
}

export function mapSheetWithAI(headers, sampleRows) {
  return ask(`You are mapping a social media content calendar spreadsheet into fields. Headers (by index): ${JSON.stringify(headers)}.\nFirst rows: ${JSON.stringify(sampleRows.slice(0, 12))}\n\nFields: date (post/publish date), platform, format (single image / carousel / video / reel etc.), title (topic, theme, idea, content pillar), copy (text that goes on the design, headline, slide text), caption (the post caption), designNotes (visual direction, design brief, references, notes to designer), link (reference or inspiration link), client (brand name), time (posting time).\nReturn JSON mapping each field to a column index or null, e.g. {"date":0,"platform":2,"format":3,"title":1,"copy":4,"caption":5,"designNotes":6,"link":null,"client":null,"time":null,"dateOrder":"DMY or MDY"}`, { json: true });
}

export function classifyFormats(items) {
  return ask(`Classify each social media content item as "single" (single static image/graphic), "carousel" (multi-slide), "motion" (video, reel, animation, motion graphic) or "skip" (not a design task, e.g. a text-only tweet or live session). Items: ${JSON.stringify(items)}\nReturn JSON array of the same length, like ["single","carousel",...].`, { json: true });
}

export function brandGuideFromSheet(text) {
  return ask(`This text comes from a tab of a client's content calendar spreadsheet that seems to hold brand or design guidelines. Summarise it into a short, practical design guide for the graphic designer: colours (hex), fonts, logo rules, tone, do's and don'ts, sizes. Use plain lines, no markdown headings.\n\n${text.slice(0, 6000)}`);
}
