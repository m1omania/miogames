export function LoadingState() {
  return (
    <div className="loading-state" data-testid="loading-state" role="status">
      <div className="spinner" aria-hidden="true" />
      <div>
        <p>Загружаем наблюдения…</p>
        <p className="loading-hint">Проверка цен пока выполняется через mock-адаптер.</p>
      </div>
    </div>
  );
}
