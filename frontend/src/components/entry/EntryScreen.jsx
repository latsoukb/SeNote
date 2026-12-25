import React from 'react';
import { cn } from '@/lib/utils';
import { getTemplateImageUrl } from '@/lib/pageDimensions';
import Logo from '../Logo';
import './entry.css';

const lesson = (n) => `${process.env.PUBLIC_URL || ''}/entry/cours-${n}.svg`;

/** Débord des feuilles sous la page (% de sa largeur), de la plus basse à la plus haute : irrégulier, comme une vraie tranche. */
const LEAVES = [4.4, 4.1, 3.4, 3.1, 2.5, 2.1, 1.6, 1.2, 0.6, 0.35];

/**
 * Écran d'entrée (connexion, code d'accès, verrou de la tablette) : sur un fond uni, un cahier ouvert
 * sur un cours commencé, puis le logo et l'action alignés à gauche. Le papier est le vrai Seyès de
 * l'application ; l'écriture vient de scripts/cours-connexion.py.
 */
const EntryScreen = ({ as: Tag = 'div', fixed = false, children, footer, ...props }) => {
  const paper = { backgroundImage: `url("${getTemplateImageUrl('seyes')}")` };
  return (
    <div className={cn('entry text-ui-label', fixed && 'entry-fixed')}>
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
