/** Everything that leaves the game: the challenge link, the words for a post and the picture card. */
const LIVE = 'https://chetangoti.github.io/stillbreak/';
const site = () => (location.protocol === 'https:' ? location.origin + location.pathname : LIVE); // a copy opened from disk shares the public address
export const num = (n) => Math.round(n).toLocaleString('en-US');
/** Names come from links anyone can write, so only letters, digits and a little punctuation get through. */
export const clean = (s) => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
export function readChallenge(search) { const P = new URLSearchParams(search), n = P.get('beat') || ''; if (!/^\d{1,7}$/.test(n) || +n < 1) return null; return { score: +n, by: clean(P.get('by')) }; }
export function challengeLink(score, by) { const P = new URLSearchParams({ beat: String(score) }); if (by) P.set('by', by); return `${site()}?${P}`; }
export const their = (c) => (c.by ? `${c.by}'s ${num(c.score)}` : num(c.score));
export function words(d) { const best = d.best ? ` Best moment: ${d.best}.` : ''; return d.beaten ? `I beat ${their(d.beaten)} on STILLBREAK with ${num(d.score)} in 60 seconds.${best} Your turn:` : `${num(d.score)} points in 60 seconds on STILLBREAK.${best} Beat my score:`; }
export const intent = (text, url) => `https://twitter.com/intent/tweet?${new URLSearchParams({ text, url })}`;
/** "Backflip + Barspin + 3 more": long combinations have to fit on one line. */
export const brief = (t) => { const a = t.split(' + '); return a.length > 3 ? `${a.slice(0, 2).join(' + ')} + ${a.length - 2} more` : t; };

/** Wide screens make a 16:9 card, upright phones a 4:5 one. */
export const cardSize = (wide) => (wide ? [1600, 900] : [1080, 1350]);
/** The picture people post: the best moment, the score and where to beat it. */
export function card(to, shot, d) {
  const W = (to.width = shot.width), H = (to.height = shot.height), wide = W > H, x = to.getContext('2d'), m = wide ? 84 : 72, room = wide ? W * 0.56 : W - m * 2; x.drawImage(shot, 0, 0);
  const shade = (g, a) => { for (const [p, o] of a) g.addColorStop(p, `rgba(5,24,27,${o})`); x.fillStyle = g; x.fillRect(0, 0, W, H); };
  if (wide) shade(x.createLinearGradient(0, 0, W * 0.72, 0), [[0, 0.88], [0.45, 0.6], [1, 0]]); else shade(x.createLinearGradient(0, H * 0.42, 0, H), [[0, 0], [0.42, 0.72], [1, 0.94]]); shade(x.createLinearGradient(0, 0, 0, H * 0.24), [[0, 0.5], [1, 0]]);
  const line = (t, y, px, font, color) => { let s = px; do { x.font = font.replace('$', s); } while (x.measureText(t).width > room && (s -= 2) > 18); x.fillStyle = color; x.fillText(t, m, y); }; x.textBaseline = 'alphabetic';
  const title = '400 $px Italiana, serif', body = '500 $px "Barlow Condensed", sans-serif', bold = '600 $px "Barlow Condensed", sans-serif', cream = '#f5ead2', dim = '#d3ccb6';
  line('Stillbreak', m + 46, wide ? 72 : 76, title, cream); const b = H - m;
  line(d.name ? `${d.name} scored` : 'I scored', b - (wide ? 424 : 440), 50, bold, cream); line(num(d.score), b - 232, wide ? 236 : 260, title, cream); line('in 60 seconds', b - 146, 50, bold, cream);
  line(d.beaten ? `That beats ${their(d.beaten)}` : d.best ? `Best moment: ${d.best}` : ' ', b - 82, 40, body, '#ffb45c'); line(`Beat it at ${site().replace(/^https:\/\/|\/$/g, '')}`, b, 38, body, dim); return to;
}
