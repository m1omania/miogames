extends CharacterBody2D
## Игрок / Player
## CharacterBody2D — узел для персонажа, который ходит и прыгает.
## Движение через velocity + move_and_slide().

const SPEED := 90.0
const JUMP_VELOCITY := -220.0
const GRAVITY := 700.0

## Стартовая позиция — нужна, чтобы перезапустить уровень после шипов.
var spawn_position: Vector2


func _ready() -> void:
	spawn_position = global_position


func _physics_process(delta: float) -> void:
	# Гравитация, пока не стоим на полу.
	if not is_on_floor():
		velocity.y += GRAVITY * delta

	# Прыжок только с пола (Space / W / Up).
	if Input.is_action_just_pressed("jump") and is_on_floor():
		velocity.y = JUMP_VELOCITY

	# Влево / вправо. get_axis даёт -1, 0 или 1.
	var direction := Input.get_axis("move_left", "move_right")
	if direction != 0.0:
		velocity.x = direction * SPEED
	else:
		velocity.x = move_toward(velocity.x, 0.0, SPEED)

	# Двигает тело и обрабатывает столкновения с StaticBody2D / TileMap.
	move_and_slide()


## Вызывается из hazard.gd при касании шипов / kill-зоны.
func die() -> void:
	global_position = spawn_position
	velocity = Vector2.ZERO
