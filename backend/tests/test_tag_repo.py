from app.services.tag_repo import is_complete_order


def test_complete_order_is_every_id_once_in_any_order():
    assert is_complete_order([3, 1, 2], {1, 2, 3})
    assert is_complete_order([], set())


def test_incomplete_orders_are_refused():
    assert not is_complete_order([1, 2], {1, 2, 3})  # one missing
    assert not is_complete_order([1, 2, 3, 4], {1, 2, 3})  # one too many
    assert not is_complete_order([1, 1, 2, 3], {1, 2, 3})  # one twice
    assert not is_complete_order([1, 1, 2], {1, 2, 3})  # one twice, one missing
