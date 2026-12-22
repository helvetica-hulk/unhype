"""Find hyped dishes in caption / hashtag / transcript text using the Hyderabad dish list."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path

import yaml

DEFAULT_DISH_FILE = Path(__file__).resolve().parents[2] / "data" / "dishes_hyderabad.yaml"


def _normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).lower()
    text = text.replace("#", " ")
    return re.sub(r"[^\w\s]", " ", text)


@dataclass(frozen=True)
class DishMatch:
    dish: str
    alias: str
    exact: bool


class DishMatcher:
    def __init__(self, dishes: dict[str, list[str]], fuzzy_threshold: float = 0.88) -> None:
        self._aliases: list[tuple[str, str]] = []
        for canonical, aliases in dishes.items():
            for alias in {canonical, *aliases}:
                self._aliases.append((canonical, _normalise(str(alias)).strip()))
        self._threshold = fuzzy_threshold

    @classmethod
    def from_file(cls, path: Path = DEFAULT_DISH_FILE) -> DishMatcher:
        with open(path, encoding="utf-8") as fh:
            return cls(yaml.safe_load(fh))

    def find(self, text: str) -> list[DishMatch]:
        norm = f" {_normalise(text)} "
        words = norm.split()
        found: dict[str, DishMatch] = {}
        for canonical, alias in self._aliases:
            if canonical in found and found[canonical].exact:
                continue
            if f" {alias} " in norm:
                found[canonical] = DishMatch(canonical, alias, exact=True)
                continue
            n = len(alias.split())
            for i in range(len(words) - n + 1):
                window = " ".join(words[i : i + n])
                if SequenceMatcher(None, window, alias).ratio() >= self._threshold:
                    found.setdefault(canonical, DishMatch(canonical, alias, exact=False))
                    break
        return sorted(found.values(), key=lambda m: m.dish)
