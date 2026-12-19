import React, { useRef } from 'react';
import { AudioLines, FileText, NotebookText, Paperclip, ScrollText } from 'lucide-react';
import IconButton from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { useEntitlement } from '../../context/EntitlementContext';

const DOCUMENT_ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.markdown,.csv,.tsv,.json,.log,image/png,image/jpeg,image/webp,application/pdf,text/plain';
const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.wav,.ogg,.webm,.aac,.flac';

/**
 * Menu « Joindre » : document ou image, audio (Premium), page d'un cahier.
 * Les fichiers sont lus sur l'appareil par le parent (`onFiles`).
 */
const AttachMenu = ({ onFiles, onPickNotebookPage, onAttachCurrentPage, disabled }) => {
  const { premium, openPremium } = useEntitlement();
  const documentInput = useRef(null);
  const audioInput = useRef(null);

  const choose = (e) => {
    if (e.target.files?.length) onFiles(Array.from(e.target.files));
    e.target.value = ''; // permet de rechoisir le même fichier
  };

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <IconButton icon={Paperclip} label="Joindre à ton message" disabled={disabled} />
        </MenuTrigger>
        <MenuContent align="start" side="top">
          <MenuItem icon={FileText} onSelect={() => documentInput.current?.click()}>
            Document ou image
          </MenuItem>
          <MenuItem
            icon={AudioLines}
            onSelect={() => (premium ? audioInput.current?.click() : openPremium('audio'))}
          >
            {premium ? 'Audio' : 'Audio · Premium'}
          </MenuItem>
          {onAttachCurrentPage ? (
            <MenuItem icon={ScrollText} onSelect={onAttachCurrentPage}>
              Page affichée
            </MenuItem>
          ) : null}
          <MenuItem icon={NotebookText} onSelect={onPickNotebookPage}>
            Page d’un cahier…
          </MenuItem>
        </MenuContent>
      </Menu>
      <input ref={documentInput} type="file" accept={DOCUMENT_ACCEPT} multiple hidden onChange={choose} />
      <input ref={audioInput} type="file" accept={AUDIO_ACCEPT} hidden onChange={choose} />
    </>
  );
};

export default AttachMenu;
