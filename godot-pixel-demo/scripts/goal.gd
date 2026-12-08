extends Area2D
## Цель / Goal (выход с уровня)
## Area2D: при входе игрока показываем «Победа!» и останавливаем игру.


func _ready() -> void:
	body_entered.connect(_on_body_entered)


func _on_body_entered(body: Node2D) -> void:
	# Только игрок (группа "player") может выиграть.
	if not body.is_in_group("player"):
		return

	var hud := get_tree().get_first_node_in_group("hud")
	if hud and hud.has_method("show_win"):
		hud.show_win()

	# Останавливаем физику игрока, чтобы он не «убежал» после победы.
	body.set_physics_process(false)
	body.velocity = Vector2.ZERO
