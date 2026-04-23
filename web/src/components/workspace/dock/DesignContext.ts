import { createContext, useContext } from 'react';

/**
 * Lightweight context that lets dockable panels look up the current design
 * id without prop-drilling. Mounted by `DesignRoute`.
 */
export const DesignIdContext = createContext<string | null>(null);

export function useDesignId(): string {
  const id = useContext(DesignIdContext);
  if (!id) {
    throw new Error(
      'useDesignId() called outside <DesignIdContext.Provider>. Make sure ' +
        'this panel is rendered inside the design route.'
    );
  }
  return id;
}

export function useOptionalDesignId(): string | null {
  return useContext(DesignIdContext);
}
