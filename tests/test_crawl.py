from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from royale.extensions import db
from royale.models import Crawl, CrawlDeck, utcnow
from royale.services import crawl
from royale.services.deck_store import signature
from royale.services.royale_client import NotFoundError, RoyaleAPIError

A = [8, 2, 1, 4, 5, 6, 7, 9]
B = [1, 3, 4, 5, 6, 7, 8, 9]
NOON = datetime(2026, 12, 1, 12)


def side(tag, cards, crowns):
    return {
        "tag": tag,
        "crowns": crowns,
        "cards": [{"id": i} for i in cards],
        "supportCards": [{"id": 159}],
    }


def battle(me, opponent, at=NOON, **changes):
    return {
        "type": "pathOfLegend",
        "battleTime": at.strftime("%Y%m%dT%H%M%S.000Z"),
        "leagueNumber": 7,
        "team": [side(*me)],
        "opponent": [side(*opponent)],
        **changes,
    }


class FakeClient:
    """`logs` maps player tags to battle logs, or to an error to raise."""

    def __init__(self, logs, seeds=("#1",)):
        self.logs, self.seeds, self.requested = logs, seeds, []

    def top_players_last_season(self, limit):
        return [{"tag": tag} for tag in self.seeds[:limit]]

    def battle_log(self, tag):
        self.requested.append(tag)
        result = self.logs.get(tag, [])
        if isinstance(result, Exception):
            raise result
        return result


@pytest.fixture
def counter():
    return crawl.BattleCounter(NOON - timedelta(days=1), NOON + timedelta(days=1))


def totals(counter):
    return {key: (d.games, d.wins, len(d.players)) for key, d in counter.decks.items()}


def run(client, players=100):
    return crawl.crawl_battles(client, 1000, players, 1e9, window_days=30)


def many_battles(number, at, cards=A):
    return [
        battle(("#1", cards, 1), ("#2", B, 0), at - timedelta(minutes=i)) for i in range(number)
    ]


def test_both_sides_count_and_card_order_does_not_matter(counter):
    counter.add(battle(("#1", A, 3), ("#2", B, 1)))
    counter.add(battle(("#3", A[::-1], 0), ("#2", B, 1)))
    assert totals(counter) == {signature(A): (2, 1, 2), signature(B): (2, 1, 1)}


def test_battle_in_both_players_logs_counts_once(counter):
    counter.add(battle(("#1", A, 3), ("#2", B, 1)))
    counter.add(battle(("#2", B, 1), ("#1", A, 3)))
    assert counter.battles == 1
    assert totals(counter) == {signature(A): (1, 1, 1), signature(B): (1, 0, 1)}


@pytest.mark.parametrize(
    "ignored",
    [
        *(battle(("#1", A, 1), ("#2", B, 0), type=t) for t in ("PvP", "trail", "riverRacePvP")),
        battle(("#1", A, 1), ("#2", B, 1)),  # draw
        battle(("#1", A + B, 1), ("#2", B, 0)),  # several decks
        battle(("#1", A, 1), ("#2", B, 0), at=NOON - timedelta(days=2)),
        battle(("#1", A, 1), ("#2", B, 0), at=NOON + timedelta(days=1)),
    ],
)
def test_other_battles_are_ignored(counter, ignored):
    counter.add(ignored)
    assert counter.battles == 0 and not counter.decks


def test_follows_ranked_opponents_highest_league_first(counter, monkeypatch):
    monkeypatch.setattr(crawl, "BATCH_SIZE", 1)
    me = ("#1", A, 1)
    client = FakeClient(
        {
            "#1": [
                battle(me, ("#low", B, 0), leagueNumber=2),
                battle(me, ("#high", B, 0), leagueNumber=7),
                battle(me, ("#ladder", B, 0), type="PvP"),
            ],
            "#high": [battle(("#high", B, 0), me)],
        }
    )
    assert crawl.read_battle_logs(client, counter, ["#1"], 100, 1e9) == 3
    assert client.requested == ["#1", "#high", "#low"]

    client.requested.clear()
    assert crawl.read_battle_logs(client, counter, ["#1"], 2, 1e9) == 2
    assert client.requested == ["#1", "#high"]


