import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { getPreset, resolvePresetId, type IndustryPreset, type IndustryPresetId } from '../config/industryPresets';

interface WorkspacePresetContextValue {
  preset: IndustryPreset;
  presetId: IndustryPresetId;
  setPresetId: (id: IndustryPresetId) => void;
}

const WorkspacePresetContext = createContext<WorkspacePresetContextValue | null>(null);

const STORAGE_KEY = 'ledgerly:industry-preset';

export function WorkspacePresetProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [presetId, setPresetIdState] = useState<IndustryPresetId>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) return resolvePresetId(stored);
    } catch {
      // ignore
    }
    // Check user metadata
    const meta = user?.user_metadata?.industry_preset;
    if (meta) return resolvePresetId(meta as string);
    return 'agency';
  });

  // Sync from user metadata when user changes
  useEffect(() => {
    const meta = user?.user_metadata?.industry_preset;
    if (meta) {
      setPresetIdState(resolvePresetId(meta as string));
    }
  }, [user]);

  const setPresetId = useCallback((id: IndustryPresetId) => {
    setPresetIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore
    }
    // Persist to Supabase user metadata if authenticated
    if (user) {
      try {
        // Dynamic import to avoid bundling supabase in tests
        import('../lib/supabase').then(({ supabase }) => {
          supabase.auth.updateUser({ data: { industry_preset: id } }).catch(() => {});
        });
      } catch {
        // ignore
      }
    }
  }, [user]);

  const value: WorkspacePresetContextValue = {
    preset: getPreset(presetId),
    presetId,
    setPresetId,
  };

  return (
    <WorkspacePresetContext.Provider value={value}>
      {children}
    </WorkspacePresetContext.Provider>
  );
}

export function useWorkspacePreset() {
  const context = useContext(WorkspacePresetContext);
  if (!context) throw new Error('useWorkspacePreset must be used inside WorkspacePresetProvider');
  return context;
}
