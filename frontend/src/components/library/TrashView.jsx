import React from 'react';
import { ArchiveRestore, Trash, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { formatRelativeDate as formatDate } from './LibraryCards';

/**
 * Contenu de la Corbeille, repris tel quel de l'ancienne bibliothèque.
 * Sa refonte (grille, appui long, confirmations) est l'objet du lot 7.
 */
const TrashView = ({
  trash,
  trashCount,
  restoreNotebookFromTrash,
  permanentlyDeleteNotebook,
  restorePageFromTrash,
  permanentlyDeletePage,
}) => (
  <>
{trashCount === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 text-center">
                  <Trash className="w-12 h-12 text-slate-300 mb-4" />
                  <h3 className="font-medium text-lg">Corbeille vide</h3>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">
                    Les cahiers et pages supprimés apparaîtront ici.
                  </p>
                </div>
              ) : (
                <div className="space-y-10">
                  {(trash?.notebooks?.length || 0) > 0 && (
                    <section>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 mb-4">
                        Cahiers
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {trash.notebooks.map((nb) => (
                          <div
                            key={nb.id}
                            className="flex items-center justify-between p-4 rounded-lg border border-slate-200 dark:border-chrome-800 bg-white dark:bg-chrome-900"
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate">{nb.title}</p>
                              <p className="text-xs text-slate-500">
                                Supprimé {formatDate(nb.deletedAt)}
                              </p>
                            </div>
                            <div className="flex gap-1 shrink-0 ml-2">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  restoreNotebookFromTrash(nb.id);
                                  toast.success('Cahier restauré', { description: nb.title });
                                }}
                                aria-label="Restaurer"
                              >
                                <ArchiveRestore className="w-4 h-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-red-600 hover:text-red-700"
                                onClick={() => {
                                  permanentlyDeleteNotebook(nb.id);
                                  toast('Cahier supprimé définitivement');
                                }}
                                aria-label="Supprimer définitivement"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {(trash?.pages?.length || 0) > 0 && (
                    <section>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 mb-4">
                        Pages
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {trash.pages.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between p-4 rounded-lg border border-slate-200 dark:border-chrome-800 bg-white dark:bg-chrome-900"
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate">{entry.notebookTitle}</p>
                              <p className="text-xs text-slate-500">
                                Page · supprimée {formatDate(entry.deletedAt)}
                              </p>
                            </div>
                            <div className="flex gap-1 shrink-0 ml-2">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  restorePageFromTrash(entry.id);
                                  toast.success('Page restaurée');
                                }}
                                aria-label="Restaurer"
                              >
                                <ArchiveRestore className="w-4 h-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-red-600 hover:text-red-700"
                                onClick={() => {
                                  permanentlyDeletePage(entry.id);
                                  toast('Page supprimée définitivement');
                                }}
                                aria-label="Supprimer définitivement"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
  </>
);

export default TrashView;
