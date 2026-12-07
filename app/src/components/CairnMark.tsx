/** The Cairn mark: four stacked stones. Colour comes from `fill: currentColor`. */
export function CairnMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 28 30" aria-hidden focusable="false">
      <ellipse cx="14" cy="25" rx="12" ry="4.5" />
      <ellipse cx="14" cy="16.5" rx="8.5" ry="4" />
      <ellipse cx="14" cy="9" rx="5.5" ry="3.3" />
      <ellipse cx="14.5" cy="3.4" rx="3" ry="2.4" />
    </svg>
  );
}
