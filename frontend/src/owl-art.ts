// 猫头鹰「小序」
export type OwlState = 'idle' | 'read' | 'think' | 'alert' | 'happy' | 'ask' | 'sleep';

let N = 0;
const sp = (cls: string, x: number, y: number, s: number, dx: number, dy: number, color: string) =>
  `<path class="${cls}" style="--dx:${dx}px;--dy:${dy}px" fill="${color}" d="M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z"/>`;

/**
 * state: idle | read | think | alert | happy | ask | sleep
 * opts: follow（目光跟随鼠标） wave（悬停挥翅） label cls
 */
export function owl(size = 64, state: OwlState = 'idle') {
  const k = 'ow' + ++N;
  const eye = (
    s: 'l' | 'r',
    cx: number,
  ) => `<g class="o-eye ${s}"><circle cx="${cx}" cy="27" r="9.2" fill="#fff" stroke="url(#${k}r)" stroke-width="3.4"/>
<g clip-path="url(#${k}c${s})"><g class="o-pupil"><circle class="o-ink" cx="${cx + 1}" cy="28" r="3.8"/><circle cx="${cx + 2.5}" cy="26.3" r="1.3" fill="#fff"/></g>
<g class="o-glint"><rect x="${cx - 1.5}" y="15" width="3" height="24" fill="#fff" opacity=".9" transform="rotate(25 ${cx} 27)"/></g>
<rect class="o-lid" x="${cx - 10}" y="17" width="20" height="21" fill="url(#${k}b)"/></g>
<path class="o-happy" d="M${cx - 4} 29 Q${cx} 23 ${cx + 4} 29"/><path class="o-closed" d="M${cx - 4.5} 27 Q${cx} 31.5 ${cx + 4.5} 27"/></g>`;
  return `<svg class="owl ${state !== 'idle' ? 'is-' + state : ''} " viewBox="-6 -8 76 76" width="${size}" height="${size}" role="img" aria-label="小序">
<defs><linearGradient id="${k}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--o-b1)"/><stop offset="1" style="stop-color:var(--o-b2)"/></linearGradient>
<linearGradient id="${k}r" x1="0" y1="1" x2="1" y2="0"><stop offset="0" style="stop-color:var(--o-r1)"/><stop offset=".55" style="stop-color:var(--o-r2)"/><stop offset="1" style="stop-color:var(--o-r3)"/></linearGradient>
<linearGradient id="${k}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--o-s1)"/><stop offset="1" style="stop-color:var(--o-s2)"/></linearGradient>
<clipPath id="${k}cl"><circle cx="21.5" cy="27" r="7.5"/></clipPath><clipPath id="${k}cr"><circle cx="42.5" cy="27" r="7.5"/></clipPath></defs>
<g class="o-all"><ellipse class="o-shadow" cx="32" cy="62" rx="18" ry="2.2"/>
<g class="o-body"><ellipse class="o-wing l" cx="10.5" cy="40" rx="5" ry="11"/><ellipse class="o-wing r" cx="53.5" cy="40" rx="5" ry="11"/>
<path class="o-ear l" d="M14 20 L11 5 L25 13Z"/><path class="o-ear r" d="M50 20 L53 5 L39 13Z"/>
<rect x="8" y="10" width="48" height="49" rx="22" fill="url(#${k}b)"/><ellipse class="o-belly" cx="32" cy="47" rx="13" ry="9.5"/>
<path class="o-chev" d="M29 46 l3 3 l3-3 M29 51 l3 3 l3-3"/>
<g class="o-face"><path class="o-bridge" d="M29.5 27 H34.5"/>${eye('l', 21.5)}${eye('r', 42.5)}<path class="o-beak" d="M28.8 35.5 H35.2 L32 40.5Z"/></g></g>
<g class="o-star"><path d="M55 2.5 Q55 9 61.5 9 Q55 9 55 15.5 Q55 9 48.5 9 Q55 9 55 2.5Z" fill="url(#${k}s)"/></g>
<g class="o-alert"><circle class="bg" cx="56" cy="8" r="7"/><path class="fg" d="M56 4.2 V8.8"/><circle class="dot" cx="56" cy="11.7" r="1.15"/></g>
<g class="o-ask"><path d="M53 11.5 L51.5 16 L57 11.5"/><rect x="49" y="-1.5" width="15" height="13" rx="5"/><text x="56.5" y="8.4">?</text></g>
<g class="o-zz"><text x="54" y="13" font-size="8">z</text><text x="60.5" y="5" font-size="6">z</text></g>
<g class="o-confetti">${sp('c1', 32, 6, 3.2, -16, -14, '#FFC861')}${sp('c2', 32, 6, 2.6, 18, -12, '#FF7FA8')}${sp('c3', 32, 6, 2.4, -24, 2, '#7FE0B0')}${sp('c4', 32, 6, 2.8, 24, 4, '#8E7CF0')}</g>
</g></svg>`;
}

