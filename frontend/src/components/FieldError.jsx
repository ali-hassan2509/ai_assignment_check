export default function FieldError({ error }) {
  if (!error) return null;
  return <p className="mt-1 text-sm text-rose-600">{error.message || error}</p>;
}
