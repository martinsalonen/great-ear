/**
 * A play triangle, drawn rather than typed: iPhones show the ▶ character as
 * a colourful emoji.
 */
export function PlayIcon() {
  return (
    <svg
      className="play-icon"
      viewBox="0 0 10 12"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 0v12l10-6z" fill="currentColor" />
    </svg>
  );
}