export function animateOwl(
  node: HTMLElement,
  state: OwlState = 'idle',
  { follow = false, wave = false } = {},
) {
  const svg = node.querySelector('svg');
  if (!svg) return;
  const drawing = svg;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pupils = drawing.querySelectorAll<SVGGElement>('.o-pupil');
  let frame = 0;
  let blinkEnd = 0;
  let effectEnd = 0;
  let pointerX = 0;
  let pointerY = 0;
  let clicks = 0;
  let clickedAt = 0;
  const blink = window.setInterval(() => {
    if (
      motion.matches ||
      document.hidden ||
      state === 'sleep' ||
      state === 'happy' ||
      Math.random() > 0.2
    )
      return;
    drawing.classList.add('blink');
    blinkEnd = window.setTimeout(() => drawing.classList.remove('blink'), 130);
  }, 1000);

  function followPointer(event: PointerEvent) {
    if (motion.matches || event.pointerType === 'touch') return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      const bounds = drawing.getBoundingClientRect();
      if (!bounds.width || bounds.bottom < 0 || bounds.top > window.innerHeight) return;
      const dx = pointerX - (bounds.left + bounds.width / 2);
      const dy = pointerY - (bounds.top + bounds.height * 0.45);
      const distance = Math.hypot(dx, dy) || 1;
      const move = (Math.min(1, distance / 240) * 2.3) / distance;
      pupils.forEach((pupil) => {
        pupil.style.transform = `translate(${dx * move}px, ${dy * move * 0.8}px)`;
      });
    });
  }

  function play(effect: 'is-wave' | 'is-turn') {
    if (motion.matches) return;
    window.clearTimeout(effectEnd);
    drawing.classList.remove('is-wave', 'is-turn');
    void drawing.getBoundingClientRect();
    drawing.classList.add(effect);
    effectEnd = window.setTimeout(() => drawing.classList.remove(effect), 1150);
  }

  const waveWing = () => play('is-wave');
  function turnHead() {
    const now = performance.now();
    clicks = now - clickedAt < 650 ? clicks + 1 : 1;
    clickedAt = now;
    if (clicks === 3) {
      clicks = 0;
      play('is-turn');
    }
  }
  const syncVisibility = () => node.toggleAttribute('data-paused', document.hidden);
  const resetGaze = () => pupils.forEach((pupil) => pupil.style.removeProperty('transform'));
  if (follow) window.addEventListener('pointermove', followPointer, { passive: true });
  if (wave) node.addEventListener('pointerenter', waveWing);
  node.addEventListener('click', turnHead);
  document.addEventListener('visibilitychange', syncVisibility);
  motion.addEventListener('change', resetGaze);
  syncVisibility();
  return () => {
    window.clearInterval(blink);
    window.clearTimeout(blinkEnd);
    window.clearTimeout(effectEnd);
    window.cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', followPointer);
    node.removeEventListener('pointerenter', waveWing);
    node.removeEventListener('click', turnHead);
    document.removeEventListener('visibilitychange', syncVisibility);
    motion.removeEventListener('change', resetGaze);
  };
}
