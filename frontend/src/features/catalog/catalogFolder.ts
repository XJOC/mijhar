import { createContext } from 'react';

/** The folder a new question will be saved in. Null outside the question's editor. */
export const CatalogFolderContext = createContext<number | null>(null);
