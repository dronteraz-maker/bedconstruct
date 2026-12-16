/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cad: {
          950: '#0b0e13',
          900: '#10151d',
          850: '#141b25',
          800: '#1a2330',
          700: '#243040',
          600: '#33445a',
          line: '#2a3646',
          accent: '#f59e0b',
          info: '#38bdf8',
          ok: '#34d399',
          danger: '#ef4444',
        },
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['10px', '14px'],
      },
    },
  },
  plugins: [],
};
