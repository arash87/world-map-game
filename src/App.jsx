import { useEffect, useMemo, useRef, useState } from "react";
import { geoCentroid, geoGraticule10, geoOrthographic, geoPath } from "d3";
import { feature, neighbors } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import worldCountries from "world-countries";

const EARTH_RADIUS_KM = 6371;
const MAX_DISTANCE_KM = 20040;
const PROXIMITY_THRESHOLD_KM = 45;
const DISTANCE_COLOR_STOPS = [
  { maxDistance: 500, color: "#991b1b" },
  { maxDistance: 1200, color: "#dc2626" },
  { maxDistance: 2500, color: "#f97316" },
  { maxDistance: 4500, color: "#facc15" },
  { maxDistance: 7000, color: "#fde68a" },
  { maxDistance: 10000, color: "#93c5fd" },
  { maxDistance: Infinity, color: "#2563eb" },
];

const COUNTRY_BY_NUMERIC = new Map();
const NORMALIZED_LOOKUP = new Map();

for (const country of worldCountries) {
  if (country.ccn3) {
    COUNTRY_BY_NUMERIC.set(country.ccn3, country.name.common);
  }

  const aliases = [
    country.name.common,
    country.name.official,
    country.cca2,
    country.cca3,
    ...(country.altSpellings ?? []),
  ].filter(Boolean);

  for (const name of aliases) {
    NORMALIZED_LOOKUP.set(normalize(name), country.name.common);
  }
}

const geometries = worldAtlas.objects.countries.geometries;
const countryFeatures = feature(worldAtlas, worldAtlas.objects.countries).features
  .map((country) => {
    const numericId = String(country.id).padStart(3, "0");
    return {
      ...country,
      id: numericId,
      properties: {
        ...country.properties,
        name: COUNTRY_BY_NUMERIC.get(numericId) ?? "Unknown",
      },
    };
  })
  .filter((country) => country.properties.name !== "Unknown");

const countryByName = new Map(
  countryFeatures.map((country) => [country.properties.name, country]),
);

const neighborIdsByCountryId = (() => {
  const graph = neighbors(geometries);
  const idByIndex = geometries.map((entry) => String(entry.id).padStart(3, "0"));
  const output = new Map();

  graph.forEach((neighborIndexes, index) => {
    const countryId = idByIndex[index];
    const adjacentIds = neighborIndexes
      .map((neighborIndex) => idByIndex[neighborIndex])
      .filter(Boolean);
    output.set(countryId, new Set(adjacentIds));
  });

  return output;
})();

const countryNames = [...countryByName.keys()].sort((a, b) => a.localeCompare(b));

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pickTargetCountry() {
  return countryFeatures[Math.floor(Math.random() * countryFeatures.length)];
}

