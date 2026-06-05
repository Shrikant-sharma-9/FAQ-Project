/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  darkMode: 'class', // support class-based dark mode
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f5f7fa',
          100: '#e4e8f0',
          200: '#cdd5e1',
          300: '#aab7cc',
          400: '#8192b3',
          500: '#5c7099',
          600: '#46567a',
          700: '#384562',
          800: '#2d374f',
          900: '#252d41',
          950: '#151a26',
        },
        navy: {
          50: '#f0f3fa',
          100: '#dde4f3',
          200: '#c0cce9',
          300: '#95abd9',
          400: '#6482c4',
          500: '#4361ab',
          600: '#344b8d',
          700: '#2b3c74',
          800: '#273461',
          900: '#242e53',
          950: '#151a30',
        },
        indigo: {
          500: '#4f46e5',
        }
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
