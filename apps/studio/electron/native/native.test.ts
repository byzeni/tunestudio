import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Effect, Layer } from "effect";
import { afterEach, beforeEach, expect, test } from "vitest";

import { AppLog } from "../services/app-log";
import { Native, nativeLayer } from "./native";

let folder: string;
let logged: Array<string>;

beforeEach(() => {
  logged = [];
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "tunestudio-native-"));
  // napi's real loader, which wraps what went wrong.
  fs.copyFileSync(path.resolve(import.meta.dirname, "../../native/index.cjs"), path.join(folder, "index.cjs"));
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

const recordingLog = Layer.succeed(AppLog, {
  write: (level, target, message) => Effect.sync(() => void logged.push(`[${target}][${level}] ${message}`)),
});

const loadError = () =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Native).addon;
    }).pipe(Effect.flip, Effect.provide(nativeLayer(folder).pipe(Layer.provide(recordingLog)))),
  );

test("an addon the system refuses says why, not napi's advice about npm", async () => {
  for (const suffix of ["", "-gnu", "-musl", "-msvc"]) {
    fs.writeFileSync(
      path.join(folder, `tunestudio-native.${process.platform}-${process.arch}${suffix}.node`),
      "broken",
    );
  }

  const { message } = await loadError();

  expect(message).toContain("Reinstalling the app may help.");
  // Only x64 processors can be too old.
  expect(message.includes("it needs AVX2")).toBe(process.arch === "x64");
  expect(message).toContain(`tunestudio-native.${process.platform}-${process.arch}`);
  expect(message).not.toMatch(/npm|Cannot find/);
  // The log keeps everything the loader tried.
  expect(logged).toHaveLength(1);
  expect(logged[0]).toContain(`[native][ERROR] Loading the audio engine from ${folder}`);
  expect(logged[0]).toContain(message.slice(message.lastIndexOf(" (") + 2, -1));
  expect(logged[0]).toContain("Cannot find module");
  expect(logged[0]).toContain(os.cpus()[0]!.model.trim());
});

test("a missing addon file is named as missing, with a virus scanner as the likely reason", async () => {
  const { message } = await loadError();

  expect(message).toContain(`Its file is missing from ${folder}. A virus scanner may have removed it`);
  expect(message).not.toMatch(/npm|Cannot find/);
});
