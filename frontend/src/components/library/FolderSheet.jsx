import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { FOLDER_COLORS } from '../../mock/mock';
import { FOLDER_SYMBOLS, folderSymbol } from '../../lib/folderSymbols';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import ColorPicker from '../ui/color-picker';
import Icon from '../ui/icon';
import { FolderCover } from './Covers';

const ring = 'ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]';
const cell = 'flex items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

/**
 * Création et modification d'un dossier : nom, couleur, icône de matière. L'aperçu est le vrai
 * dossier, mis à jour en direct ; rien n'est enregistré avant la confirmation.
 */
const FolderSheet = ({ open, onOpenChange, folder = null, filled = false, onSave }) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState(FOLDER_COLORS[0].color);
  const [symbol, setSymbol] = useState(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(folder?.name || '');
    setColor(folder?.color || FOLDER_COLORS[0].color);
    setSymbol(folder?.symbol || null);
    setPicking(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const fallback = folder?.name || 'Nouveau dossier';
  const known = FOLDER_COLORS.some((c) => c.color === color);
  const submit = () => {
    onSave({ name: name.trim() || fallback, color, symbol });
    onOpenChange(false);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={folder ? 'Modifier le dossier' : 'Nouveau dossier'}
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
          <ActionButton variant="primary" onClick={submit}>
            {folder ? 'Enregistrer' : 'Créer'}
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
          <div className="w-24 shrink-0" data-testid="folder-preview">
            <FolderCover color={color} symbol={folderSymbol({ symbol })} filled={filled} />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="folder-name" className="mb-1.5 block type-footnote text-ui-label-2">
              Nom
            </label>
            <input
              id="folder-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={fallback}
              autoComplete="off"
              className="h-11 w-full rounded-xl bg-ui-fill/10 px-3 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
            />
            <p className="mt-2 truncate type-footnote font-semibold text-ui-label">{name.trim() || fallback}</p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 type-footnote text-ui-label-2">Couleur</legend>
          <div className="flex flex-wrap gap-0.5" role="radiogroup" aria-label="Couleur du dossier">
            {FOLDER_COLORS.map((c) => (
              <button
                key={c.color}
                type="button"
                role="radio"
                aria-checked={color === c.color}
                aria-label={c.name}
                onClick={() => {
                  setColor(c.color);
                  setPicking(false);
                }}
                className={cn(cell, 'h-11 w-11')}
              >
                <span
                  className={cn('h-8 w-8 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]', color === c.color && ring)}
                  style={{ background: c.color }}
                />
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={!known}
              aria-label="Couleur libre"
              aria-expanded={picking}
              onClick={() => setPicking((v) => !v)}
              className={cn(cell, 'h-11 w-11')}
            >
              <span
                className={cn('h-8 w-8 rounded-full', !known && ring)}
                style={{ background: 'conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#f43f5e)' }}
              />
            </button>
          </div>
          {picking ? (
            <div className="mt-3 max-w-xs" data-vaul-no-drag>
              <ColorPicker value={color} onChange={setColor} />
            </div>
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="mb-2 type-footnote text-ui-label-2">Icône</legend>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" role="radiogroup" aria-label="Icône du dossier">
            {[{ id: null, name: 'Aucune' }, ...FOLDER_SYMBOLS].map((s) => (
              <button
                key={s.id || 'none'}
                type="button"
                role="radio"
                aria-checked={symbol === s.id}
                onClick={() => setSymbol(s.id)}
                className={cn(
                  cell,
                  'min-h-[4.25rem] min-w-0 flex-col gap-1.5 px-1 transition-transform duration-100 active:scale-[0.96] motion-reduce:active:scale-100',
                  symbol === s.id ? 'bg-brand-500/12 text-ui-label shadow-[inset_0_0_0_2px_hsl(var(--brand-500))]' : 'bg-ui-fill/10 text-ui-label-2'
                )}
              >
                {s.icon ? (
                  <Icon icon={s.icon} size="tool" />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center" aria-hidden="true">
                    <span className="h-0.5 w-5 rounded-full bg-current opacity-60" />
                  </span>
                )}
                <span className="max-w-full truncate type-caption">{s.name}</span>
              </button>
            ))}
          </div>
        </fieldset>
      </form>
    </BottomSheet>
  );
};

export default FolderSheet;
