from unhype_workers.dishes import DishMatcher


def test_finds_dishes_in_caption_and_hashtags():
    m = DishMatcher.from_file()
    found = {d.dish for d in m.find("Best #biryani in Hyderabad?? Plus Irani chai & Osmania biscuits")}
    assert {"hyderabadi biryani", "irani chai", "osmania biscuit"} <= found


def test_matches_telugu_script():
    m = DishMatcher.from_file()
    assert "haleem" in {d.dish for d in m.find("ఈ హలీం అసలు సూపర్")}


def test_fuzzy_typo():
    m = DishMatcher({"haleem": ["haleem"]})
    matches = m.find("halleem season is here")
    assert matches and matches[0].dish == "haleem" and not matches[0].exact


def test_no_false_positive():
    m = DishMatcher.from_file()
    assert m.find("Sunset at Hussain Sagar") == []
