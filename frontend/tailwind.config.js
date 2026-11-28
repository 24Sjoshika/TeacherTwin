/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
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