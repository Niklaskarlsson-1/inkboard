import { createContext, useContext, type ReactNode } from 'react';
import { BoardStore, useBoard, type BoardState } from './store.ts';

const StoreContext = createContext<BoardStore | null>(null);

export function StoreProvider({ store, children }: { store: BoardStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): BoardStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside <StoreProvider>.');
  return store;
}

/** Subscribes to a slice of the board state. */
export function useBoardState<T>(selector: (s: BoardState) => T): T {
  return useBoard(useStore(), selector);
}
