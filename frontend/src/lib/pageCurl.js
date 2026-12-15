/**
 * Page qui tourne (prototype validé au doigt, `.scratch/effet-page/prototype.html`).
 *
 * Géométrie en coordonnées « locales » : u va de la reliure (u = 0) vers le
 * bord libre, v le long de la reliure. En horizontal, u = x ; en vertical
 * (reliure en haut), u = y.
 * G : point du papier saisi, page à plat. P : là où il se trouve maintenant.
 * La partie saisie se replie le long de la médiatrice de G et P ; à plat,
 * P = G ; page tournée, P = (−G.u, G.v).
 */

export const toScreen = (horizontal, u, v) => (horizontal ? [u, v] : [v, u]);
export const toLocal = (horizontal, x, y) => (horizontal ? { u: x, v: y } : { u: y, v: x });

/** Avancement de 0 (à plat) à 1 (tournée). */
export const curlProgress = (G, P) => Math.min(1, Math.max(0, (G.u - P.u) / (2 * G.u)));

/**
 * Le papier est tenu à la reliure : un point ne s'éloigne pas des deux coins
 * de la reliure plus que sa distance d'origine.
 */
export const constrainCurl = (P, G, LH) => {
  const anchors = [{ u: 0, v: 0 }, { u: 0, v: LH }];
  const p = { ...P };
  for (let k = 0; k < 3; k += 1) {
    anchors.forEach((A) => {
      const r = Math.hypot(G.u - A.u, G.v - A.v);
      const dx = p.u - A.u;
      const dy = p.v - A.v;
      const d = Math.hypot(dx, dy);
      if (d > r) {
        p.u = A.u + (dx * r) / d;
        p.v = A.v + (dy * r) / d;
      }
    });
  }
  return p;
};

/** Garde le côté (X − M)·n ≤ 0 (sign = 1) ou > 0 (sign = −1) d'un polygone. */
const clipHalf = (poly, M, n, sign) => {
  const out = [];
  const d = (p) => sign * ((p.u - M.u) * n.u + (p.v - M.v) * n.v);
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = d(a);
    const db = d(b);
    if (da <= 0) out.push(a);
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push({ u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t });
    }
  }
  return out;
};

const EMPTY_CLIP = 'polygon(0 0, 0 0, 0 0)';

const polyCss = (horizontal, poly) =>
  poly.length < 3
    ? EMPTY_CLIP
    : `polygon(${poly
        .map((p) => {
          const [x, y] = toScreen(horizontal, p.u, p.v);
          return `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        })
        .join(',')})`;

/**
 * Tout ce qu'il faut pour dessiner le pli :
 * - keepClip : partie encore à plat de la page qui tourne ;
 * - flapClip + flapMatrix : le dos de la page (rabat), réfléchi le long du pli ;
 * - le reste sert aux ombres.
 */
export const curlGeometry = ({ G, P, LW, LH, horizontal }) => {
  const du = G.u - P.u;
  const dv = G.v - P.v;
  const len = Math.hypot(du, dv);
  if (len < 0.5) return { flat: true };
  const n = { u: du / len, v: dv / len };
  const M = { u: (G.u + P.u) / 2, v: (G.v + P.v) / 2 };
  const rect = [
    { u: 0, v: 0 },
    { u: LW, v: 0 },
    { u: LW, v: LH },
    { u: 0, v: LH },
  ];
  const keep = clipHalf(rect, M, n, 1);
  const fold = clipHalf(rect, M, n, -1);
  const [mx, my] = toScreen(horizontal, M.u, M.v);
  const [nx, ny] = toScreen(horizontal, n.u, n.v);
  const md = mx * nx + my * ny;
  return {
    flat: false,
    horizontal,
    M,
    n,
    len,
    fold,
    mx,
    my,
    nx,
    ny,
    keepClip: polyCss(horizontal, keep),
    flapClip: polyCss(horizontal, fold),
    flapMatrix: `matrix(${1 - 2 * nx * nx},${-2 * nx * ny},${-2 * nx * ny},${1 - 2 * ny * ny},${2 * md * nx},${2 * md * ny})`,
    LW,
  };
};

/**
 * Ombres du pli sur un canvas qui couvre la scène : ombre portée sur la page
 * du dessous, courbure du rabat, ombre du rabat sur la page encore à plat.
 * (ox, oy) : position de la page dans la scène.
 */
export const drawCurlShadows = (ctx, geo, { width, height, dpr, ox, oy, progress }) => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!geo || geo.flat || geo.fold.length < 3) return;
  const { M, n, fold, mx, my, nx, ny, len, horizontal, LW } = geo;
  const k = Math.sin(Math.PI * Math.min(1, progress * 1.15));
  const reach = Math.min(LW * 0.28, len * 0.55) + 8;
  ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);

  const path = (reflect, keepPath) => {
    if (!keepPath) ctx.beginPath();
    fold.forEach((p, i) => {
      let { u, v } = p;
      if (reflect) {
        const d = (u - M.u) * n.u + (v - M.v) * n.v;
        u -= 2 * d * n.u;
        v -= 2 * d * n.v;
      }
      const [x, y] = toScreen(horizontal, u, v);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
  };

  // Ombre portée sur la page du dessous, le long du pli.
  ctx.save();
  path(false);
  ctx.clip();
  let g = ctx.createLinearGradient(mx, my, mx + nx * reach, my + ny * reach);
  g.addColorStop(0, `rgba(0,0,0,${0.42 * k})`);
  g.addColorStop(0.35, `rgba(0,0,0,${0.16 * k})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-ox, -oy, width, height);
  ctx.restore();

  // Courbure du rabat : sombre au pli, reflet, puis légère ombre vers le bord.
  ctx.save();
  path(true);
  ctx.clip();
  const far = Math.min(len, LW) + 1;
  g = ctx.createLinearGradient(mx, my, mx - nx * far, my - ny * far);
  g.addColorStop(0, `rgba(0,0,0,${0.22 * k})`);
  g.addColorStop(0.12, `rgba(255,255,255,${0.18 * k})`);
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, `rgba(0,0,0,${0.1 * k})`);
  ctx.fillStyle = g;
  ctx.fillRect(-ox, -oy, width, height);
  ctx.restore();

  // Ombre du rabat sur ce qui l'entoure.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-ox, -oy, width, height);
  path(true, true);
  ctx.clip('evenodd');
  ctx.shadowColor = `rgba(0,0,0,${0.3 * k})`;
  ctx.shadowBlur = 14 * dpr;
  ctx.fillStyle = '#000';
  path(true);
  ctx.fill();
  ctx.restore();
};

/** Dos de la page : l'encre se devine à travers le papier. À appeler après avoir dessiné la page. */
export const coverAsVerso = (ctx, width, height) => {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(120,110,90,0.05)';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
};
