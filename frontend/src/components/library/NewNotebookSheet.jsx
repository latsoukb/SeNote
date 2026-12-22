import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { PAGE_TEMPLATES } from '../../mock/mock';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import PageTemplatePreview from '../PageTemplatePreview';
import { NotebookCover, coverColor as colorOf } from './Covers';
import ColorPicker from '../ui/color-picker';
import { isPublicEdition } from '../../lib/edition';
import { COVER_SWATCHES } from './LibraryCards';

const DEFAULTS = { title: '', cover: 'cover-blue', template: 'seyes' };

/**
 * Création d'un cahier (spec section 2) : aperçu de la couverture mis à jour
 * en direct, titre, huit couleurs, modèles de page en grandes miniatures.
 */
const NewNotebookSheet = ({ open, onOpenChange, onCreate, folderName }) => {
  const [title, setTitle] = useState(DEFAULTS.title);
  const [cover, setCover] = useState(DEFAULTS.cover);
  const [template, setTemplate] = useState(DEFAULTS.template);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(DEFAULTS.title);
    setCover(DEFAULTS.cover);
    setTemplate(DEFAULTS.template);
    setPicking(false);
  }, [open]);

  const coverColor = colorOf(cover);
  const custom = cover.startsWith('#');
  const submit = () => onCreate({ title: title.trim() || 'Sans titre', cover, template });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Nouveau cahier"
      description={folderName ? `Il sera rangé dans « ${folderName} ».` : undefined}
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
          <ActionButton variant="primary" onClick={submit}>
            Créer
          </ActionButton>
        </>
      }
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex items-end gap-5">
          <div className="w-24 shrink-0">
            <NotebookCover color={coverColor} />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="new-notebook-title" className="mb-1.5 block type-footnote text-ui-label-2">
              Titre
            </label>
            <input
              id="new-notebook-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Sans titre"
              autoComplete="off"
              className="h-11 w-full rounded-xl bg-ui-fill/10 px-3 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
            />
            <p className="mt-2 truncate type-footnote font-semibold text-ui-label">
              {title.trim() || 'Sans titre'}
            </p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 type-footnote text-ui-label-2">Couverture</legend>
          <div className="flex flex-wrap gap-0.5" role="radiogroup" aria-label="Couleur de la couverture">
            {COVER_SWATCHES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={cover === c.id}
                aria-label={c.name}
                onClick={() => {
                  setCover(c.id);
                  setPicking(false);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span
                  className={cn(
                    'h-8 w-8 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] transition-transform duration-100',
                    cover === c.id && 'scale-110 ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]'
                  )}
                  style={{ background: c.color }}
                />
              </button>
            ))}
            {isPublicEdition() ? (
              <button
                type="button"
                role="radio"
                aria-checked={custom}
                aria-label="Couleur libre"
                aria-expanded={picking}
                onClick={() => {
                  setCover(coverColor.toUpperCase());
                  setPicking(true);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span
                  className={cn('h-8 w-8 rounded-full', custom && 'scale-110 ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]')}
                  style={{ background: 'conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#f43f5e)' }}
                />
              </button>
            ) : null}
          </div>
          {picking ? (
            <div className="mt-3 max-w-xs">
              <ColorPicker value={coverColor} onChange={setCover} />
            </div>
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="mb-2 type-footnote text-ui-label-2">Modèle de page</legend>
          <div className="grid grid-cols-3 gap-3">
            {PAGE_TEMPLATES.map((t) => (
              <PageTemplatePreview
                key={t.id}
                template={t}
                selected={template === t.id}
                onClick={() => setTemplate(t.id)}
              />
            ))}
          </div>
        </fieldset>
      </form>
    </BottomSheet>
  );
};

export default NewNotebookSheet;
