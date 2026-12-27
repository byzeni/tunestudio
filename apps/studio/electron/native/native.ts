import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { Context, Effect, Layer } from "effect";

import type * as Addon from "../../native/index";
import { EngineUnavailable } from "../errors";
import { AppLog } from "../services/app-log";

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
      const log = yield* AppLog;
      const load = yield* Effect.cached(
        Effect.try({
          try: () => {
            const loader = path.join(folder, "index.cjs");
            return createRequire(loader)(loader) as NativeAddon;
          },
          catch: (error) => causes(error),
        }).pipe(
          Effect.tapError((reasons) =>
            log.write(
              "ERROR",
              "native",
              `Loading the audio engine from ${folder} (${os.version()} ${os.release()}, ${os.cpus()[0]?.model.trim()}): ${reasons.join(" <- ")}`,
            ),
          ),
          Effect.mapError(
            (reasons) =>
              new EngineUnavailable({
                message: `Tune Studio's audio engine couldn't be loaded. ${loadProblem(reasons, folder)}`,
              }),
          ),
        ),
      );
      return { addon: load } satisfies NativeShape;
    }),
  );
}

/** An error's message and those of its causes, outermost first. */
function causes(error: unknown): Array<string> {
  return error instanceof Error ? [error.message, ...(error.cause ? causes(error.cause) : [])] : [String(error)];
}

/**
 * What kept the addon from loading. napi's loader always says "Cannot find native binding" and blames npm; the system's
 * reason is among its causes, between the builds for other platforms it also looked for.
 */
function loadProblem([outer, ...inner]: Array<string>, folder: string) {
  const system = inner.find((reason) => !reason.startsWith("Cannot find module"));
  if (inner.length > 0 && !system) {
    return `Its file is missing from ${folder}. A virus scanner may have removed it: allow Tune Studio there, then reinstall the app.`;
  }
  // Windows only says that a library failed to initialize, in its own language.
  const processor =
    process.arch === "x64"
      ? " If it doesn't, the processor may be too old: it needs AVX2 (Intel since 2013, AMD since 2015)."
      : "";
  return `Reinstalling the app may help.${processor} (${system ?? outer})`;
}
