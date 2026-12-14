import React from 'react';
import { Folder, FolderMinus } from 'lucide-react';
import Icon from '../ui/icon';
import { MenuItem, MenuSeparator } from '../ui/menu';

/**
 * Destinations de « Déplacer vers… » : Tous les cahiers (sans dossier), puis
 * chaque dossier. `currentFolderId` désactive la destination actuelle.
 */
export const MoveSubmenuItems = ({ folders, currentFolderId = undefined, onMove }) => (
  <>
    <MenuItem icon={FolderMinus} disabled={currentFolderId === null} onSelect={() => onMove(null)}>
      Tous les cahiers (sans dossier)
    </MenuItem>
    {folders.length ? <MenuSeparator /> : null}
    {folders.map((f) => (
      <MenuItem key={f.id} disabled={currentFolderId === f.id} onSelect={() => onMove(f.id)}>
        <span className="flex items-center gap-3">
          <Icon icon={Folder} size="menu" style={{ color: f.color }} />
          <span className="truncate">{f.name}</span>
        </span>
      </MenuItem>
    ))}
  </>
);
