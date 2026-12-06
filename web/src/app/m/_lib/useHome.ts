"use client";

import { useCallback, useEffect, useState } from "react";
import { BadLink, getHome, type MeResponse } from "./api";

type State =
  | { kind: "loading" }
  | { kind: "ready"; home: MeResponse }
  | { kind: "bad_link" }
  | { kind: "error" };

export function useHome(token: string) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback(() => {
    getHome(token)
      .then((home) => setState({ kind: "ready", home }))
      .catch((e) => setState({ kind: e instanceof BadLink ? "bad_link" : "error" }));
  }, [token]);
  useEffect(load, [load]);
  return { state, reload: load };
}
