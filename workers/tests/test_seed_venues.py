import pytest
import yaml

from unhype_workers.seed_venues import DISH_FILE, SEED_FILE, build_sql, q


def test_quote_escapes():
    assert q("Ram Ki Bandi's") == "'Ram Ki Bandi''s'"
    assert q(None) == "null"


def test_seed_file_dishes_all_known():
    dishes = yaml.safe_load(DISH_FILE.read_text(encoding="utf-8"))
    for v in yaml.safe_load(SEED_FILE.read_text(encoding="utf-8")):
        for d in v["known_for"]:
            assert d in dishes, (v["name"], d)


def test_build_sql():
    sql = build_sql(
        {"haleem": ["haleem", "హలీం"]},
        [{"name": "Pista House", "area": "Charminar", "known_for": ["haleem"],
          "place": {"id": "ChIJabc", "location": {"latitude": 17.36, "longitude": 78.47}}}],
    )
    assert "POINT(78.47 17.36)" in sql
    assert "'ChIJabc'" in sql
    assert sql.count("insert into public.venue_dishes") == 1


def test_build_sql_rejects_unknown_dish():
    with pytest.raises(ValueError):
        build_sql({}, [{"name": "X", "area": "Y", "known_for": ["pizza"],
                        "place": {"id": "p", "location": {"latitude": 17.4, "longitude": 78.4}}}])


def test_build_sql_rejects_duplicate_places():
    place = {"id": "same", "location": {"latitude": 17.36, "longitude": 78.47}}
    with pytest.raises(ValueError, match="same place"):
        build_sql({"haleem": []}, [
            {"name": "Shah Ghouse", "area": "Tolichowki", "known_for": [], "place": place},
            {"name": "Shah Ghouse", "area": "Charminar", "known_for": [], "place": place},
        ])
