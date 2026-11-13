/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          DEFAULT: '#F3F7FC',
          pure:    '#FFFFFF',
          dark:    '#E7EFF9',
          deep:    '#D9E5F4',
        },
        ink: {
          DEFAULT: '#223751',
          subtle:  '#304966',
          mid:     '#425D7B',
          muted:   '#61758D',
          faint:   '#8A9BB0',
        },
        vermilion: {
          DEFAULT: '#5076AE',
          hover:   '#3D6298',
          deep:    '#2D4D7D',
          light:   '#EDF3FC',
          border:  '#C4D5ED',
        },
        divider: {
          DEFAULT: '#D7E2F0',
          dark:    '#BACCE3',
        },
        darkroom: {
          DEFAULT: '#141412',
          card:    '#1C1B18',
          border:  'rgba(255, 255, 255, 0.12)',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'Fira Code',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};

