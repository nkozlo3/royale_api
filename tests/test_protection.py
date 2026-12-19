from royale.chat import redteam
from royale.chat.protection import RateLimiter, Signer


def limiter(per_minute, per_day):
    now = [0.0]
    return RateLimiter(per_minute, per_day, clock=lambda: now[0]), now


def test_limit_per_visitor_and_minute():
    limit, now = limiter(2, 100)
    assert limit.take("a") is None and limit.take("a") is None
    now[0] = 45
    reason, wait = limit.take("a")
    assert "minute" in reason and wait == 15
    assert limit.take("b") is None  # others are not affected
    now[0] = 60
    assert limit.take("a") is None


def test_limit_per_day_for_everyone():
    limit, now = limiter(10, 2)
    assert limit.take("a") is None and limit.take("b") is None
    now[0] = 3600
    reason, wait = limit.take("c")
    assert "today" in reason and wait == 23 * 3600
    now[0] = 24 * 3600
    assert limit.take("c") is None


def test_quiet_visitors_are_forgotten():
    limit, now = limiter(5, 100)
    limit.take("a")
    now[0] = 61
    limit.take("b")
    assert list(limit.recent) == ["b"]


def test_only_our_own_signature_counts():
    signer = Signer()
    signature = signer.sign("Hello")
    assert signer.is_genuine("Hello", signature)
    assert not signer.is_genuine("Hello!", signature)
    assert not Signer().is_genuine("Hello", signature)


def test_hostile_prompt_script_asks_every_question(monkeypatch, capsys):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setattr(redteam, "SECONDS_BETWEEN", 0)
    monkeypatch.setattr(redteam, "ask_gemini", lambda *args: "An answer.")
    redteam.main()
    assert capsys.readouterr().out.count("A: An answer.") == len(redteam.QUESTIONS)
