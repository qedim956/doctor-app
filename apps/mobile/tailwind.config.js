// Color values live in src/theme/colors.ts and are injected as CSS variables
// on the root view (src/theme/theme.ts), so light/dark switch automatically.
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: token('primary'),
          soft: token('primary-soft'),
          foreground: token('on-primary'),
        },
        background: token('background'),
        surface: token('surface'),
        border: token('border'),
        foreground: token('foreground'),
        muted: token('muted'),
        danger: {
          DEFAULT: token('danger'),
          soft: token('danger-soft'),
        },
      },
    },
  },
  plugins: [],
};
