"""Relative Hype Score and Hype Gap.

Each signal is normalised against all venues in the city (percentile rank),
then blended with weights. Scores are 0-100 and only meaningful relative to
other venues in the same city.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right

DEFAULT_WEIGHTS: dict[str, float] = {
    "distinct_creators": 0.25,
    "video_engagement": 0.25,
    "review_spike": 0.20,
    "in_app_asks": 0.20,
    "queue_minutes": 0.10,
}


def percentile_ranks(values: dict[str, float]) -> dict[str, float]:
    """Map each key to its percentile (0-100) among all values. Ties share the mid rank."""
    if not values:
        return {}
    ordered = sorted(values.values())
    n = len(ordered)
    if n == 1:
        return {k: 50.0 for k in values}
    out = {}
    for key, v in values.items():
        lo, hi = bisect_left(ordered, v), bisect_right(ordered, v)
        out[key] = 100.0 * ((lo + hi - 1) / 2) / (n - 1)
    return out


def hype_scores(
    signals: dict[str, dict[str, float]],
    weights: dict[str, float] = DEFAULT_WEIGHTS,
) -> dict[str, float]:
    """signals: {signal_name: {venue_id: raw_value}} -> {venue_id: hype_score}.

    A venue missing a signal is simply scored on the signals it has, with the
    weights re-normalised, so new venues are not punished for missing data.
    """
    ranked = {name: percentile_ranks(vals) for name, vals in signals.items() if name in weights}
    venues = {v for vals in ranked.values() for v in vals}
    scores = {}
    for venue in venues:
        total = weight_sum = 0.0
        for name, ranks in ranked.items():
            if venue in ranks:
                total += weights[name] * ranks[venue]
                weight_sum += weights[name]
        scores[venue] = round(total / weight_sum, 2) if weight_sum else 0.0
    return scores


VERDICT_POINTS = {"overhyped": 0.0, "worth_it": 75.0, "hidden_gem": 100.0}


def verified_score(labels: list[str], min_verdicts: int = 5) -> float | None:
    """Turn verified verdict labels into 0-100. None until there are enough verdicts."""
    if len(labels) < min_verdicts:
        return None
    return round(sum(VERDICT_POINTS[label] for label in labels) / len(labels), 2)


def hype_gap(hype: float, verified: float | None) -> float | None:
    """Positive = overhyped, negative = underrated, None = not enough verdicts yet."""
    return None if verified is None else round(hype - verified, 2)
