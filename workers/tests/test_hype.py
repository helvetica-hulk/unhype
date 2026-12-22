from unhype_workers.hype import hype_gap, hype_scores, percentile_ranks, verified_score


def test_percentile_ranks():
    r = percentile_ranks({"a": 1, "b": 2, "c": 3})
    assert r == {"a": 0.0, "b": 50.0, "c": 100.0}


def test_hype_scores_relative_and_missing_signals():
    s = hype_scores({
        "distinct_creators": {"a": 30, "b": 2, "c": 10},
        "video_engagement": {"a": 900_000, "b": 1_000},  # c missing
    })
    assert s["a"] == 100.0
    assert s["b"] == 0.0
    assert 0 < s["c"] < 100


def test_verified_score_needs_minimum():
    assert verified_score(["overhyped"] * 4) is None
    assert verified_score(["overhyped"] * 5) == 0.0
    assert verified_score(["worth_it", "hidden_gem", "worth_it", "worth_it", "hidden_gem"]) == 85.0


def test_hype_gap_sign():
    assert hype_gap(90, 20) == 70  # overhyped
    assert hype_gap(30, 85) == -55  # underrated
    assert hype_gap(90, None) is None
