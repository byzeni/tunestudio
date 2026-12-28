import hashlib
import json
from dataclasses import asdict

import numpy as np
import pytest

from tunestudio_training import pipeline
from tunestudio_training.pipeline import align
from tunestudio_training.pipeline.align import WordTiming


def test_parts_and_words():
    assert align._parts("oh–oh—oh") == ["oh", "oh", "oh"]
    assert align._parts("so~ng") == ["song"]
    assert align._parts("well-known") == ["well", "known"]
    assert align._parts("--") == []
    assert align.is_word("a") and align.is_word("über") and not align.is_word("...") and not align.is_word("~")


def test_time_at():
    w = WordTiming("abcd", 1.0, 2.0, 0.0, [(1.0, 1.1), (1.2, 1.3), (1.5, 1.6), (1.8, 1.9)])
    assert w.time_at(0.5) == 1.5
    assert WordTiming("x", 1.0, 2.0, 0.0, []).time_at(0.25) == 1.25


def test_pull_in_edges():
    words = [
        WordTiming("I", 0.0, 0.2, 0, [(0.0, 0.1)]),
        WordTiming("am", 3.0, 3.4, 0, []),
        WordTiming("here", 3.5, 3.9, 0, []),
        WordTiming("ooh", 9.0, 15.0, 0, [(9.0, 9.1)]),
    ]
    align.pull_in_edges(words)
    assert (words[0].start, words[0].end, words[0].chars) == (pytest.approx(2.7), 3.0, [])
    assert (words[-1].start, words[-1].end, words[-1].chars) == (3.9, pytest.approx(5.9), [])
    one = [WordTiming("x", 0.0, 1.0, 0, [])]
    align.pull_in_edges(one)
    assert one[0].start == 0.0


def test_snap_to_voice_moves_starts_to_loud_singing():
    hop = 0.01
    midi = np.full(300, np.nan)
    midi[120:250] = 60.0
    rms = np.where(np.isnan(midi), -60.0, -10.0)
    words = [WordTiming("a", 1.0, 2.0, 0, []), WordTiming("b", 2.0, 2.4, 0, [])]
    align.snap_to_voice(words, midi, rms, hop)
    assert words[0].start == pytest.approx(1.2)
    assert words[1].start == 2.0  # already sung at its start


def test_japanese_words_are_aligned_as_words():
    # preprocess_text splits Japanese into characters, so word i would get the timing of character i.
    tokens, text = align._word_tokens("Daijoubu ore ga ありがとう", "jpn")
    assert text == ["<star>", "Daijoubu", "<star>", "ore", "<star>", "ga", "<star>", "ありがとう"]
    assert tokens[1::2] == ["d a i j o u b u", "o r e", "g a", "a r i g a t o u"]


def test_word_tokens_are_preprocess_texts_for_other_languages():
    from ctc_forced_aligner import preprocess_text

    for text, lang in (("Ça va, très bien!", "fra"), ("사랑해 you", "kor"), ("我爱你 ok", "cmn")):
        assert align._word_tokens(text, lang) == preprocess_text(text, romanize=True, language=lang, split_size="word")


def test_only_japanese_drops_the_alignments_cached_by_character(tmp_path, monkeypatch):
    monkeypatch.setattr(align, "align", lambda *args, **kwargs: [[WordTiming("new", 1.0, 2.0, 0.0, [])]])
    monkeypatch.setattr(align, "model_path", lambda: tmp_path / "aligner")
    monkeypatch.setattr(pipeline.onnx_models, "folder", lambda: None)
    requests = [align.Line(["la"])]
    old = json.dumps([[asdict(WordTiming("old", 1.0, 2.0, 0.0, []))]])
    for language, word in (("Japanese", "new"), ("French", "old")):
        # The key as it was before Japanese was aligned by word.
        parts = [asdict(r) for r in requests] + [language, "aligner", align.romanization(language)]
        key = hashlib.sha1(json.dumps(parts).encode()).hexdigest()[:12]
        (tmp_path / f"align-{key}.json").write_text(old)
        aligned = pipeline._cached_align(tmp_path / "vocals.flac", requests, language, tmp_path, 0)
        assert aligned[0][0].text == word
