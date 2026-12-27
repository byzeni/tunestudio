import { createRequire } from "node:module";
import path from "node:path";

import { Context, Effect, Layer } from "effect";

import type * as Addon from "../../native/index";
import { EngineUnavailable } from "../errors";

/** The native addon (`native/`): voice separation and Whisper, run on worker threads. */
export type NativeAddon = typeof Addon;

interface NativeShape {
  /** The addon, loaded on first use. */
  readonly addon: Effect.Effect<NativeAddon, EngineUnavailable>;
}

export class Native extends Context.Service<Native, NativeShape>()("studio/Native") {}

/**
 * The addon from `folder`, which holds napi's loader (`index.cjs`), the build for this platform
 * and the WebGPU library next to it. It sits outside the app archive, since the system can only
 * load libraries from real files.
 */
export function nativeLayer(folder: string) {
  return Layer.effect(
    Native,
    Effect.gen(function* () {
      const load = yield* Effect.cached(
        Effect.try({
          try: () => {
            const loader = path.join(folder, "index.cjs");
            return createRequire(loader)(loader) as NativeAddon;
          },
          catch: (error) =>
            new EngineUnavailable({
              message: `Tune Studio's audio engine couldn't be loaded. ${loadProblem(error, folder)}`,
            }),
        }),
      );
      return { addon: load } satisfies NativeShape;
    }),
  );
}

/**
 * What kept the addon from loading. napi's loader always says "Cannot find native binding" and blames npm; the system's
 * reason is among its causes, between the builds for other platforms it also looked for.
 */
function loadProblem(error: unknown, folder: string) {
  const reasons: Array<string> = [];
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    reasons.push(cause.message);
  }
  const system = reasons.slice(1).find((reason) => !reason.startsWith("Cannot find module"));
  if (reasons.length > 1 && !system) {
    return `Its file is missing from ${folder}. A virus scanner may have removed it: allow Tune Studio there, then reinstall the app.`;
  }
  return `Reinstalling the app may help. (${system ?? reasons[0] ?? String(error)})`;
}