function haversineDistance([lonA, latA], [lonB, latB]) {
  const dLat = toRadians(latB - latA);
  const dLon = toRadians(lonB - lonA);
  const a1 = toRadians(latA);
  const a2 = toRadians(latB);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a1) * Math.cos(a2) * Math.sin(dLon / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function getGuessColor(guess) {
  if (guess.isCorrect) {
    return "#22c55e";
  }

  for (const stop of DISTANCE_COLOR_STOPS) {
    if (guess.distance <= stop.maxDistance) {
      return stop.color;
    }
  }

  return "#2563eb";
}

function App() {
  const canvasRef = useRef(null);
  const rotationRef = useRef([0, -13, 0]);
  const dragStateRef = useRef({
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });
  const [inputValue, setInputValue] = useState("");
  const [targetCountry, setTargetCountry] = useState(() => pickTargetCountry());
  const [guessHistory, setGuessHistory] = useState([]);
  const [feedback, setFeedback] = useState("Type a country to start.");
  const [isAutoRotate, setIsAutoRotate] = useState(true);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(-1);

  const guessedById = useMemo(() => {
    const map = new Map();
    guessHistory.forEach((entry) => map.set(entry.id, entry));
    return map;
  }, [guessHistory]);

  const suggestedCountries = useMemo(() => {
    const normalizedInput = normalize(inputValue.trim());
    if (!normalizedInput) {
      return [];
    }

    const availableCountries = countryNames.filter(
      (name) => !guessHistory.some((entry) => entry.name === name),
    );

    const startsWithMatches = [];
    const containsMatches = [];

    for (const name of availableCountries) {
      const normalizedName = normalize(name);
      if (normalizedName.startsWith(normalizedInput)) {
        startsWithMatches.push(name);
      } else if (normalizedName.includes(normalizedInput)) {
        containsMatches.push(name);
      }
    }

    return [...startsWithMatches, ...containsMatches].slice(0, 6);
  }, [guessHistory, inputValue]);

  useEffect(() => {
    if (suggestedCountries.length === 0) {
      setSelectedSuggestionIndex(-1);
      return;
    }

    setSelectedSuggestionIndex((current) =>
      current >= suggestedCountries.length ? 0 : current,
    );
  }, [suggestedCountries]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const ctx = canvas.getContext("2d");
    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      const pixelWidth = Math.floor(width * dpr);
      const pixelHeight = Math.floor(height * dpr);

      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const gradient = ctx.createRadialGradient(
        width * 0.15,
        height * 0.15,
        40,
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.72,
      );
      gradient.addColorStop(0, "rgba(125,211,252,0.26)");
      gradient.addColorStop(1, "rgba(15,23,42,0.82)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      const projection = geoOrthographic()
        .fitExtent(
          [
            [24, 24],
            [width - 24, height - 24],
          ],
          { type: "Sphere" },
        )
        .rotate(rotationRef.current);

      const path = geoPath(projection, ctx);

      ctx.beginPath();
      path({ type: "Sphere" });
      ctx.fillStyle = "#1e3a5f";
      ctx.fill();
      ctx.strokeStyle = "rgba(226,232,240,0.38)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      path(geoGraticule10());
      ctx.strokeStyle = "rgba(226,232,240,0.18)";
      ctx.lineWidth = 0.6;
      ctx.stroke();

      for (const country of countryFeatures) {
        const guess = guessedById.get(country.id);
        ctx.beginPath();
        path(country);
        ctx.fillStyle = guess ? getGuessColor(guess) : "#dbeafe";
        ctx.fill();
        ctx.strokeStyle = "rgba(15,23,42,0.8)";
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }

      if (guessHistory.at(-1)?.isCorrect || isAnswerRevealed) {
        ctx.beginPath();
        path(targetCountry);
        ctx.strokeStyle = "#86efac";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      if (isAutoRotate) {
        rotationRef.current = [
          (rotationRef.current[0] + 0.19) % 360,
          rotationRef.current[1],
          0,
        ];
      }

      animationId = requestAnimationFrame(draw);
    };

    let animationId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animationId);
  }, [guessHistory, guessedById, isAnswerRevealed, isAutoRotate, targetCountry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const onPointerDown = (event) => {
      dragStateRef.current = {
        active: true,
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      setIsAutoRotate(false);
      canvas.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event) => {
      if (
        !dragStateRef.current.active ||
        dragStateRef.current.pointerId !== event.pointerId
      ) {
        return;
      }

      const deltaX = event.clientX - dragStateRef.current.lastX;
      const deltaY = event.clientY - dragStateRef.current.lastY;

      rotationRef.current = [
        (rotationRef.current[0] + deltaX * 0.45) % 360,
        clamp(rotationRef.current[1] - deltaY * 0.35, -85, 85),
        0,
      ];

      dragStateRef.current = {
        ...dragStateRef.current,
        lastX: event.clientX,
        lastY: event.clientY,
      };
    };

    const onPointerEnd = (event) => {
      if (dragStateRef.current.pointerId === event.pointerId) {
        dragStateRef.current = {
          active: false,
          pointerId: null,
          lastX: 0,
          lastY: 0,
        };
      }
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerEnd);
    canvas.addEventListener("pointercancel", onPointerEnd);
    canvas.addEventListener("pointerleave", onPointerEnd);

    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerEnd);
      canvas.removeEventListener("pointercancel", onPointerEnd);
      canvas.removeEventListener("pointerleave", onPointerEnd);
    };
  }, []);

  const onGuessSubmit = (event) => {
    event.preventDefault();
    const normalizedInput = normalize(inputValue.trim());

    if (!normalizedInput) {
      setFeedback("Enter a country name first.");
      return;
    }

    const canonicalName = NORMALIZED_LOOKUP.get(normalizedInput);
    if (!canonicalName) {
      setFeedback(`"${inputValue}" is not recognized. Try another country name.`);
      return;
    }

    const guessedCountry = countryByName.get(canonicalName);
    if (!guessedCountry) {
      setFeedback(`"${canonicalName}" is not available in the game map.`);
      return;
    }

    if (guessHistory.some((entry) => entry.id === guessedCountry.id)) {
      setFeedback(`${canonicalName} has already been guessed.`);
      return;
    }

    const guessDistance = haversineDistance(
      geoCentroid(guessedCountry),
      geoCentroid(targetCountry),
    );
    const previousGuess = guessHistory.at(-1);
    const trend =
      previousGuess == null
        ? "first"
        : guessDistance < previousGuess.distance
          ? "warmer"
          : guessDistance > previousGuess.distance
            ? "colder"
            : "same";

    const isCorrect = guessDistance < PROXIMITY_THRESHOLD_KM;
    const isAdjacent =
      !isCorrect &&
      neighborIdsByCountryId.get(guessedCountry.id)?.has(targetCountry.id);

    const nextGuess = {
      id: guessedCountry.id,
      name: canonicalName,
      distance: guessDistance,
      trend,
      isCorrect,
      isAdjacent,
    };

    const [guessLongitude, guessLatitude] = geoCentroid(guessedCountry);
    rotationRef.current = [-guessLongitude, -guessLatitude, 0];
    setIsAutoRotate(false);
    setGuessHistory((current) => [...current, nextGuess]);
    setInputValue("");

    if (isCorrect) {
      setFeedback(`Exact hit. The target was ${targetCountry.properties.name}.`);
      return;
    }

    if (trend === "first") {
      setFeedback(`${canonicalName} is your starting point.`);
      return;
    }

    if (isAdjacent) {
      setFeedback(
        `${canonicalName} is ${trend} and borders the target country.`,
      );
      return;
    }

    setFeedback(`${canonicalName} is ${trend}.`);
  };

  const onInputKeyDown = (event) => {
    if (suggestedCountries.length === 0) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedSuggestionIndex((current) =>
        current < 0 ? 0 : (current + 1) % suggestedCountries.length,
      );
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedSuggestionIndex((current) =>
        current < 0
          ? suggestedCountries.length - 1
          : (current - 1 + suggestedCountries.length) % suggestedCountries.length,
      );
      return;
    }

    if (event.key === "Enter" && selectedSuggestionIndex >= 0) {
      event.preventDefault();
      setInputValue(suggestedCountries[selectedSuggestionIndex]);
      setSelectedSuggestionIndex(-1);
      return;
    }

    if (event.key === "Escape") {
      setSelectedSuggestionIndex(-1);
    }
  };

  const startNewGame = () => {
    rotationRef.current = [0, -13, 0];
    setTargetCountry(pickTargetCountry());
    setGuessHistory([]);
    setInputValue("");
    setFeedback("New game started. Enter your first country.");
    setIsAutoRotate(true);
    setIsAnswerRevealed(false);
    setSelectedSuggestionIndex(-1);
  };

  const revealAnswer = () => {
    const [targetLongitude, targetLatitude] = geoCentroid(targetCountry);
    rotationRef.current = [-targetLongitude, -targetLatitude, 0];
    setInputValue("");
    setIsAutoRotate(false);
    setIsAnswerRevealed(true);
    setFeedback(`Answer revealed: ${targetCountry.properties.name}.`);
    setSelectedSuggestionIndex(-1);
  };

  const won = guessHistory.at(-1)?.isCorrect;
  const roundOver = won || isAnswerRevealed;

  return (
    <main className="app-shell">
      <section className="panel">
        <h1>World Warmer</h1>
        <p className="subtitle">
          Guess the hidden country. Each guess tells you whether you are getting
          warmer or colder.
        </p>

        <form className="guess-form" onSubmit={onGuessSubmit}>
          <div className="guess-input-wrap">
            <input
              className="guess-input"
              type="text"
              value={inputValue}
              onChange={(event) => {
                setInputValue(event.target.value);
                setSelectedSuggestionIndex(-1);
              }}
              onKeyDown={onInputKeyDown}
              placeholder="Type a country name"
              autoComplete="off"
              disabled={roundOver}
            />
            {suggestedCountries.length > 0 ? (
              <ul className="suggestions-list">
                {suggestedCountries.map((name, index) => (
                  <li key={name}>
                    <button
                      type="button"
                      className={`suggestion-item ${
                        index === selectedSuggestionIndex ? "is-selected" : ""
                      }`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setInputValue(name);
                        setSelectedSuggestionIndex(index);
                      }}
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <button className="primary-action" type="submit" disabled={roundOver}>
            Guess
          </button>
          <button type="button" onClick={startNewGame}>
            New Game
          </button>
        </form>

        <p className="feedback">{feedback}</p>

        <div className="meta-row">
          <span>Guesses: {guessHistory.length}</span>
          <span>{isAutoRotate ? "Globe moving" : "Globe paused"}</span>
        </div>

        <div className="secondary-actions">
          <button type="button" onClick={() => setIsAutoRotate((current) => !current)}>
            {isAutoRotate ? "Pause Globe" : "Resume Globe"}
          </button>
          <button type="button" onClick={revealAnswer} disabled={roundOver}>
            Show Answer
          </button>
        </div>

        <ul className="guess-log">
          {guessHistory
            .slice()
            .reverse()
            .map((guess) => (
              <li key={guess.id}>
                <strong>{guess.name}</strong>
                <span>
                  {guess.isCorrect
                    ? "goal"
                    : guess.isAdjacent
                      ? `${guess.trend} + adjacent`
                      : guess.trend}
                </span>
              </li>
            ))}
        </ul>
      </section>

      <section className="globe-wrap">
        <div className="globe-hint">Drag the globe to inspect nearby countries.</div>
        <canvas ref={canvasRef} />
      </section>
    </main>
  );
}

export default App;
