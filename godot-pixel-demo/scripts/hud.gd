extends CanvasLayer
## Интерфейс / HUD
## Простые надписи: подсказка управления и сообщение о победе.


@onready var hint_label: Label = $HintLabel
@onready var message_label: Label = $MessageLabel


func _ready() -> void:
	add_to_group("hud")
	message_label.visible = false
	hint_label.text = "A/D или ←/→ — бег · Space/W/↑ — прыжок · шипы = рестарт · зелёный = выход"


func show_win() -> void:
	message_label.text = "Победа! / You win!"
	message_label.visible = true
