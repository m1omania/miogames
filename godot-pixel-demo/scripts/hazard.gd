extends Area2D
## Опасность / Hazard (шипы, kill-зона)
## Area2D не блокирует движение — только детектит пересечения.
## Когда игрок входит в зону → вызываем player.die().


func _ready() -> void:
	body_entered.connect(_on_body_entered)


func _on_body_entered(body: Node2D) -> void:
	# Проверяем, что это игрок (у него есть метод die).
	if body.has_method("die"):
		body.die()
