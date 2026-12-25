import React from 'react';
import { cn } from '@/lib/utils';
import { getTemplateImageUrl } from '@/lib/pageDimensions';
import Logo from '../Logo';
import './entry.css';

const lesson = (n) => `${process.env.PUBLIC_URL || ''}/entry/cours-${n}.svg`;

/** Débord des feuilles sous la page (% de sa largeur), de la plus basse à la plus haute : irrégulier, comme une vraie tranche. */
const LEAVES = [4.4, 4.1, 3.4, 3.1, 2.5, 2.1, 1.6, 1.2, 0.6, 0.35];

/** Vagues du fond, de la plus lointaine à la plus proche. Leurs couleurs (claires ou sombres) sont dans entry.css. */
const WAVES = [
  'M0 470C190 390 380 400 610 480S1080 610 1440 430V900H0Z',
  'M0 610C240 520 430 560 680 630S1150 690 1440 560V900H0Z',
  'M0 700C210 760 420 690 690 710S1180 800 1440 670V900H0Z',
  'M0 800C260 740 480 800 740 810S1210 820 1440 765V900H0Z',
];

const Waves = () => (
  <svg className="entry-waves" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    {WAVES.map((d, i) => (
      <path key={d} className={`entry-wave-${i + 1}`} d={d} />
    ))}
  </svg>
);

/** Stylet dessiné couché vers la droite, pointe en (0, 0), à l'échelle de la page (16 cm pour 21 cm). */
const PEN = 'M0 0C1 -1.6 3 -2.4 6 -2.8L13 -4.2L58 -11.6Q63 -12.4 70 -12.4H412Q425 -12.4 425 0T412 12.4H70Q63 12.4 58 11.6L13 4.2L6 2.8C3 2.4 1 1.6 0 0Z';
/** Où finit « jeudi », le dernier mot écrit (affiché par scripts/cours-connexion.py). */
const LAST_WORD = '290.3 546.7';

const Stylus = () => (
  <svg className="entry-stylus" viewBox="0 0 595 842">
    <defs>
      <linearGradient id="entry-pen-body" x1="0" y1="-12.4" x2="0" y2="12.4" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#56617a" />
        <stop offset=".2" stopColor="#8490a8" />
        <stop offset=".34" stopColor="#3d475d" />
        <stop offset=".75" stopColor="#1f2636" />
        <stop offset="1" stopColor="#2d3548" />
      </linearGradient>
      <linearGradient id="entry-pen-nib" x1="0" y1="-4.2" x2="0" y2="4.2" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#f4f6fa" />
        <stop offset="1" stopColor="#a9b1c0" />
      </linearGradient>
      <filter id="entry-pen-blur" x="-10%" y="-150%" width="120%" height="400%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
    </defs>
    <g transform={`translate(${LAST_WORD})`}>
      {/* L'ombre part de la pointe et s'écarte : le corps du stylet est un peu au-dessus du papier. */}
      <path d={PEN} transform="rotate(49)" fill="rgb(20 30 58 / .42)" filter="url(#entry-pen-blur)" />
      <g transform="rotate(45)">
        <path d={PEN} fill="url(#entry-pen-body)" />
        <path d="M0 0C1 -1.6 3 -2.4 6 -2.8L13 -4.2V4.2L6 2.8C3 2.4 1 1.6 0 0Z" fill="url(#entry-pen-nib)" />
        <rect x="86" y="-6.4" width="58" height="7.6" rx="3.8" fill="#161c29" />
        <rect x="87.5" y="-5.6" width="55" height="2.4" rx="1.2" fill="#66718a" opacity=".7" />
        <rect x="392" y="-12.4" width="3" height="24.8" fill="#3b82f6" />
      </g>
    </g>
  </svg>
);

/**
 * Écran d'entrée (connexion, code d'accès, verrou de la tablette) : sur des vagues bleues, un cahier ouvert
 * sur un cours commencé, le stylet encore posé au bout du dernier mot, puis le logo et l'action alignés à gauche. Le papier est le vrai Seyès de
 * l'application ; l'écriture vient de scripts/cours-connexion.py.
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
              <path d="M.988 .0105C.7 .002 .38 -.001 .2 .002C.1 .004 .035 .01 0 .022V1C.035 .988 .1 .982 .2 .98C.38 .977 .7 .98 .988 .9885Q1 .989 1 .981V.019Q1 .011 .988 .0105Z" />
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
              <span className="entry-slogan">Ton cahier intelligent.</span>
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
