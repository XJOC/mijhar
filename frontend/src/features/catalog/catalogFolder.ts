import { createContext } from 'react';

/** The folder a new question will be saved in, and changing it. Null outside the question's editor. */
export const CatalogFolderContext = createContext<{ folderId: number; onFolder: (folderId: number) => void } | null>(null);
