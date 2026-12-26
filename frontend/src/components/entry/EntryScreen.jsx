import React from 'react';
import { cn } from '@/lib/utils';
import { getTemplateImageUrl } from '@/lib/pageDimensions';
import Logo from '../Logo';
import { SLOGAN } from '../../lib/appInfo';
import './entry.css';

// « SeNote, » peut passer seul à la ligne, jamais le reste.
const [SLOGAN_NAME, SLOGAN_REST] = SLOGAN.split(', ');
const lesson = (n) => `${process.env.PUBLIC_URL || ''}/entry/cours-${n}.svg`;

/** Débord des feuilles sous la page (% de sa largeur), de la plus basse à la plus haute : irrégulier, comme une vraie tranche. */
const LEAVES = [4.4, 4.1, 3.4, 3.1, 2.5, 2.1, 1.6, 1.2, 0.6, 0.35];

/**
 * Vagues posées dans les coins, une série par thème (entry.css montre la bonne). Chaque forme va de la plus
 * lointaine à la plus proche ; `from` est la couleur de sa crête, `to` celle de son creux.
 */
const WAVES = {
  light: [
    { at: 'tl', box: '0 0 320 215', shapes: [
      { d: 'M0 0H320C215 20 125 75 0 180Z', from: '#d3e3fd', to: '#e6effe' },
      { d: 'M0 0H212C130 22 85 62 0 105Z', from: '#86b7fe', to: '#2f7dfd' },
    ] },
    { at: 'tr', box: '0 0 340 160', shapes: [{ d: 'M340 14C240 60 200 160 0 158V0H340Z', from: '#e9f1fe', to: '#cfe0fc', soft: true }] },
    { at: 'bl', box: '0 0 440 120', shapes: [{ d: 'M0 14C130 -8 200 26 270 66S390 116 440 120H0Z', from: '#e3edfe', to: '#c3dafd', soft: true }] },
    { at: 'br', box: '0 0 420 200', shapes: [
      { d: 'M0 200C190 172 260 62 420 0V200Z', from: '#8dbcfe', to: '#6ba6fd' },
      { d: 'M132 200C240 160 290 98 420 74V200Z', from: '#2a7bff', to: '#0450dc' },
    ] },
  ],
  dark: [
    { at: 'tl', box: '0 0 320 215', shapes: [
      { d: 'M0 0H320C190 28 90 105 0 215Z', from: '#0a55dc', to: '#001f5c', crest: 'M320 0C190 28 90 105 0 215' },
      { d: 'M0 0H292C190 22 90 62 0 122Z', from: '#0a49c0', to: '#00153f', crest: 'M292 0C190 22 90 62 0 122' },
    ] },
    { at: 'br', box: '0 0 462 180', shapes: [
      { d: 'M0 180C120 150 230 70 350 55L300 180Z', from: '#0a4ac8', to: '#01256e', crest: 'M0 180C120 150 230 70 350 55' },
      { d: 'M185 180C260 120 330 40 462 0V180Z', from: '#1a78ff', to: '#0240b8', crest: 'M185 180C260 120 330 40 462 0' },
      { d: 'M295 180C345 120 390 70 462 36V180Z', from: '#0342b4', to: '#001c55' },
    ] },
  ],
};

