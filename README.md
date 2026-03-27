# World Warmer

World Warmer is a small React guessing game built around an interactive 3D globe. A random country is selected as the target, and each guess tells you whether you are getting warmer or colder relative to that hidden country.

The map is rendered on a `canvas` using D3's orthographic projection, with country geometry coming from `world-atlas` and metadata/alias handling coming from `world-countries`.

## Features

- Random hidden-country game loop
- Warm/colder feedback after each guess
- Adjacent-country hinting for bordering guesses
- Autocomplete for country names and aliases
- Rotating, draggable globe rendered with D3
- Answer reveal and new-game controls
- Responsive layout for desktop and mobile

## Tech Stack

- React 19
- Vite
- D3
- `topojson-client`
- `world-atlas`
- `world-countries`

## Getting Started

### Prerequisites

- Node.js 18+ recommended
- Yarn or npm

### Install

```bash
yarn install
```

If you prefer npm:

```bash
npm install
```

### Run in Development

```bash
yarn dev
```

Then open the local Vite URL shown in the terminal.

### Build for Production

```bash
yarn build
```

### Preview the Production Build

```bash
yarn preview
```

## How to Play

1. Start typing a country name and submit a guess.
2. The game compares your guess to the hidden country.
3. You will be told whether the guess is warmer or colder than your previous attempt.
4. If your guess borders the target country, the game tells you that as an extra hint.
5. Keep guessing until you hit the target, or use `Show Answer` to reveal it.

## Project Structure

```text
.
|-- src/
|   |-- App.jsx
|   |-- main.jsx
|   `-- styles.css
|-- index.html
|-- package.json
`-- vite.config.js
```

## Implementation Notes

- Country guesses are normalized against multiple aliases, including common names, official names, and country codes.
- Correct guesses are detected by geographic proximity to the target country's centroid.
- Previous guesses are color-coded directly on the globe based on their distance from the target.
- The globe auto-rotates until the user drags it or pauses motion manually.

## Scripts

- `yarn dev` starts the Vite development server
- `yarn build` creates a production build in `dist/`
- `yarn preview` serves the production build locally

## License

MIT
