import React, { useState, useEffect } from 'react';
import { renderTemplatePreviewDataUrl } from '../lib/templatePreview';
import { normalizeTemplateId } from '../lib/pageTemplates';
import { getTemplateImageUrl, getTemplateThumbUrl } from '../lib/pageDimensions';

/** Musique : lignes trop fines en vignette compressée → aperçu depuis le PNG pleine page. */
const previewSrcForTemplate = (id) => {
  if (id === 'music') return getTemplateImageUrl(id) || getTemplateThumbUrl(id);
  return getTemplateThumbUrl(id);
};

/** Miniature = vignette PNG (PDF) ou rendu canvas pour modèles CSS */
const PageTemplatePreview = ({ template, selected, onClick, size = 'md' }) => {
  const isSm = size === 'sm';
  const [previewUrl, setPreviewUrl] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const id = normalizeTemplateId(template.id);
    const staticPreview = previewSrcForTemplate(id);
    if (staticPreview) {
      setPreviewUrl(staticPreview);
      return () => {
        cancelled = true;
      };
    }
    renderTemplatePreviewDataUrl(id).then((url) => {
      if (!cancelled) setPreviewUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [template.id]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-1.5 rounded-lg border-2 transition-all ${
        isSm ? 'p-1.5' : 'p-2'
      } ${
        selected
          ? 'border-brand-600 bg-brand-50 dark:bg-chrome-800 scale-[1.02]'
          : 'border-slate-200 dark:border-chrome-700 hover:border-slate-400 dark:hover:border-neutral-500 hover:bg-slate-50 dark:hover:bg-chrome-800/50'
      }`}
      aria-label={template.name}
      aria-pressed={selected}
    >
      <div
        className="relative w-full rounded overflow-hidden border border-slate-100 dark:border-neutral-200 aspect-[210/297] bg-white"
        style={{ minHeight: isSm ? 48 : 72 }}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt=""
            className="absolute inset-0 w-full h-full pointer-events-none select-none"
            style={{ objectFit: 'fill' }}
            draggable={false}
          />
        ) : (
          <div className="absolute inset-0 bg-slate-100 animate-pulse" />
        )}
      </div>
      <span
        className={`font-medium text-slate-700 dark:text-neutral-300 text-center leading-tight ${
          isSm ? 'text-[10px]' : 'text-xs'
        }`}
      >
        {template.name}
      </span>
    </button>
  );
};

export default PageTemplatePreview;
