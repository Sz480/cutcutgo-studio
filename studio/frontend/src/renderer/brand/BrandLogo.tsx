import { BRAND_COLORS, ICON_PATHS, WORDMARK } from './logoPaths'

/** Word mark "Treecut" with the crown over the T. "Tree" follows the text colour (light and dark scheme). */
export function WordMark({ className, title = 'Treecut' }: { className?: string; title?: string }) {
  return (
    <svg viewBox={WORDMARK.viewBox} className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <path d={WORDMARK.crown} fill={BRAND_COLORS.leaf} />
      <path d={WORDMARK.tree} fill="currentColor" />
      <path d={WORDMARK.cut} fill={BRAND_COLORS.cut} />
    </svg>
  )
}

/** The square app icon: tile, crown and T. */
export function IconMark({ className, title = 'Treecut' }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <defs>
        <clipPath id="treecut-crown"><path d={ICON_PATHS.crown} /></clipPath>
      </defs>
      <path d={ICON_PATHS.tile} fill={BRAND_COLORS.tile} stroke={BRAND_COLORS.tileEdge} strokeWidth={6} />
      <path d={ICON_PATHS.crown} fill={BRAND_COLORS.leaf} />
      <path d={ICON_PATHS.light} fill={BRAND_COLORS.leafLight} clipPath="url(#treecut-crown)" />
      <path d={ICON_PATHS.t} fill={BRAND_COLORS.trunk} />
    </svg>
  )
}