def test_stores_totals_without_rare_decks(app):
    recent = utcnow() - timedelta(hours=1)
    rare = many_battles(1, recent + timedelta(minutes=1), [*A[:7], 11])
    result = run(FakeClient({"#1": many_battles(5, recent) + rare}))
    assert result.battles == 6  # the rare deck still counts towards the total
    stored = {d.signature: d for d in db.session.scalars(select(CrawlDeck))}
    assert set(stored) == {signature(A), signature(B)}
    deck = stored[signature(A)]
    assert (deck.games, deck.wins, deck.players, deck.tower_troop_id) == (5, 5, 1, 159)
    assert (deck.card_order, deck.forms) == ("8,2,1,4,5,6,7,9", "0,0,0")


@pytest.mark.parametrize(
    "listed, order, forms",
    [
        ([1, 2, 1], [10, 20, 30], (1, 2, 1)),
        ([1, 2, 2], [10, 20, 30], (1, 2, 2)),
        ([1, 0, 1], [10, 20, 30], (1, 0, 1)),
        ([0, 2, 1], [10, 20, 30], (0, 2, 1)),
        ([0, 1, 1], [20, 10, 30], (1, 0, 1)),  # evolved champion in slot 3
    ],
)
def test_evolutions_and_heroes_go_in_their_slots(listed, order, forms):
    cards = [{"id": i, "evolutionLevel": f} for i, f in zip([10, 20, 30], listed)]
    cards += [{"id": i} for i in (8, 4, 5, 6, 7)]
    assert crawl.arrange(cards) == ((*order, 4, 5, 6, 7, 8), forms)


def test_most_common_arrangement_is_stored(counter):
    def with_form(form, at):
        fight = battle(("#1", A, 1), ("#2", B, 0), at)
        fight["team"][0]["cards"][0]["evolutionLevel"] = form
        return fight

    for minute, form in enumerate([1, 0, 1]):
        counter.add(with_form(form, NOON + timedelta(minutes=minute)))
    assert crawl.build_crawl_deck("x", counter.decks[signature(A)]).forms == "1,0,0"


def test_second_crawl_counts_only_newer_battles(app):
    client = FakeClient({"#1": many_battles(5, utcnow() - timedelta(hours=1))})
    first = run(client)
    with pytest.raises(RoyaleAPIError, match="No new"):
        run(client)
    first.until -= timedelta(hours=1, minutes=2, seconds=30)
    db.session.commit()
    second = run(client)
    assert second.since == first.until
    assert second.battles == 3


def test_old_crawls_are_deleted(app):
    client = FakeClient({"#1": many_battles(5, utcnow() - timedelta(hours=1))})
    old = run(client)
    old.until -= timedelta(days=31)
    db.session.commit()
    run(client)
    assert db.session.scalar(select(func.count(Crawl.id))) == 1
    assert db.session.scalar(select(func.count()).select_from(CrawlDeck)) == 2


def test_failing_api_stops_the_crawl_and_stores_nothing(app):
    good = many_battles(5, utcnow() - timedelta(hours=1))
    failed = RoyaleAPIError("429")
    with pytest.raises(RoyaleAPIError, match="Most battle logs"):
        run(FakeClient({"#1": good, "#3": failed, "#4": failed}, seeds=("#1", "#3", "#4")))
    assert db.session.scalar(select(func.count(Crawl.id))) == 0

    # A few failures, or accounts that are gone, are normal.
    logs = {"#1": good, "#3": failed, "#4": NotFoundError("404")}
    assert run(FakeClient(logs, seeds=("#1", "#3", "#4"))).players == 3
