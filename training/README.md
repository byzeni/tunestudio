# Tune Studio training

Tune Studio makes an UltraStar chart from a song: notes, lyrics and timing that a karaoke game can play. Five of the
models it uses for that are our own, trained on hand-made charts from [USDB](https://usdb.animux.de). This folder
rebuilds them, measures how good the charts are, and exports the files the app downloads.

You only need it to work on the models. The app downloads the finished ones from Hugging Face and runs nothing from
here.

It is a [uv](https://docs.astral.sh/uv/) project of its own (Python), outside the pnpm workspace, and its command is
`tst`.

- [How a chart is made](#how-a-chart-is-made)
- [The models](#the-models)
- [How good the charts are](#how-good-the-charts-are)
- [Quick start](#quick-start)
- [Training a new version](#training-a-new-version)
- [Judging whether a change is better](#judging-whether-a-change-is-better)
- [Reference](#reference): settings, data, GPUs, exports, tests, licenses
- [Glossary](#glossary)

## How a chart is made

The pipeline lives in `src/tunestudio_training/pipeline/`. The app's charting code is a port of it.

1. **Separate the vocals** from the music (Mel-Band RoFormer).
2. **Track the pitch**: which note is sung, every 10 ms (FCPE).
3. **Find the beats** and turn them into one tempo for the chart (Beat This!, plus plain code).
4. **Get the lyrics** from [LRCLIB](https://lrclib.net) and split them into syllables (tables and rules).
5. **Align the lyrics**: when each character is sung (**our aligner**).
6. **Place the syllables** where a charter would start them (**our boundary head**).
7. **Write the notes** of each line, keeping those starts (GAME).
8. **Correct the pitch** of notes a charter would write a semitone or two away (**our pitch corrector**).
9. **End the notes** where a charter would (**our note-end model**).
10. **Clean up**: octaves, line splits and line breaks (plain code).
11. **Mark golden notes** the way charters do (**our golden-note model**, plus plain code).

## The models

The app downloads these from Hugging Face, under `tuneperfect/`:

| Repo                       | File                            | What it does                                   | Checkpoint      | License      |
| -------------------------- | ------------------------------- | ---------------------------------------------- | --------------- | ------------ |
| `tunestudio-aligner`       | `aligner.onnx`                  | finds when each lyric character is sung        | `aligner-ft2`   | CC BY-NC 4.0 |
|                            | `boundary.onnx`                 | says where syllables start                     | `b1`            | CC BY-NC 4.0 |
| `tunestudio-note-refiners` | `notefix.onnx`                  | moves notes to the pitch a charter would write | `nf4`           | MIT          |
|                            | `ends.onnx`                     | ends notes where a charter would               | `e3`            | MIT          |
|                            | `golden.onnx`                   | picks the notes a charter would make golden    | `g1`            | MIT          |
| `fcpe-onnx`                | `fcpe.onnx`                     | the sung pitch every 10 ms                     | torchfcpe 0.0.4 | MIT          |
| `beat-this-onnx`           | `logmel.onnx`, `beat_this.onnx` | where the beats and downbeats are              | `final0`        | MIT          |

The first two repos are trained here. The other two are the original weights, only converted to ONNX. The checkpoints
are the pipeline's defaults (`recipes.SHIPPED`), and exporting them gives the shipped files byte for byte
(`shipped.sha256`).

### Aligner

Finds when each character of the lyrics is sung. Ordinary aligners are trained on speech and lose their place in long
held vowels, melismas and breaths, so this one is fine-tuned on singing.

- **In and out:** the vocals → for every 20 ms, how likely each character is. With the lyrics, that gives a start and
  end for every word and character.
- **Model:** Meta's MMS-300m (a wav2vec2 network with 315 million parameters), in the version
  [ctc-forced-aligner](https://github.com/MahmoudAshraf97/ctc-forced-aligner) uses.
- **Trained on:** about 39,000 sung lines (27 h) from 669 songs. It learns from the lyrics alone, without marked times.

### Boundary head

The aligner knows which characters are sung, not where a charter starts a syllable. This head finds those starts.

- **In and out:** the aligner's hidden states for the whole song → for every 20 ms, how likely a syllable starts there.
  Each aligned start then moves to a peak within 0.3 s, each peak used once and the order kept.
- **Model:** a linear layer, a bidirectional GRU of 192 units and a linear output, about 640,000 parameters.
- **Trained on:** the syllable starts in the charts of the same songs.
- **On held-out songs:** 79.6% of the charts' syllable starts have a peak within 40 ms, 94.0% within 80 ms.

### Pitch corrector

GAME writes the pitch that is sung. Charters write the note that is meant: they smooth over slides, ornaments and
sloppy intonation, and keep to the song's scale.

- **In and out:** 24 features per note (its raw pitch, how the pitch moves inside it, the scale, its neighbours) → keep
  the note or shift it by one or two semitones. It is only shifted when the model is at least 50% sure.
- **Model:** gradient-boosted trees (scikit-learn).
- **Trained on:** the pipeline's own notes for 2,627 songs, compared with their charts.
- **On held-out songs:** the corrected pitch matches the chart for 84.3% of notes.

### Note-end model

GAME holds a note until the voice stops. Charters end it a little earlier and leave a gap before the next one, which
makes notes easier to read and to hit.

- **In and out:** the pitch corrector's features plus the gaps to the neighbouring notes → how far to move the end.
- **Model:** gradient-boosted trees (scikit-learn).
- **Trained on:** the same songs, on the notes that start where a chart's note does.
- **On held-out songs:** ends are off by 62 ms on average, against 144 ms without it.

### Golden-note model

Golden notes score double, and charters put them where a singer shows off: notes that are long for their song, high in
their line, at the end of a phrase, often a whole melisma.

- **In and out:** 50 features per note (length, steadiness, loudness and pitch against the song, line, phrase and
  neighbours) → how likely a charter makes it golden. A song gets as many golden notes as those probabilities add up
  to, the most likely first. A golden group starts on a syllable, keeps its melisma together, and no tenth of the song
  gets more than a quarter of them.
- **Model:** gradient-boosted trees (scikit-learn).
- **Trained on:** the pipeline's notes for 2,302 songs, compared with their charts.
- **On 118 songs it wasn't trained on (dev and sel):** its golden notes match the charter's at F1 0.183. Two charters of
  the same song agree at about 0.17, so there is little left to gain.

It runs on whole songs only: charting a passage again leaves golden notes alone.

### Models and tables used as they are

- **Mel-Band RoFormer** by Kimberley Jensen, through
  [audio-separator](https://github.com/nomadkaraoke/python-audio-separator): separates the vocals.
- **FCPE** by CN_ChiTu, from torchfcpe 0.0.4: the pitch.
- **Beat This!** by CPJKU, checkpoint `final0`: beats and downbeats.
- **GAME** by openvpi, release 1.0.3 large: writes the notes from the vocals and the syllable starts.
- **Syllable tables**: how charters split common words, counted from charts (`tst syllables`), for English, German,
  Spanish, Portuguese, French, Italian, Japanese, Polish, Swedish, Finnish, Chinese and Croatian. Other words and
  languages follow vowel-group rules, corrected in these languages by patterns learned from their tables. The app gets
  the patterns and only the words that they, or the table a language borrows loanwords from, would split differently.

## How good the charts are

Measured in October 2026 against the hand-made charts of 74 English and German songs, by artists the models never saw:

| Metric        | Score | What it says                                           |
| ------------- | ----- | ------------------------------------------------------ |
| `syllable_f1` | 0.875 | syllables start within 100 ms of the chart's           |
| `pitch_exact` | 0.851 | where both have a note, it has the same pitch          |
| `note_f1`     | 0.698 | notes match in both start and pitch                    |
| `frame_f1`    | 0.589 | the right pitch at the right time, over the whole song |

These are medians from 0 (nothing right) to 1, octaves ignored as in the game. 1 isn't a realistic goal: two people
charting the same song don't write the same notes either.

## Quick start

```bash
cd training
uv sync                                    # Python 3.12, torch, the dev tools (pytest, ruff)
uv run tst init --library ~/path/to/songs  # writes tst.toml: where your songs, data, models and runs live
uv run tst status                          # what's there and the next step for each model
uv run tst doctor                          # ffmpeg, torch and its devices, GAME, disk space, git
```

`tst init` takes `--library` once per folder of songs, `--stems` for folders of stems you already have, and `--data`,
`--models` and `--runs` if they shouldn't live in the git-ignored `training/.local/`. It writes `training/tst.toml`
(it refuses to replace one without `--force`). `tst status` shows each setting and where it came from, then a row each
for the library, stems per split, datasets, checkpoints, eval runs and exports, and the next step for each model.
`tst doctor` prints `ok`, `note` or `PROBLEM` per check and exits with 1 on a problem.

Needs `ffmpeg` on PATH. The trained checkpoints (`aligner-ft2`, `b1`, `nf4`, `e3`, `g1`) aren't public: put them under
`<models>` as in [Configuration](#configuration). GAME is openvpi's release, unzipped into
`<models>/game/GAME-1.0.3-large-onnx/`.

To check that everything works without training anything:

```bash
uv run tst stems dev --part 0/58          # one dev song's stems, about 40 s (skip it if you have stems)
uv run tst export all --verify            # about 1 min on an M5 Pro
uv run tst eval dev smoke --limit 1       # charts and scores the first dev song, about 70 s
```

`export --verify` ends with `model files identical to the shipped ones`. Without a notes dataset it says the
refiners' exports go unchecked, which is fine. The eval prints `[1/1] <song>: ok (69s)` and writes the chart and its
scores to `<runs>/eval/dev/smoke/<song>/`.

## Training a new version

This makes a new pitch corrector, `nf5`. The other models work the same way.

1. **Stems** for the songs (resumable; `--part 0/2` and `--part 1/2` share the work between two terminals):
   ```bash
   uv run tst stems train dev
   ```
2. **Chart every train song**, keeping each note's features before any correction. This takes longest, and is resumable:
   ```bash
   uv run tst eval train dump --dump-notes
   ```
3. **Build the dataset** by comparing those notes with the hand-made charts:
   ```bash
   uv run tst dataset notes
   ```
4. **Train.** It reports on the 15% of songs it held out:
   ```bash
   uv run tst train notefix nf5
   ```
5. **Compare** the shipped pipeline with the same one using the new model:
   ```bash
   uv run tst eval dev base
   uv run tst eval dev nf5 --options '{"notefix": ".local/models/notefix/nf5.pkl"}'
   uv run tst compare dev base nf5 --by-language
   ```
6. **Ship it** if the [rules](#judging-whether-a-change-is-better) say it's better: make it the default in
   `recipes.SHIPPED`, export it (`tst export tunestudio-note-refiners --notefix .local/models/notefix/nf5.pkl`), measure
   it once on test and record the [goldens](#goldens-and-fixtures-for-the-app) again.

`tst rebuild notefix nf5` does steps 1 to 4, skips what is up to date and prints the commands for step 5 (`--dry-run`
only shows the plan). It never replaces a checkpoint without `--force`.

**Note-end model:** the same, with `tst train ends e4` and `--options '{"ends_model": ".local/models/ends/e4.pkl"}'`.

**Golden-note model:** it learns from the run of step 2. `rescore` marks a run's charts again without charting them
again, and `plausibility` compares the style of its golden notes with the charters':

```bash
uv run tst golden train g2
uv run tst golden rescore dev base g2 --options '{"model": ".local/models/golden/g2.pkl"}'
uv run tst compare dev base g2
uv run tst golden plausibility dev base g2
```

**Aligner:** learns from one clip per chart line. 6000 steps at learning rate 6e-5 on batches of 120 s, keeping the
checkpoint with the best validation loss:

```bash
uv run tst dataset clips            # --all: every train song instead of the original 669
uv run tst dataset aligner
uv run tst train aligner aligner-ft3
TST_ALIGNER=.local/models/aligner/aligner-ft3 uv run tst eval dev ft3
uv run tst compare dev base ft3 --by-language
```

Ctrl-C stops a long run, and `--resume` carries on from the last validation (every 500 steps). `--limit N` builds clips
of a few songs to try things out; training refuses those without `--allow-smoke`.

**Boundary head:** 4000 steps at learning rate 1e-3, on top of the aligner named with `--backbone`. A new aligner needs
a new head:

```bash
uv run tst dataset boundary
uv run tst train boundary b2 --backbone aligner-ft3
uv run tst eval dev b2 --options '{"boundary_model": ".local/models/boundary/b2.pt"}'
```

Runs of one split share stems, beats, lyrics and alignments, so two runs differ only where their models do. In
`--options`, `null` for `notefix`, `boundary_model` or `ends_model` switches that step off. A song that fails keeps its
error in `error.log` in its folder.

## Judging whether a change is better

`tst compare` pairs the songs of two runs and prints, per metric, both medians, the median per-song difference, a 95%
confidence interval of the mean difference (bootstrap: how sure we are the difference isn't luck) and how many songs
got better or worse. Each metric compares our chart with the hand-made one, from 0 (nothing right) to 1, octaves
ignored like the game does:

- **frame_f1** (primary): how much note time has the right pitch, counting both missing time and extra time, so notes
  that are too long cost as much as notes that are too short.
- **note_f1** (primary): notes matched one to one with the chart's, by start (within 100 ms) and pitch.
- **pitch_exact** (primary): where both charts have a note, how often the pitch is the same.
- **syllable_f1**: syllable starts within 100 ms, pitch ignored. The lyric timing.
- **onset_f1**: note starts within 100 ms, pitch ignored.
- **note_f1_off**: like note_f1, and the note must also end in the right place.
- **combined**: hand-made note time we cover with the right pitch. It only counts what we miss, so it rewards notes
  that run on too long.
- **recall** / **precision**: hand-made note time we cover at all / our note time that is inside a hand-made note.
- **pitch_within1**: like pitch_exact, within one semitone. **note_count_ratio**: our notes / the chart's.

The rules:

- Better means: on dev, the 95% bootstrap CI of the mean difference excludes 0 and the mean gain is at least 0.01 for
  the primary metrics, and no language gets clearly worse (`--by-language`). Re-exporting the same weights already
  moves metrics by up to ~0.01.
- Test once, at the end. Don't tune or pick checkpoints on it.
- Compare runs from the same machine only: CUDA (fp16 aligner) and CPU don't give bit-identical charts.

## Reference

### Hardware and time

Measured on a MacBook with an M5 Pro and 24 GB of memory, and on a PC with an RTX 4070 Ti, unless marked as an
estimate. "Mac MPS" is the Mac's GPU.

| Task                                     | Mac CPU                          | Mac MPS                  | PC CUDA               |
| ---------------------------------------- | -------------------------------- | ------------------------ | --------------------- |
| stems (`tst stems`), per song            |                                  | ~40 s                    | not measured          |
| clips of the 669 train songs             | 9 min                            |                          | not measured          |
| aligner targets / boundary starts        | 20 s / 10 s                      |                          |                       |
| aligner, 6000 steps                      | 14.6 s a step, ~24 h (estimate)  | 3.2-3.6 s a step, ~5.5 h | ~32 min               |
| boundary head, 4000 steps                | 1.95 s a step, ~2.2 h (estimate) | 0.45 s a step, ~30 min   | 0.2 s a step, ~15 min |
| pitch corrector / note-end model         | ~3 min / ~1 min                  |                          |                       |
| eval, per song                           | 60-70 s, dev ~1 h (estimate)     |                          |                       |
| eval of all train songs for the refiners | ~2 days (estimate)               |                          |                       |
| export of all four repos                 | ~1 min                           |                          |                       |

Training uses about 10 GB of the Mac's memory on MPS. Evaluation and exports always run on the CPU or CUDA, so their
results don't depend on the Mac's GPU.

### Configuration

Each setting comes from its variable, else `training/tst.toml` (git-ignored, `tst init` writes it, `--config` or
`TST_CONFIG` name another file), else the default in the git-ignored `training/.local/`. Relative paths in the file are
relative to the file. Lists are TOML lists in the file and `:`-separated in variables (`;` on Windows). `tst status`
shows every value and where it came from.

| `tst.toml`       | Variable            | Default                               | What                                                                                                                                                                                                               |
| ---------------- | ------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paths.library`  | `TST_LIBRARY`       | `.local/library`                      | song library roots: one folder per song with its chart and audio                                                                                                                                                   |
| `paths.data`     | `TST_DATA`          | `.local/data`                         | vocal stems (`stems/<song>/`) and datasets                                                                                                                                                                         |
| `paths.stems`    | `TST_STEMS`         |                                       | more `<song>/vocals.flac` + `pitch.npz` folders to reuse                                                                                                                                                           |
| `paths.texts`    | `TST_TEXTS`         |                                       | charts without audio (`<song>/*.txt`), only for the syllable tables (see Data and splits)                                                                                                                          |
| `paths.models`   | `TST_MODELS`        | `.local/models`                       | `aligner/<name>/`, `boundary/<name>.pt`, `notefix/<name>.pkl`, `ends/<name>.pkl`, `golden/<name>.pkl`, `game/GAME-1.0.3-large-onnx/` (openvpi's release, unzipped), the separation model (downloaded on first use) |
| `paths.runs`     | `TST_RUNS`          | `.local/runs`                         | evaluation runs, exports, goldens                                                                                                                                                                                  |
| `models.aligner` | `TST_ALIGNER`       | `<models>/aligner/aligner-ft2`        | the aligner the pipeline uses                                                                                                                                                                                      |
| `models.game`    | `TST_GAME`          | `<models>/game/GAME-1.0.3-large-onnx` | GAME's ONNX models                                                                                                                                                                                                 |
| `devices.train`  | `TST_DEVICE`        | `auto`                                | training device: `auto` (CUDA when there is one, else CPU), `cuda`, `mps`, `cpu`                                                                                                                                   |
| `devices.onnx`   | `TST_ORT_PROVIDERS` | `["CPUExecutionProvider"]`            | GAME's ONNX Runtime providers (comma-separated in the variable)                                                                                                                                                    |
|                  | `TST_ONNX`          |                                       | run the learned models from an export folder, as the app does (`--onnx` sets it). Never in the file: it changes what a run measures                                                                                |

### Data and splits

The library is hand-made UltraStar charts with their audio, one folder per song, as
[USDB Syncer](https://github.com/bohning/usdb_syncer) downloads them. Charts, lyrics, audio, stems, datasets, checkpoints
and goldens never go into git: they stay in `.local/`, or wherever the settings point.

The syllable tables of languages other than English and German come from charts without audio (`TST_TEXTS`). `tst
syllables` leaves out every artist of the evaluation sets, tests each table on artists it didn't learn from, and writes
it only where it beats the rules.

`splits/` is frozen and committed (song folder names and chart hashes only), grouped by primary artist:

| Split                      | Songs | Used for                                                                                            |
| -------------------------- | ----- | --------------------------------------------------------------------------------------------------- |
| train                      | 2,667 | training. The first 669 (no `added` stamp in `manifest.json`) are the aligner's and boundary head's |
| dev                        | 58    | every model decision. Other songs by these artists are in train, so dev is slightly optimistic      |
| test                       | 80    | **locked**, artists in no other split: only the final report of a model already chosen              |
| sel                        | 60    | train songs used as a second tuning set next to dev                                                 |
| lang-&lt;language&gt;      | 12-30 | evaluation sets for other languages, never in train/dev/test                                        |
| lang-&lt;language&gt;-usdb | 7-9   | Portuguese, Spanish, French, Japanese: charts of `TST_TEXTS`'s scored tenth with their USDB audio   |

The `-usdb` sets are USDB songs downloaded with the YouTube audio their chart names (`#AUDIO`/`#VIDEO` `a=` or
`v=`), one per artist, by artists the syllable tables neither learn from nor are scored on. Songs whose audio
turned out not to match the chart (under half the charted notes within a semitone of the sung pitch) are left out.

Nothing moves between splits: `tst splits add` assigns songs new in the library (to test if their artist is there,
else train) and reports charts that changed since. Datasets record their songs with chart hashes and the manifest's
hash, and the clips record what they were built with in `build.json`.

### GPU and Apple Silicon

`tst train` uses CUDA when there is one, else the CPU (`devices.train = "auto"`). On Windows, `uv sync` installs torch
with CUDA, and `tst doctor` says when it is missing. Linux wheels include it.

On an Apple Silicon Mac, `--device mps` trains the aligner and the boundary head on the GPU. The shipped models were
trained on CUDA, so judge a model trained on MPS end to end like any other. Where memory is short, each batch is split
into micro-batches whose gradients add up to the same update (`--micro-batch-seconds` sets their length).

Evaluation runs on CUDA or the CPU, never on MPS.

### Exporting

```bash
uv run tst export all --verify
```

Writes `<runs>/export/<repo>/` with the ONNX files, the aligner's tokenizer files, `notefix.json` and the model card
and license from `model-cards/<repo>/`, and checks every export against the original (CTC paths and peaks for the
aligner, decisions for the refiners on the notes dataset, beats for Beat This!, frames for FCPE) on the vocals of the
first dev song with stems (`--check` takes others). `--verify` then compares the model files (ONNX, `notefix.json`, the
tokenizer files, licenses) with `shipped.sha256` and fails on any difference: exporting the shipped checkpoints gives
byte-identical files. The model cards (`README.md`) are left out of that check and reported when they differ: they are
edited in `model-cards/` between releases. Upload to the Hugging Face repos private first, and make them public after
review.

### Testing

```bash
pnpm test:training     # from the repository root: uv run pytest, the fast suite (seconds, no data needed)
pnpm lint:training     # ruff check and ruff format --check
uv run pytest -m slow     # needs the real library, models and stems: each test skips with a reason otherwise
```

The fast suite runs offline on synthetic songs, stems and a tiny random aligner. CI runs it with ruff whenever
`training/` or the app's generated tables change (`.github/workflows/training.yaml`). The slow tests export every repo
and compare with `shipped.sha256`, chart a dev song and check MPS training against the CPU.

To check that a change to the code makes the same files, fingerprint the outputs before and after (`.npz` by array,
`.gz` decompressed, JSON by content):

```bash
uv run tst fingerprint .local/data/clips .local/data/aligner --save /tmp/before.json
uv run tst fingerprint .local/data/clips .local/data/aligner --compare /tmp/before.json
```

### Goldens and fixtures for the app

The app's charting code is a port of `tunestudio_training.pipeline`. Its tests compare against goldens recorded here
(every stage call of a real song on the ONNX path, lyrics included, so never committed):

```bash
uv run tst eval dev onnx --onnx .local/runs/export     # caches: stems, pitch, beats, lyrics
uv run tst goldens "Glasperlenspiel - Echt" --cached .local/runs/eval/dev/onnx --onnx .local/runs/export
cd ../apps/studio && TUNESTUDIO_CHART_GOLDENS=../../training/.local/runs/goldens \
  TUNESTUDIO_CHART_MODELS=../../training/.local/runs/export TUNESTUDIO_CHART_GAME=<GAME ONNX dir> \
  pnpm exec vp test run electron/charting
```

Generated files the app commits (no lyrics: words and tables):

```bash
uv run tst syllables    # apps/studio/electron/charting/data/syllables-*.json and syllable-patterns.json
uv run tst fixtures     # data/aligner-text.json and fixtures/{aligner-text,syllables,numpy}.json
```

Both sample words from the whole library, so they reproduce only on the same library.

### Licenses

The aligner and boundary head inherit CC BY-NC 4.0 from MMS: free for non-commercial use, with attribution. The note
refiners are MIT, FCPE and Beat This! MIT like their originals. GAME's weights are CC BY-NC-SA 4.0. This code is MIT,
like the rest of the repository.

## Glossary

- **Library**: your folder of songs, each with a hand-made chart (`.txt`) and its audio.
- **Splits**: the songs divided into groups by artist. **train** is what models learn from, **dev** what decisions are
  measured on, **sel** a second set for those, and **test** is only for final results.
- **Stems**: a song's separated vocals (`vocals.flac`) and pitch track (`pitch.npz`).
- **Clips**: one short audio file per chart line, cut from the vocals.
- **Checkpoint**: a trained model as a file or folder, such as `aligner-ft2` or `nf4`.
- **Eval run**: every song of a split charted and scored against its hand-made chart (`tst eval`).
- **ONNX**: a file format any language can run models from. Exporting turns a checkpoint into the files the app downloads.
- **Goldens**: every step's inputs and outputs for a few real songs, which the app's tests compare its port with.
- **Fixtures**: small generated files (word lists, tables) the app's tests compare against.
- **Melisma**: one syllable sung over several notes, written `~` in a chart.
- **CTC**: a way to train a speech model from text alone. A forced aligner uses its output to find the best timing of
  text it already knows.
- **CUDA / MPS**: running on an NVIDIA graphics card, or on an Apple Silicon Mac's GPU.
