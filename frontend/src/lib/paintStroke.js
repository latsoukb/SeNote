/** Dessine un trait en cours dans un `<path>` : le mien comme celui qu'un autre est en train d'écrire. */
import { strokeToSvgPath } from './strokeSvg';
import { isVariableStroke, variableStrokePath } from './inkOutline';
import { dashPattern, lineWidthOf } from './lineStyle';

export const paintStroke = (el, stroke) => {
  if (!stroke?.points?.length) {
    el.setAttribute('d', '');
    return;
  }
  if (isVariableStroke(stroke)) {
    el.setAttribute('d', variableStrokePath(stroke, { live: true }));
    el.removeAttribute('stroke-dasharray');
    el.setAttribute('fill', stroke.color);
    el.setAttribute('stroke', 'none');
    el.setAttribute('opacity', '1');
    el.style.mixBlendMode = '';
    return;
  }
  const isHi = stroke.type === 'highlighter';
  el.setAttribute('fill', 'none');
  el.setAttribute('d', strokeToSvgPath(stroke));
  el.setAttribute('stroke', stroke.color);
  el.setAttribute('stroke-width', String(lineWidthOf(stroke)));
  el.setAttribute('stroke-linecap', isHi ? 'butt' : 'round');
  el.setAttribute('stroke-linejoin', 'round');
  const dash = dashPattern(stroke);
  if (dash) el.setAttribute('stroke-dasharray', dash.join(' '));
  else el.removeAttribute('stroke-dasharray');
  el.setAttribute('opacity', isHi ? '0.5' : '1');
  el.style.mixBlendMode = isHi ? 'multiply' : '';
};
