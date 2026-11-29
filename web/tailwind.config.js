/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#eef8fb', 100: '#d5eef5', 200: '#a9dceb', 300: '#6cc2da', 400: '#2f9fbf', 500: '#137f9f', 600: '#0d5c75', 700: '#0a4a5f', 800: '#083c4d', 900: '#052a37' },
        accent: { 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2' },
        coral: { 50: '#fff4f1', 100: '#ffe4dc', 400: '#f58a6d', 500: '#ec6a4c', 600: '#d4502f' },
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        panel: 'rgb(var(--panel) / <alpha-value>)',
        sunken: 'rgb(var(--sunken) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15,23,42,.04)',
        pop: '0 4px 6px -1px rgba(15,23,42,.07), 0 2px 4px -2px rgba(15,23,42,.05)',
        modal: '0 20px 25px -5px rgba(15,23,42,.12), 0 8px 10px -6px rgba(15,23,42,.08)',
      },
    },
  },
  plugins: [],
};
