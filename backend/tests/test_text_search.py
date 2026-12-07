import pytest

from app.services.text_search import fold


@pytest.mark.parametrize(
    ("text", "folded"),
    [
        ("Müller", "muller"),
        ("MULLER", "muller"),
        ("Ångström", "angstrom"),
        ("naïve café", "naive cafe"),
        ("ÉTUDE", "etude"),
        ("Dvořák", "dvorak"),
        ("Straße", "strasse"),
        ("already plain", "already plain"),
        ("", ""),
    ],
)
def test_fold_drops_case_and_accents(text, folded):
    assert fold(text) == folded


def test_a_folded_term_is_found_in_folded_text_whichever_side_has_the_accents():
    text = fold("Screening with Active Learning, after Müller et al.")
    assert fold("muller") in text
    assert fold("MÜLLER") in text
    assert fold("active learning") in text
    assert fold("Áctive") in text
