/** Stickers vectoriels fournis avec l'app (dessinés pour SeNote, sans droits d'auteur). */
const S = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
const ring = (fill, glyph) => `<circle cx="50" cy="50" r="44" fill="${fill}"/>${glyph}`;
const white = (d, w = 9) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const STICKERS = [
  { id: 'star', label: 'Étoile', svg: S('<path d="M50 8l12.3 26.6 29 3.4-21.5 19.8 5.8 28.7L50 72.8 24.4 86.5l5.8-28.7L8.7 38l29-3.4z" fill="#facc15" stroke="#eab308" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'heart', label: 'Cœur', svg: S('<path d="M50 88C20 66 8 48 8 32 8 19 18 10 30 10c8 0 15 4 20 11 5-7 12-11 20-11 12 0 22 9 22 22 0 16-12 34-42 56z" fill="#ef4444"/>') },
  { id: 'check', label: 'Validé', svg: S(ring('#22c55e', white('M30 52l14 14 27-30', 10))) },
  { id: 'cross', label: 'Faux', svg: S(ring('#ef4444', white('M34 34l32 32M66 34L34 66', 10))) },
  { id: 'question', label: 'Question', svg: S(ring('#3b82f6', white('M38 40c0-8 6-13 13-13s13 5 13 12c0 8-9 9-13 15v4', 8) + '<circle cx="51" cy="74" r="5.5" fill="#fff"/>')) },
  { id: 'exclaim', label: 'Important', svg: S('<path d="M50 9L94 86H6z" fill="#f59e0b" stroke="#d97706" stroke-width="3" stroke-linejoin="round"/>' + white('M50 38v24', 9) + '<circle cx="50" cy="74" r="5.5" fill="#fff"/>') },
  { id: 'bulb', label: 'Idée', svg: S('<path d="M50 8C32 8 20 21 20 37c0 11 6 18 12 25 3 4 4 7 4 11h28c0-4 1-7 4-11 6-7 12-14 12-25C80 21 68 8 50 8z" fill="#fde047" stroke="#eab308" stroke-width="3"/><rect x="36" y="78" width="28" height="7" rx="3.5" fill="#9ca3af"/><rect x="41" y="88" width="18" height="6" rx="3" fill="#9ca3af"/>') },
  { id: 'flag', label: 'Drapeau', svg: S('<rect x="22" y="10" width="7" height="82" rx="3.5" fill="#6b7280"/><path d="M29 14h50l-12 20 12 20H29z" fill="#ef4444"/>') },
  { id: 'pin', label: 'Repère', svg: S('<path d="M50 94S20 62 20 38a30 30 0 0160 0c0 24-30 56-30 56z" fill="#ef4444"/><circle cx="50" cy="38" r="12" fill="#fff"/>') },
  { id: 'book', label: 'Livre', svg: S('<path d="M10 20c14-6 28-6 40 2 12-8 26-8 40-2v62c-14-6-28-6-40 2-12-8-26-8-40-2z" fill="#60a5fa" stroke="#2563eb" stroke-width="3" stroke-linejoin="round"/><path d="M50 22v62" stroke="#2563eb" stroke-width="3"/>') },
  { id: 'pencil', label: 'Crayon', svg: S('<path d="M16 84l6-22L68 16l16 16-46 46z" fill="#fbbf24" stroke="#d97706" stroke-width="3" stroke-linejoin="round"/><path d="M16 84l6-22 16 16z" fill="#f3d5b5"/><path d="M68 16l16 16 6-6a8 8 0 000-11l-5-5a8 8 0 00-11 0z" fill="#f472b6"/>') },
  { id: 'clock', label: 'Horloge', svg: S('<circle cx="50" cy="50" r="42" fill="#fff" stroke="#374151" stroke-width="6"/>' + white('M50 28v24l16 10', 6).replace('#fff', '#374151')) },
  { id: 'smile', label: 'Sourire', svg: S('<circle cx="50" cy="50" r="44" fill="#fde047" stroke="#eab308" stroke-width="3"/><circle cx="36" cy="40" r="5.5" fill="#78350f"/><circle cx="64" cy="40" r="5.5" fill="#78350f"/><path d="M30 60c6 14 34 14 40 0" fill="none" stroke="#78350f" stroke-width="6" stroke-linecap="round"/>') },
  { id: 'thumb', label: 'Bravo', svg: S('<path d="M12 44h18v44H12z" fill="#3b82f6"/><path d="M34 46l20-34c8 0 12 6 10 14l-3 16h26c6 0 10 6 8 12l-8 30c-1 4-5 8-10 8H34z" fill="#fbbf24" stroke="#d97706" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'arrow', label: 'Flèche', svg: S('<path d="M10 40h46V22l34 28-34 28V60H10z" fill="#3b82f6"/>') },
  { id: 'bubble', label: 'Bulle', svg: S('<path d="M14 16h72a8 8 0 018 8v42a8 8 0 01-8 8H46L26 92V74H14a8 8 0 01-8-8V24a8 8 0 018-8z" fill="#fff" stroke="#6b7280" stroke-width="4" stroke-linejoin="round"/>' + white('M26 38h48M26 54h32', 5).replace('#fff', '#6b7280')) },
  { id: 'sun', label: 'Soleil', svg: S('<circle cx="50" cy="50" r="20" fill="#fbbf24"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="47" y="8" width="6" height="16" rx="3" fill="#fbbf24" transform="rotate(${a} 50 50)"/>`).join('')) },
  { id: 'cloud', label: 'Nuage', svg: S('<path d="M28 78a18 18 0 010-36 24 24 0 0146-6 20 20 0 016 40z" fill="#bfdbfe" stroke="#60a5fa" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'moon', label: 'Lune', svg: S('<path d="M68 12a40 40 0 1020 62A32 32 0 0168 12z" fill="#fde68a" stroke="#f59e0b" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'bolt', label: 'Éclair', svg: S('<path d="M58 6L18 56h26l-8 38 44-54H50z" fill="#facc15" stroke="#eab308" stroke-width="3" stroke-linejoin="round"/>') },
  { id: 'flask', label: 'Fiole', svg: S('<path d="M40 8h20v6h-4v26l28 44a8 8 0 01-7 12H23a8 8 0 01-7-12l28-44V14h-4z" fill="#e0f2fe" stroke="#0284c7" stroke-width="4" stroke-linejoin="round"/><path d="M28 70h44l8 14a6 6 0 01-5 8H25a6 6 0 01-5-8z" fill="#38bdf8"/>') },
  { id: 'calc', label: 'Calcul', svg: S('<rect x="20" y="8" width="60" height="84" rx="9" fill="#374151"/><rect x="28" y="16" width="44" height="18" rx="3" fill="#a7f3d0"/>' + [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => `<rect x="${28 + c * 16}" y="${44 + r * 14}" width="12" height="9" rx="2.5" fill="#d1d5db"/>`)).join('')) },
  { id: 'globe', label: 'Monde', svg: S('<circle cx="50" cy="50" r="42" fill="#38bdf8"/><path d="M30 24c10 4 14 12 10 20s-14 6-16 16c-2 8 6 14 6 14A42 42 0 0130 24zM62 14c-4 8 6 12 14 10s10 6 8 14-14 4-16 12 6 16 6 16A42 42 0 0062 14z" fill="#22c55e"/>') },
  { id: 'trophy', label: 'Trophée', svg: S('<path d="M28 10h44v26a22 22 0 01-44 0z" fill="#fbbf24" stroke="#d97706" stroke-width="3" stroke-linejoin="round"/><path d="M28 18H12c0 18 8 26 18 28M72 18h16c0 18-8 26-18 28" fill="none" stroke="#d97706" stroke-width="5" stroke-linecap="round"/><rect x="44" y="56" width="12" height="16" fill="#d97706"/><rect x="30" y="74" width="40" height="12" rx="4" fill="#92400e"/>') },
];

export const svgToDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Sticker rasterisé en PNG (transparent) : se range comme n'importe quelle image de page. */
export const stickerToPngDataUrl = (sticker, size = 320) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0, size, size);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('sticker illisible'));
    img.src = svgToDataUrl(sticker.svg);
  });
