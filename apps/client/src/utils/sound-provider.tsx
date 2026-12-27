"use client";

import type { Dispatch, SetStateAction } from "react";
import { createContext } from "react";
import { useStickyState } from "./hooks/use-sticky-state";
import { parseBooleanStickyValue } from "./parse";

export const SoundContext = createContext<{
  soundEnabled: boolean;
  setSoundEnabled: Dispatch<SetStateAction<boolean>>;
}>({
  soundEnabled: true,
  setSoundEnabled: () => {},
});

export default function SoundProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [soundEnabled, setSoundEnabled] = useStickyState(
    true,
    "soundEnabled",
    parseBooleanStickyValue,
  );

  return (
    <SoundContext.Provider value={{ soundEnabled, setSoundEnabled }}>
      {children}
    </SoundContext.Provider>
  );
}
