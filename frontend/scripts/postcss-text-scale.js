/**
 * Text size support. Rewrites every fixed text size in the CSS (px or rem, including the
 * Tailwind text-* utilities and `font:` shorthands) to follow one setting:
 *
 *   font-size: 14px  ->  font-size: calc(14px * var(--ts, 1))
 *
 * --ts is 1 by default, so nothing changes until the user picks Large or Extra large
 * (see src/lib/textSize.ts). Spacing, widths and icons stay in px/rem and do not grow,
 * so the layout keeps its shape and long lines simply wrap. em/% sizes already follow
 * their parent and are left alone.
 */
const SCALE = 'var(--ts, 1)';
const FIXED = /\d(?:px|rem)\b/;

function scale(value) {
  const v = value.trim();
  if (!FIXED.test(v) || v.includes('--ts')) return null;
  return `calc(${v} * ${SCALE})`;
}

/* `font: [style] [weight] SIZE[/LINE-HEIGHT] family` -> scale SIZE (and a px LINE-HEIGHT). */
function scaleFontShorthand(value) {
  if (value.includes('--ts')) return null;
  let changed = false;
  const out = value.replace(/(^|\s)(\d*\.?\d+(?:px|rem))(?:\/(\d*\.?\d+(?:px|rem)?))?(?=\s)/, (m, pre, size, lh) => {
    changed = true;
    const line = lh ? `/${/(px|rem)$/.test(lh) ? `calc(${lh} * ${SCALE})` : lh}` : '';
    return `${pre}calc(${size} * ${SCALE})${line}`;
  });
  return changed ? out : null;
}

const plugin = () => ({
  postcssPlugin: 'text-scale',
  OnceExit(root) {
    root.walkDecls((decl) => {
      let next = null;
      if (decl.prop === 'font-size' || decl.prop === 'line-height') next = scale(decl.value);
      else if (decl.prop === 'font') next = scaleFontShorthand(decl.value);
      if (next) decl.value = next;
    });
  },
});
plugin.postcss = true;

export default plugin;
