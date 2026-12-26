import fs from 'fs';
import path from 'path';
import { capture, guardPointerCapture, release } from './pointer';

const gone = () => {
  throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
};

it('un pointeur déjà levé ne provoque pas d’erreur', () => {
  const el = { setPointerCapture: gone, releasePointerCapture: gone };
  expect(() => capture(el, 3)).not.toThrow();
  expect(() => release(el, 3)).not.toThrow();
  expect(() => capture(null, 3)).not.toThrow();
});

it('sinon la capture est bien demandée', () => {
  const el = { setPointerCapture: jest.fn() };
  capture(el, 7);
  expect(el.setPointerCapture).toHaveBeenCalledWith(7);
});

it('aucun appel direct ailleurs dans l’application', () => {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const direct = walk(path.join(__dirname, '..')).filter(
    (f) => /\.jsx?$/.test(f) && !/\.test\.|lib[\\/]pointer\.js$/.test(f) && /(set|release)PointerCapture\??\.?\(/.test(fs.readFileSync(f, 'utf8'))
  );
  expect(direct).toEqual([]);
});

it('les appels des bibliothèques sont protégés aussi, les autres erreurs passent', () => {
  const proto = { setPointerCapture: gone, releasePointerCapture: () => { throw new TypeError('autre'); } };
  guardPointerCapture(proto);
  expect(() => proto.setPointerCapture(1)).not.toThrow();
  expect(() => proto.releasePointerCapture(1)).toThrow(TypeError);
});