const Waves = () =>
  Object.entries(WAVES).map(([theme, corners]) => (
    <div key={theme} className={`entry-waves entry-waves-${theme}`} aria-hidden="true">
      {corners.map(({ at, box, shapes }) => (
        <svg key={at} className={`entry-wave-${at}`} viewBox={box} preserveAspectRatio="none">
          {shapes.map(({ d, from, to, crest, soft }, i) => {
            const id = `entry-${theme}-${at}-${i}`;
            // Du creux vers la crête ; une vague douce se fond dans le fond du côté du cahier.
            const axis = soft ? [at[1] === 'r' ? 0.1 : 0.95, 0.5, at[1] === 'r' ? 1 : 0, 0.5] : at[0] === 'b' ? [0.35, 0, 0.75, 1] : [0.75, 1, 0.1, 0];
            return (
              <g key={d}>
                <linearGradient id={id} x1={axis[0]} y1={axis[1]} x2={axis[2]} y2={axis[3]}>
                  <stop stopColor={from} stopOpacity={soft ? 0 : 1} />
                  <stop offset="1" stopColor={to} />
                </linearGradient>
                <path className="entry-wave" d={d} fill={`url(#${id})`} />
                {crest ? <path d={crest} fill="none" stroke="#3f92ff" strokeOpacity=".75" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /> : null}
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  ));

/**
 * Stylet blanc tenu comme pour écrire : pointe en (0, 0) sur le papier, corps levé vers nous, donc raccourci et un
 * peu plus large en haut. Dessiné le long de l'axe x, puis tourné.
 */
const PEN = 'M0 0C1 -1.3 3 -2 5.5 -2.4L11 -3.6L46 -9.2Q50 -9.9 56 -10L292 -14.6C305 -14.6 310 -8 310 0S305 14.6 292 14.6L56 10Q50 9.9 46 9.2L11 3.6L5.5 2.4C3 2 1 1.3 0 0Z';
/** Où finit la dernière ligne écrite (affiché par scripts/cours-connexion.py). */
const LAST_WORD = '290.3 546.7';

const Stylus = () => (
  <svg className="entry-stylus" viewBox="0 0 595 842">
    <defs>
      <linearGradient id="entry-pen-body" x1="0" y1="-14" x2="0" y2="14" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#dfe3eb" />
        <stop offset=".2" stopColor="#ffffff" />
        <stop offset=".52" stopColor="#f8f9fc" />
        <stop offset=".8" stopColor="#cfd5e0" />
        <stop offset="1" stopColor="#a9b2c3" />
      </linearGradient>
      <linearGradient id="entry-pen-shade" x1="0" y1="0" x2="300" y2="0" gradientUnits="userSpaceOnUse">
        <stop stopColor="#141e3a" stopOpacity=".6" />
        <stop offset=".35" stopColor="#141e3a" stopOpacity=".3" />
        <stop offset="1" stopColor="#141e3a" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="entry-pen-touch" x1="0" y1="0" x2="80" y2="0" gradientUnits="userSpaceOnUse">
        <stop stopColor="#141e3a" stopOpacity=".6" />
        <stop offset="1" stopColor="#141e3a" stopOpacity="0" />
      </linearGradient>
      <filter id="entry-pen-near" x="-20%" y="-100%" width="140%" height="300%">
        <feGaussianBlur stdDeviation="1.2" />
      </filter>
      <filter id="entry-pen-far" x="-20%" y="-150%" width="140%" height="400%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
    </defs>
    <g transform={`translate(${LAST_WORD})`}>
      {/* L'ombre touche la pointe, puis s'écarte du corps, s'élargit et s'efface : le stylet est debout, pas couché. */}
      <g transform="rotate(3)">
        <path d="M0 0L40 -7L290 -17V17L40 8Z" fill="url(#entry-pen-shade)" filter="url(#entry-pen-far)" />
        <path d="M0 0L12 -2.4L80 -8V8L12 3Z" fill="url(#entry-pen-touch)" filter="url(#entry-pen-near)" />
      </g>
      <g className="entry-pen" transform="rotate(-42)">
        <path d={PEN} fill="url(#entry-pen-body)" stroke="#8b95a9" strokeWidth=".7" />
        <path d="M0 0C1 -1.3 3 -2 5.5 -2.4L11 -3.6Q12.5 0 11 3.6L5.5 2.4C3 2 1 1.3 0 0Z" fill="#7d8799" />
        <path d="M46 -9.2Q50.5 0 46 9.2" fill="none" stroke="#aab2c1" strokeWidth=".9" />
        <path d="M274 -14.2Q280 0 274 14.2" fill="none" stroke="#b3bac8" strokeWidth="1.1" />
      </g>
    </g>
  </svg>
);

/** Les deux pages légales, sous la connexion comme sous le code école. */
export const LegalLinks = () =>
  [['confidentialite', 'Confidentialité'], ['conditions', 'Conditions']].map(([page, label]) => (
    <a key={page} className="type-footnote text-ui-label-2" href={`${process.env.PUBLIC_URL || ''}/${page}.html`} target="_blank" rel="noreferrer">
      {label}
    </a>
  ));

/**
 * Écran d'entrée (connexion, code d'accès, verrou de la tablette) : entre des vagues bleues, un cahier ouvert sur
 * un cours, un stylet blanc au bout de la dernière ligne, puis le logo et l'action alignés à gauche. Le papier est
 * le vrai Seyès de l'application ; l'écriture vient de scripts/cours-connexion.py.
 */
const EntryScreen = ({ as: Tag = 'div', fixed = false, children, footer, ...props }) => {
  const paper = { backgroundImage: `url("${getTemplateImageUrl('seyes')}")` };
  return (
    <div className={cn('entry text-ui-label', fixed && 'entry-fixed')}>
      <Waves />
      <div className="entry-layout">
        <div className="entry-book" aria-hidden="true">
          {/* Contour d'une page ouverte : elle se soulève au milieu et plonge vers la reliure. */}
          <svg width="0" height="0" className="absolute">
            <clipPath id="entry-left" clipPathUnits="objectBoundingBox">
              <path d="M.012 .0105C.3 .002 .62 -.001 .8 .002C.9 .004 .965 .01 1 .022V1C.965 .988 .9 .982 .8 .98C.62 .977 .3 .98 .012 .9885Q0 .989 0 .981V.019Q0 .011 .012 .0105Z" />
            </clipPath>
            <clipPath id="entry-right" clipPathUnits="objectBoundingBox">
              <path d="M0.986 .021C0.7 .008 0.4 0 0.2 .002C0.09 .004 0.035 .014 0 .036V1C0.035 .978 0.09 .968 0.2 .966C0.4 .964 0.7 .972 0.986 .985Q1 .9855 1 .972V.034Q1 .0215 0.986 .021Z" />
            </clipPath>
          </svg>
          {[1, 2].map((n) => (
            <div key={n} className={`entry-half entry-half-${n}`}>
              {LEAVES.map((i) => (
                <span key={i} className="entry-leaf" style={{ '--i': i }} />
              ))}
              <div className="entry-page" style={paper}>
                <img src={lesson(n)} alt="" draggable={false} />
              </div>
              {n === 2 ? <Stylus /> : null}
            </div>
          ))}
        </div>
        <main className="entry-side">
          <Tag className="entry-panel" {...props}>
            <h1 className="entry-brand">
              <Logo className="entry-logo" />
              <span className="entry-slogan">
                {SLOGAN_NAME}, <span className="whitespace-nowrap">{SLOGAN_REST}</span>
              </span>
            </h1>
            {children}
          </Tag>
          {footer ? <footer className="entry-footer">{footer}</footer> : null}
        </main>
      </div>
    </div>
  );
};

export default EntryScreen;
