/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        fire: '#FF4500',
        water: '#1E90FF',
        electric: '#FFD700',
        wood: '#32CD32',
        rarity: {
          common: '#9E9E9E',
          rare: '#2196F3',
          epic: '#9C27B0',
          legendary: '#FF6F00',
        },
      },
      animation: {
        'bounce-slow': 'bounce 2s infinite',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
}
