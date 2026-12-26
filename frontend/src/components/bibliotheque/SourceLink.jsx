import React from 'react';
import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Lien vers la page d'origine d'un document. Rien si le document n'en donne pas en https. */
const SourceLink = ({ doc, className, children }) =>
  /^https:\/\//.test(doc?.lien || '') ? (
    <a
      href={doc.lien}
      target="_blank"
      rel="noopener noreferrer"
      data-source-link
      className={cn('inline-flex min-h-11 items-center gap-1.5 break-all text-brand-700 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-brand-300', className)}
    >
      {children || doc.lien}
      <ExternalLink size={14} aria-hidden="true" className="shrink-0" />
    </a>
  ) : null;

export default SourceLink;
