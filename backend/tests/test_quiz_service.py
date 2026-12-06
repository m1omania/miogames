import pytest
from fastapi import HTTPException

from app.schemas.miogames import MiogamesQuizConfigIn, MiogamesQuizQuestionIn
from app.services.quiz_service import validate_and_dump_quiz


def test_quiz_required_for_quiz_theme():
    with pytest.raises(HTTPException):
        validate_and_dump_quiz(None, theme="quiz")


def test_quiz_dump_ok():
    raw = validate_and_dump_quiz(
        MiogamesQuizConfigIn(
            attempts_per_question=1,
            questions=[
                MiogamesQuizQuestionIn(
                    id="q1",
                    text="Где штаб?",
                    options=["Москва", "Казань", "Сочи", "Пермь"],
                    correct_index=0,
                    hint="Главная",
                    reward_credits=40,
                )
            ],
        ),
        theme="quiz",
    )
    assert raw and '"q1"' in raw
    assert validate_and_dump_quiz(None, theme="airship") is None
