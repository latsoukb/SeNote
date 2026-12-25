import { createProtractor, createRuler, createSetSquare, isOnTracingEdge, PROTRACTOR_RADIUS, RULER_THICKNESS } from './instrumentSnap';

describe('stylet sur un instrument : tracer au bord, déplacer ailleurs', () => {
  it('règle : bords hauts et bas tracent, le milieu déplace, même tournée', () => {
    const ruler = { ...createRuler(400, 400), rotation: 90 };
    expect(isOnTracingEdge({ x: 400, y: 450 }, ruler)).toBe(false);
    expect(isOnTracingEdge({ x: 400 + RULER_THICKNESS / 2 - 3, y: 450 }, ruler)).toBe(true);
    expect(isOnTracingEdge({ x: 400 - RULER_THICKNESS / 2 + 3, y: 450 }, ruler)).toBe(true);
  });

  it('équerre : les côtés tracent, l’intérieur déplace', () => {
    const sq = { ...createSetSquare('45', 100, 100), rotation: 0 };
    expect(isOnTracingEdge({ x: 220, y: 103 }, sq)).toBe(true);
    expect(isOnTracingEdge({ x: 180, y: 180 }, sq)).toBe(false);
  });

  it('rapporteur : bord courbe et aiguille tracent, le corps déplace', () => {
    const pr = { ...createProtractor(400, 600), needle: 90 };
    const R = PROTRACTOR_RADIUS;
    expect(isOnTracingEdge({ x: 400 + R * Math.cos(Math.PI / 4), y: 600 - R * Math.sin(Math.PI / 4) }, pr)).toBe(true);
    expect(isOnTracingEdge({ x: 402, y: 500 }, pr)).toBe(true);
    expect(isOnTracingEdge({ x: 480, y: 560 }, pr)).toBe(false);
  });
});
