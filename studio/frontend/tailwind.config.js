/** @type {import('tailwindcss').Config} */

// neutral and gray share one scale made of CSS variables (see src/renderer/assets/main.css):
// dark is Tailwind's own scale, the class `light` on <html> mirrors it.
const scale = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(k => [k, `rgb(var(--n-${k}) / <alpha-value>)`])
)

export default {
  content: ['./src/renderer/**/*.{ts,tsx,html}', './src/renderer/index.html'],
  theme: { extend: { colors: { neutral: scale, gray: scale } } },
  plugins: [],
}
