/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        lavender: {
          canvas: '#efe8ff',
          surface: '#fbf7ff',
          field: '#f6efff',
          soft: '#eaddff',
          glow: '#dfccff',
          line: '#d9c7f2',
          outline: '#bea6de',
          primary: '#6333b0',
          strong: '#4a2385',
          muted: '#594673',
          ink: '#2d1948',
        },
        slate: {
          50: '#FAF8FF',
          100: '#F3EEFF',
          200: '#E7DDF8',
          300: '#D2C3EA',
          400: '#AD96D0',
          500: '#8A6CB0',
          600: '#6C508F',
          700: '#533A75',
          800: '#402A60',
          900: '#34234F',
          950: '#24163A',
        },
        navy: {
          900: '#0F172A',
          800: '#1E293B',
        },
      },
    },
  },
  plugins: [],
};
