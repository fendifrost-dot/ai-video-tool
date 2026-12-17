/**
 * The level of an <audio> element in the preview. `element.volume` cannot go over 1 and iPhones ignore it, so the
 * element plays through a Web Audio gain where the browser has one, and through `volume` where it does not.
 * An element given to this must have crossOrigin set before its src, or the browser plays it as silence.
 */
let context: AudioContext | null = null;
const gains = new WeakMap<HTMLMediaElement, GainNode>();

function gainNode(el: HTMLMediaElement): GainNode | null {
  const known = gains.get(el);
  if (known) return known;
  if (typeof AudioContext === "undefined") return null;
  context ??= new AudioContext();
  const node = context.createGain();
  context.createMediaElementSource(el).connect(node).connect(context.destination);
  gains.set(el, node);
  return node;
}

export function setElementGain(el: HTMLMediaElement | null, gain: number, playing: boolean): void {
  if (!el) return;
  const node = gainNode(el);
  if (!node || !context) {
    el.volume = Math.min(1, Math.max(0, gain));
    return;
  }
  // browsers start the context suspended until the page is clicked; Play is that click
  if (playing && context.state === "suspended") void context.resume().catch(() => undefined);
  // a short glide, so a level that changes every frame does not click
  node.gain.setTargetAtTime(gain, context.currentTime, 0.01);
}
