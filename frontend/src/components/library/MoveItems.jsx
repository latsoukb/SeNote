import React from 'react';
import { Folder, FolderMinus } from 'lucide-react';
import { folderSymbol } from '../../lib/folderSymbols';
import Icon from '../ui/icon';
import { MenuItem, MenuSeparator } from '../ui/menu';

/**
 * Destinations de « Déplacer vers… » : la racine (Tous les cahiers), puis chaque dossier dans
 * l'ordre de l'arborescence. `folders` : liste aplatie `{ id, name, color, depth }` (voir flattenTree).
 * `currentFolderId` désactive la destination actuelle (null = racine).
 */
export const MoveSubmenuItems = ({ folders, currentFolderId = undefined, onMove }) => (
  <>
    <MenuItem icon={FolderMinus} disabled={currentFolderId === null} onSelect={() => onMove(null)}>
      Tous les cahiers (sans dossier)
    </MenuItem>
    {folders.length ? <MenuSeparator /> : null}
    {folders.map((f) => (
      <MenuItem
        key={f.id}
        disabled={currentFolderId === f.id}
        onSelect={() => onMove(f.id)}
        style={f.depth ? { paddingLeft: `${0.75 + f.depth * 0.9}rem` } : undefined}
      >
        <span className="flex items-center gap-3">
          <Icon icon={folderSymbol(f) || Folder} size="menu" style={{ color: f.color }} />
          <span className="truncate">{f.name}</span>
        </span>
      </MenuItem>
    ))}
  </>
);
