import React, { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { WHEAT_SPRITE_URL } from './FarmIcons';

interface LoadingScreenProps {
  realProgress: number;
  isReady: boolean;
  currentFarmId: string;
  onLoginFarmId: (rawFarmId: string) => Promise<{ ok: boolean; message: string }>;
  onComplete: () => void;
}

const LOADING_BG_URL = '/src/assets/images/loading_winter_farm_1797082382425.jpg';

const SNOWFLAKES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 3.7 + (i % 5) * 2.1) % 100}%`,
  size: 4 + (i % 4) * 2.5,
  duration: `${5.5 + (i % 6) * 1.1}s`,
  delay: `-${(i * 0.45) % 6}s`,
  opacity: 0.6 + (i % 4) * 0.1,
}));

function FarmDaySnowLogo() {
  return (
    <svg
      viewBox="0 0 640 190"
      className="w-[min(64vw,430px)] max-h-[30vh] h-auto drop-shadow-[0_10px_14px_rgba(12,56,98,0.42)] animate-logo-float"
      role="img"
      aria-label="FARM DAY"
    >
      <defs>
        {/* Glossy 3D green letter gradient */}
        <linearGradient id="fdGreenMain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9AF24B" />
          <stop offset="38%" stopColor="#4ED328" />
          <stop offset="76%" stopColor="#26A619" />
          <stop offset="100%" stopColor="#177A12" />
        </linearGradient>

        {/* Glossy top reflection inside letters */}
        <linearGradient id="fdGreenGloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Snow cap shading */}
        <linearGradient id="fdSnowCap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#EFF9FF" />
          <stop offset="100%" stopColor="#C4E7FB" />
        </linearGradient>

        {/* Golden wheat gradient */}
        <linearGradient id="fdWheatGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFE97D" />
          <stop offset="55%" stopColor="#F5B41E" />
          <stop offset="100%" stopColor="#C8750A" />
        </linearGradient>

        {/* Warm wooden plaque ribbon glow behind logo */}
        <filter id="fdSoftShadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="3" floodColor="#0F4615" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* Left Golden Wheat Stalk framing the title */}
      <g transform="translate(8, 22) rotate(-26 62 76)">
        <image
          href={WHEAT_SPRITE_URL}
          x="0"
          y="0"
          width="116"
          height="136"
          preserveAspectRatio="xMidYMid meet"
        />
      </g>

      {/* Right Golden Wheat Stalk framing the title */}
      <g transform="translate(632, 22) scale(-1, 1) rotate(-26 62 76)">
        <image
          href={WHEAT_SPRITE_URL}
          x="0"
          y="0"
          width="116"
          height="136"
          preserveAspectRatio="xMidYMid meet"
        />
      </g>

      {/* 3D Extruded "FARM DAY" Letters */}
      <g filter="url(#fdSoftShadow)">
        {/* Deep 3D back extrusion */}
        <text
          x="320"
          y="128"
          textAnchor="middle"
          fontFamily="'Fredoka', 'Nunito', sans-serif"
          fontWeight="700"
          fontSize="94"
          letterSpacing="3"
          fill="#0F4D10"
          stroke="#0A360B"
          strokeWidth="20"
          strokeLinejoin="round"
        >
          FARM DAY
        </text>
        {/* Mid 3D bevel */}
        <text
          x="320"
          y="121"
          textAnchor="middle"
          fontFamily="'Fredoka', 'Nunito', sans-serif"
          fontWeight="700"
          fontSize="94"
          letterSpacing="3"
          fill="#196E14"
          stroke="#135710"
          strokeWidth="15"
          strokeLinejoin="round"
        >
          FARM DAY
        </text>
        {/* Crisp white/lime inner rim */}
        <text
          x="320"
          y="116"
          textAnchor="middle"
          fontFamily="'Fredoka', 'Nunito', sans-serif"
          fontWeight="700"
          fontSize="94"
          letterSpacing="3"
          fill="url(#fdGreenMain)"
          stroke="#D4FF94"
          strokeWidth="5"
          strokeLinejoin="round"
        >
          FARM DAY
        </text>
        {/* Main glossy green fill */}
        <text
          x="320"
          y="116"
          textAnchor="middle"
          fontFamily="'Fredoka', 'Nunito', sans-serif"
          fontWeight="700"
          fontSize="94"
          letterSpacing="3"
          fill="url(#fdGreenMain)"
        >
          FARM DAY
        </text>
        {/* Specular upper gloss band */}
        <text
          x="320"
          y="115"
          textAnchor="middle"
          fontFamily="'Fredoka', 'Nunito', sans-serif"
          fontWeight="700"
          fontSize="94"
          letterSpacing="3"
          fill="url(#fdGreenGloss)"
          clipPath="inset(0 0 46% 0)"
        >
          FARM DAY
        </text>
      </g>

      {/* Fluffy Snow Drifts resting on top of the "FARM DAY" letters */}
      <g stroke="#7CB9DC" strokeWidth="2.4" strokeLinejoin="round">
        {/* Snow over F-A */}
        <path
          d="M84 54 C84 40 104 37 118 44 C128 36 154 36 164 46 C175 40 198 42 203 54 C206 62 195 66 186 61 C177 67 166 64 160 58 C150 66 135 66 126 59 C117 66 104 65 98 59 C90 63 83 60 84 54 Z"
          fill="url(#fdSnowCap)"
        />
        {/* Snow over R-M */}
        <path
          d="M214 53 C214 40 236 37 252 45 C266 35 294 36 306 46 C318 40 335 44 338 54 C340 62 329 66 320 60 C310 66 297 64 290 57 C278 66 263 65 253 58 C243 65 230 63 224 58 C218 62 213 58 214 53 Z"
          fill="url(#fdSnowCap)"
        />
        {/* Snow over D-A-Y */}
        <path
          d="M366 53 C368 39 392 36 408 45 C423 36 452 36 466 46 C480 37 510 38 528 46 C542 41 558 45 559 54 C560 62 549 66 540 61 C529 67 516 65 508 58 C496 66 481 65 470 59 C458 66 442 65 432 58 C420 66 403 65 394 58 C383 64 365 62 366 53 Z"
          fill="url(#fdSnowCap)"
        />
        {/* Sparkling little snow stars */}
        <circle cx="136" cy="30" r="3" fill="#FFFFFF" stroke="none" />
        <circle cx="348" cy="28" r="3.5" fill="#FFFFFF" stroke="none" />
        <circle cx="496" cy="30" r="2.8" fill="#FFFFFF" stroke="none" />
      </g>
    </svg>
  );
}

function PeekingFunnyChicken() {
  return (
    <svg
      viewBox="0 0 180 180"
      className="w-[min(22vw,165px)] h-auto animate-chicken-peek drop-shadow-[0_8px_12px_rgba(15,45,75,0.38)]"
      role="img"
      aria-label="Funny chicken peeking from corner"
    >
      <defs>
        <linearGradient id="chkBody" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#FFF7E6" />
          <stop offset="100%" stopColor="#F2DFC0" />
        </linearGradient>
        <linearGradient id="chkComb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF5252" />
          <stop offset="100%" stopColor="#C91D1D" />
        </linearGradient>
        <linearGradient id="chkBeak" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFD94A" />
          <stop offset="100%" stopColor="#F09412" />
        </linearGradient>
      </defs>

      {/* Red floppy funny comb */}
      <path
        d="M84 44 C78 20 100 14 106 32 C114 14 136 20 132 40 C145 30 156 42 144 56 Z"
        fill="url(#chkComb)"
        stroke="#5E160D"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />

      {/* Plump chicken head & neck leaning in from bottom-right */}
      <path
        d="M52 178 C46 132 62 66 96 46 C128 28 168 48 176 92 L180 178 Z"
        fill="url(#chkBody)"
        stroke="#4B2B15"
        strokeWidth="5"
        strokeLinejoin="round"
      />

      {/* Little cheeky raised wing waving at the edge */}
      <path
        d="M60 156 C32 146 22 124 38 112 C49 104 64 116 70 132"
        fill="#FFF6E2"
        stroke="#4B2B15"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Goofy oversized eyes (classic Hay Day funny chicken expression!) */}
      <ellipse
        cx="95"
        cy="88"
        rx="20"
        ry="22"
        fill="#FFFFFF"
        stroke="#4B2B15"
        strokeWidth="4.2"
      />
      <ellipse
        cx="134"
        cy="91"
        rx="18"
        ry="20"
        fill="#FFFFFF"
        stroke="#4B2B15"
        strokeWidth="4.2"
      />

      {/* Silly slightly cross-eyed pupils */}
      <circle cx="101" cy="89" r="7.5" fill="#1F1612" />
      <circle cx="98" cy="85" r="2.8" fill="#FFFFFF" />
      <circle cx="128" cy="91" r="7" fill="#1F1612" />
      <circle cx="125" cy="87" r="2.5" fill="#FFFFFF" />

      {/* Funny arched eyebrows */}
      <path d="M77 65 Q94 56 109 66" stroke="#4B2B15" strokeWidth="3.8" strokeLinecap="round" fill="none" />
      <path d="M121 68 Q136 60 151 71" stroke="#4B2B15" strokeWidth="3.8" strokeLinecap="round" fill="none" />

      {/* Red wattle under beak */}
      <path
        d="M104 128 C98 144 112 152 117 138 C122 152 135 144 127 128 Z"
        fill="url(#chkComb)"
        stroke="#5E160D"
        strokeWidth="3.8"
        strokeLinejoin="round"
      />

      {/* Wide cheerful cartoon beak */}
      <path
        d="M90 112 C108 100 128 104 136 116 C126 130 100 132 90 112 Z"
        fill="url(#chkBeak)"
        stroke="#4B2B15"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M96 116 Q113 122 130 116" stroke="#8C4805" strokeWidth="2.8" strokeLinecap="round" fill="none" />

      {/* Rosy cheeks */}
      <ellipse cx="76" cy="112" rx="8" ry="5" fill="#FF9AA2" opacity="0.65" />
      <ellipse cx="147" cy="115" rx="8" ry="5" fill="#FF9AA2" opacity="0.65" />
    </svg>
  );
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  realProgress,
  isReady,
  currentFarmId,
  onLoginFarmId,
  onComplete,
}) => {
  const [progress, setProgress] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [showLoginBox, setShowLoginBox] = useState(false);
  const [farmIdInput, setFarmIdInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const realProgressRef = React.useRef(realProgress);
  realProgressRef.current = realProgress;
  const isReadyRef = React.useRef(isReady);
  isReadyRef.current = isReady;
  const showLoginRef = React.useRef(showLoginBox);
  showLoginRef.current = showLoginBox;

  useEffect(() => {
    const MIN_DURATION_MS = 2800;
    const start = performance.now();
    let rafId = 0;
    let doneTimer = 0;
    let displayProgress = 0;
    let finished = false;

    const tick = (now: number) => {
      const elapsed = now - start;
      const timeRatio = Math.min(1, elapsed / MIN_DURATION_MS);
      const actualRatio = realProgressRef.current;
      const ready = isReadyRef.current;

      // Target tracks both smooth visual pacing AND real async preload progress,
      // holding just shy of 100% if assets or the isometric farm canvas are still warming up.
      const targetRatio =
        ready && timeRatio >= 1
          ? 1
          : Math.min(0.97, Math.min(timeRatio, actualRatio * 0.92 + 0.08));

      displayProgress += (targetRatio - displayProgress) * (ready && timeRatio >= 1 ? 0.35 : 0.14);
      if (ready && timeRatio >= 1 && displayProgress > 0.992) {
        displayProgress = 1;
      }

      setProgress(Math.min(100, displayProgress * 100));

      if (displayProgress >= 1 && ready && !finished && !showLoginRef.current) {
        finished = true;
        setProgress(100);
        setFadingOut(true);
        doneTimer = window.setTimeout(() => {
          onComplete();
        }, 280);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (doneTimer) window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleFirstTap = () => {
    soundEngine.unlockAndStartMusic();
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmIdInput.trim() || loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const res = await onLoginFarmId(farmIdInput);
      if (res.ok) {
        setShowLoginBox(false);
        setFadingOut(true);
        window.setTimeout(() => onComplete(), 220);
      } else {
        setLoginError(res.message);
      }
    } catch {
      setLoginError('Connection error, please try again.');
    } finally {
      setLoginBusy(false);
    }
  };

  return (
    <div
      onPointerDown={handleFirstTap}
      className={`fixed inset-0 z-50 w-full h-[100dvh] overflow-hidden select-none transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background: 'linear-gradient(180deg, #32A9F5 0%, #7BD3FF 52%, #E8F7FF 76%, #FFFFFF 100%)',
      }}
    >
      {/* Full-bleed winter farm illustration backdrop */}
      {!imgFailed ? (
        <img
          src={LOADING_BG_URL}
          alt="Winter farm scene with pine tree, snow-covered hills, cow, goat, pig, sheep, and gift boxes"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      ) : (
        /* Resilient illustrated fallback gradient hills */
        <div className="absolute inset-0 bg-gradient-to-b from-[#2BA6F7] via-[#83D6FF] to-[#EEF8FF]" />
      )}

      {/* Subtle top sky contrast wash so logo pops crisply */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[42%]"
        style={{
          background:
            'linear-gradient(180deg, rgba(16, 114, 204, 0.22) 0%, rgba(16, 114, 204, 0) 100%)',
        }}
      />

      {/* Drifting Snowflakes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {SNOWFLAKES.map((flake) => (
          <span
            key={flake.id}
            className="animate-snowfall absolute rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]"
            style={{
              left: flake.left,
              top: '-16px',
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              opacity: flake.opacity,
            }}
          />
        ))}
      </div>

      {/* Upper-Center Glossy 3D Green Snow-Capped FARM DAY Logo */}
      <div className="relative z-10 flex justify-center pt-[max(2.5vh,10px)] px-4">
        <FarmDaySnowLogo />
      </div>

      {/* Funny Cartoon Chicken Peeking from Bottom-Right Corner */}
      <div className="pointer-events-none absolute bottom-[-8px] right-[-6px] z-20">
        <PeekingFunnyChicken />
      </div>

      {/* Bottom-Center Glossy Sky-Blue Framed Progress Bar + Login with Farm ID */}
      <div className="absolute inset-x-0 bottom-[max(3vh,14px)] z-20 flex flex-col items-center gap-2.5 px-6">
        {showLoginBox ? (
          <form
            onSubmit={handleSubmitLogin}
            onPointerDown={(e) => e.stopPropagation()}
            className="w-[min(86vw,380px)] rounded-2xl bg-[#FFF8E2]/98 border-[3px] border-[#784214] shadow-[0_12px_28px_rgba(9,35,68,0.55)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-display text-[15px] font-bold text-[#4E280A]">
                <KeyRound className="w-4 h-4 text-[#B8680B]" />
                <span>Login with Farm ID</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowLoginBox(false);
                  setLoginError(null);
                }}
                aria-label="Cancel Farm ID login"
                className="w-7 h-7 rounded-lg bg-[#F2E2BD] border border-[#C49E5A] flex items-center justify-center text-[#5C2E0B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={farmIdInput}
                onChange={(e) => {
                  setFarmIdInput(e.target.value.toUpperCase());
                  if (loginError) setLoginError(null);
                }}
                placeholder="e.g. FD-1049"
                autoFocus
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border-2 border-[#C49E5A] text-[13.5px] font-extrabold text-[#4E280A] uppercase tracking-wider outline-none focus:border-[#D98218]"
              />
              <button
                type="submit"
                disabled={loginBusy || !farmIdInput.trim()}
                className="game-btn px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#72DF47] to-[#2F9E22] border-2 border-[#195E10] text-white text-[12.5px] font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {loginBusy ? 'Loading...' : 'Load Farm'}
              </button>
            </div>
            {loginError && (
              <div className="text-[11.5px] font-extrabold text-[#C92A2A]">{loginError}</div>
            )}
            <div className="text-[11px] font-bold text-[#7D4D1D]">
              This tab&apos;s new Farm ID: <span className="font-black text-[#4E280A]">{currentFarmId}</span>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-2.5 flex-wrap justify-center">
            <span className="px-3 py-1 rounded-xl bg-[#0E4378]/78 border border-[#8FE4FF]/70 text-white text-[11.5px] font-extrabold tracking-wide shadow">
              Farm ID: {currentFarmId}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playClick();
                setShowLoginBox(true);
              }}
              className="game-btn flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FFF6DC]/95 border-2 border-[#784214] text-[#4E280A] text-[11.5px] font-extrabold shadow cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#B8680B]" />
              <span>Login with Farm ID</span>
            </button>
          </div>
        )}

        <div
          className="relative w-[min(64vw,430px)] h-[38px] sm:h-[44px] rounded-full p-[5px] shadow-[0_7px_16px_rgba(9,49,92,0.52),inset_0_2px_2px_rgba(255,255,255,0.85)]"
          style={{
            background: 'linear-gradient(180deg, #8FE4FF 0%, #2AA8F4 52%, #1376C9 100%)',
            border: '3px solid #0E5499',
          }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          aria-label="Loading Farm Day"
        >
          {/* Inner recessed track */}
          <div className="relative w-full h-full rounded-full overflow-hidden bg-[#0E4378]/85 shadow-[inset_0_3px_6px_rgba(5,25,52,0.65)]">
            {/* Smooth Animated Sunny Yellow Fill */}
            <div
              className="relative h-full rounded-full overflow-hidden"
              style={{
                width: `${Math.max(4, progress)}%`,
                background:
                  'linear-gradient(180deg, #FFF380 0%, #FFD426 48%, #F4A309 85%, #DC7F00 100%)',
                boxShadow: 'inset 0 2px 3px rgba(255,255,255,0.85), 0 0 12px rgba(255,212,38,0.65)',
              }}
            >
              {/* Glossy top liquid shine */}
              <div className="absolute inset-x-1 top-[2px] h-[42%] rounded-full bg-white/40" />
              {/* Sliding highlight shimmer */}
              <div className="animate-shimmer absolute inset-y-0 w-16 bg-white/35" />
            </div>

            {/* Bold White Outlined "LOADING..." Text */}
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="font-display text-[17px] sm:text-[20px] font-bold tracking-[0.09em] text-white text-outline-dark tabular-nums">
                LOADING... {Math.round(progress)}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
