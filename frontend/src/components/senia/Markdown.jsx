import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';
import { mayContainMath, normalizeMath } from '../../lib/senia/markdown';

/**
 * Réponse de SeNia mise en forme : titres, gras, listes, tableaux, code et formules.
 * Aucun HTML brut n'est interprété (skipHtml), les liens s'ouvrent dehors et les images
 * distantes sont ignorées (pas de pistage). KaTeX n'est chargé que si le texte contient une formule.
 */

/** Retire les props que React ne doit pas recevoir (le noeud du parseur). */
const strip = ({ node: _node, ordered: _ordered, ...rest }) => rest;

const components = {
  h1: (p) => <h3 className="mb-1.5 mt-3 type-headline first:mt-0" {...strip(p)} />,
  h2: (p) => <h3 className="mb-1.5 mt-3 type-headline first:mt-0" {...strip(p)} />,
  h3: (p) => <h4 className="mb-1 mt-2.5 type-callout font-semibold first:mt-0" {...strip(p)} />,
  h4: (p) => <h4 className="mb-1 mt-2 type-callout font-semibold first:mt-0" {...strip(p)} />,
  h5: (p) => <h5 className="mb-1 mt-2 type-callout font-semibold first:mt-0" {...strip(p)} />,
  h6: (p) => <h6 className="mb-1 mt-2 type-callout font-semibold first:mt-0" {...strip(p)} />,
  p: (p) => <p className="my-1.5 first:mt-0 last:mb-0" {...strip(p)} />,
  strong: (p) => <strong className="font-semibold" {...strip(p)} />,
  em: (p) => <em {...strip(p)} />,
  del: (p) => <del className="text-ui-label-2" {...strip(p)} />,
  ul: (p) => (
    <ul className="my-1.5 list-disc space-y-0.5 pl-5 marker:text-ui-label-3 [&_ol]:my-0.5 [&_ul]:my-0.5" {...strip(p)} />
  ),
  ol: (p) => (
    <ol className="my-1.5 list-decimal space-y-0.5 pl-5 marker:text-ui-label-2 [&_ol]:my-0.5 [&_ul]:my-0.5" {...strip(p)} />
  ),
  li: ({ className, ...p }) => (
    <li
      className={cn('pl-0.5', className?.includes('task-list-item') && '-ml-5 flex list-none items-start gap-2')}
      {...strip(p)}
    />
  ),
  input: ({ type, checked }) =>
    type === 'checkbox' ? (
      <input
        type="checkbox"
        checked={Boolean(checked)}
        readOnly
        disabled
        aria-label={checked ? 'Fait' : 'À faire'}
        className="mt-1.5 h-4 w-4 accent-brand-600"
      />
    ) : null,
  blockquote: (p) => (
    <blockquote className="my-2 border-l-[3px] border-brand-500/50 pl-3 text-ui-label-2" {...strip(p)} />
  ),
  hr: () => <hr className="my-3 border-ui-separator" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="font-medium text-brand-600 underline decoration-brand-500/40 underline-offset-2 dark:text-brand-400"
    >
      {children}
    </a>
  ),
  img: () => null,
  pre: (p) => (
    <pre
      className="scroll-row my-2 overflow-x-auto rounded-xl bg-ui-fill/15 px-3 py-2.5 font-mono text-[0.8125rem] leading-relaxed [&_code]:bg-transparent [&_code]:p-0"
      {...strip(p)}
    />
  ),
  code: ({ className, children, ...p }) => (
    <code className={cn('rounded-md bg-ui-fill/15 px-1 py-0.5 font-mono text-[0.85em]', className)} {...strip(p)}>
      {children}
    </code>
  ),
  table: (p) => (
    <div
      className="scroll-row my-2 overflow-x-auto rounded-xl shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]"
      tabIndex={0}
      role="region"
      aria-label="Tableau"
    >
      <table className="w-full min-w-max border-collapse type-callout" {...strip(p)} />
    </div>
  ),
  thead: (p) => <thead className="bg-ui-fill/10" {...strip(p)} />,
  th: (p) => <th className="border-b border-ui-separator px-3 py-1.5 text-left font-semibold" {...strip(p)} />,
  td: (p) => <td className="border-b border-ui-separator/60 px-3 py-1.5 align-top" {...strip(p)} />,
};

const Markdown = ({ text, className }) => {
  const wantsMath = mayContainMath(text);
  const [math, setMath] = useState(null);

  useEffect(() => {
    if (!wantsMath || math) return undefined;
    let dead = false;
    Promise.all([import('remark-math'), import('rehype-katex'), import('katex/dist/katex.min.css')])
      .then(([rm, rk]) => !dead && setMath({ remark: rm.default, rehype: rk.default }))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [wantsMath, math]);

  const useMath = wantsMath && math;
  return (
    <div
      className={cn(
        'senia-md min-w-0 break-words type-body [&_.katex-display]:my-2 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden',
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={useMath ? [remarkGfm, math.remark] : [remarkGfm]}
        rehypePlugins={useMath ? [[math.rehype, { throwOnError: false, strict: 'ignore' }]] : []}
        components={components}
        skipHtml
      >
        {!wantsMath || useMath ? normalizeMath(text) : text}
      </ReactMarkdown>
    </div>
  );
};

export default Markdown;
