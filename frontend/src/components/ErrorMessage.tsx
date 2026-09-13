interface ErrorMessageProps {
  message: string;
}

export function ErrorMessage({ message }: ErrorMessageProps) {
  return (
    <div className="error-message" data-testid="error-message" role="alert">
      {message}
    </div>
  );
}
