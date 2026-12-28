import { createContext, useContext } from 'react';
export const Editor = createContext(null);
export const useEditor = () => useContext(Editor);
