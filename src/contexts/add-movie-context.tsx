"use client";

import { createContext, useCallback, useContext, useState } from "react";

interface AddMovieContextValue {
  open: boolean;
  /** What to search for right away. */
  query: string;
  openDrawer: (query?: string) => void;
  closeDrawer: () => void;
}

const AddMovieContext = createContext<AddMovieContextValue>({
  open: false,
  query: "",
  openDrawer: () => {},
  closeDrawer: () => {},
});

export function AddMovieProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const openDrawer = useCallback((text = "") => { setQuery(text); setOpen(true); }, []);
  const closeDrawer = useCallback(() => setOpen(false), []);
  return (
    <AddMovieContext.Provider
      value={{ open, query, openDrawer, closeDrawer }}
    >
      {children}
    </AddMovieContext.Provider>
  );
}

export const useAddMovie = () => useContext(AddMovieContext);
