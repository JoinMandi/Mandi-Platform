"use client";

/**
 * The member area's strings for client parts (Stage 8a): the `member` locale
 * subtree in her language, handed down by the server page. Keys are relative
 * to `member` ("diary.save").
 */
import { createContext, useCallback, useContext } from "react";
import { lookupKey } from "@/lib/domain/locale-text";

const Strings = createContext<Record<string, unknown>>({});

export function MemberText({ strings, children }: { strings: Record<string, unknown>; children: React.ReactNode }) {
  return <Strings.Provider value={strings}>{children}</Strings.Provider>;
}

export function useMemberT(): (key: string, vars?: Record<string, string | number>) => string {
  const strings = useContext(Strings);
  return useCallback(
    (key, vars = {}) =>
      (lookupKey(strings, key) || key).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) =>
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m,
      ),
    [strings],
  );
}
