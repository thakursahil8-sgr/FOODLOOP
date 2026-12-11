import React from 'react';

export function LeftProduceTote() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none hidden md:block absolute -left-10 lg:-left-4 xl:left-2 bottom-[130px] lg:bottom-[118px] z-10 w-[235px] lg:w-[290px] xl:w-[330px]"
    >
      <div className="relative h-[285px] lg:h-[335px] w-full">
        {/* Back layer produce emerging from tote */}
        <img
          src="/images/veg-lettuce.png"
          alt=""
          className="absolute left-[26%] top-[4%] w-[46%] drop-shadow-[0_12px_18px_rgba(0,0,0,0.35)] -rotate-6"
        />
        <img
          src="/images/veg-broccoli.png"
          alt=""
          className="absolute left-[-2%] top-[14%] w-[50%] drop-shadow-[0_14px_18px_rgba(0,0,0,0.4)] -rotate-[22deg]"
        />
        <img
          src="/images/veg-spinach.png"
          alt=""
          className="absolute right-[4%] top-[18%] w-[44%] drop-shadow-[0_12px_16px_rgba(0,0,0,0.35)] rotate-12"
        />

        {/* Front layer produce tucked inside bag rim */}
        <img
          src="/images/veg-banana.png"
          alt=""
          className="absolute left-[34%] top-[30%] w-[36%] drop-shadow-[0_10px_14px_rgba(0,0,0,0.32)] rotate-[18deg]"
        />
        <img
          src="/images/veg-chili.png"
          alt=""
          className="absolute left-[18%] top-[38%] w-[26%] drop-shadow-[0_8px_12px_rgba(0,0,0,0.3)] -rotate-[38deg]"
        />

        {/* Beige Canvas Tote Bag Foreground */}
        <svg
          viewBox="0 0 320 250"
          className="absolute bottom-0 left-0 w-full h-auto drop-shadow-[0_20px_30px_rgba(0,0,0,0.45)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <filter id="canvasTexture" x="0%" y="0%" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" result="noise" />
              <feColorMatrix type="saturate" values="0" in="noise" result="grayNoise" />
              <feBlend mode="multiply" in="SourceGraphic" in2="grayNoise" />
            </filter>
            <linearGradient id="canvasBagBody" x1="25" y1="60" x2="290" y2="250" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#dfcaa7" />
              <stop offset="48%" stopColor="#ceb38a" />
              <stop offset="100%" stopColor="#ae8f65" />
            </linearGradient>
            <linearGradient id="canvasBagRim" x1="15" y1="55" x2="305" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e8d6b7" />
              <stop offset="100%" stopColor="#c9ad84" />
            </linearGradient>
            <linearGradient id="canvasStrap" x1="0" y1="60" x2="210" y2="210" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e7d4b4" />
              <stop offset="100%" stopColor="#bfa177" />
            </linearGradient>
          </defs>

          {/* Back rim shadow */}
          <ellipse cx="160" cy="68" rx="142" ry="22" fill="#4f3d26" opacity="0.55" />

          {/* Main canvas bag body */}
          <path
            d="M14 72 C24 62, 296 62, 306 72 L292 246 L22 246 Z"
            fill="url(#canvasBagBody)"
          />

          {/* Subtle vertical canvas fold creases */}
          <path d="M90 88 C95 145, 92 195, 86 246" stroke="#9e7f57" strokeWidth="3" opacity="0.28" />
          <path d="M210 86 C204 140, 212 195, 222 246" stroke="#96774f" strokeWidth="4" opacity="0.24" />
          <path d="M148 92 C145 148, 150 198, 152 246" stroke="#f2e4cb" strokeWidth="3" opacity="0.22" />

          {/* Top stitched cuff rim */}
          <path
            d="M14 72 C55 88, 265 88, 306 72 L303 92 C262 108, 58 108, 17 92 Z"
            fill="url(#canvasBagRim)"
          />
          <path
            d="M19 88 C60 104, 260 104, 301 88"
            stroke="#9f8158"
            strokeWidth="1.2"
            strokeDasharray="4 3"
            opacity="0.65"
          />

          {/* Left canvas shoulder strap draping across front */}
          <path
            d="M28 84 C8 155, 70 220, 176 205 C215 198, 250 162, 272 90"
            stroke="url(#canvasStrap)"
            strokeWidth="20"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M28 84 C8 155, 70 220, 176 205 C215 198, 250 162, 272 90"
            stroke="#8a6d48"
            strokeWidth="22"
            strokeLinecap="round"
            fill="none"
            opacity="0.12"
          />
        </svg>
      </div>
    </div>
  );
}

export function RightProduceKraftBag() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none hidden md:block absolute -right-10 lg:-right-4 xl:right-2 bottom-[130px] lg:bottom-[118px] z-10 w-[235px] lg:w-[290px] xl:w-[330px]"
    >
      <div className="relative h-[285px] lg:h-[335px] w-full">
        {/* Back layer produce emerging from kraft bag */}
        <img
          src="/images/veg-spinach.png"
          alt=""
          className="absolute right-[10%] top-[6%] w-[46%] drop-shadow-[0_12px_18px_rgba(0,0,0,0.38)] rotate-12"
        />
        <img
          src="/images/veg-redpepper.png"
          alt=""
          className="absolute left-[4%] top-[16%] w-[48%] drop-shadow-[0_12px_18px_rgba(0,0,0,0.42)] -rotate-[62deg]"
        />
        <img
          src="/images/veg-eggplant2.png"
          alt=""
          className="absolute left-[22%] top-[14%] w-[54%] drop-shadow-[0_16px_22px_rgba(0,0,0,0.48)] -rotate-[86deg]"
        />
        <img
          src="/images/veg-minicucumber.png"
          alt=""
          className="absolute right-[12%] top-[24%] w-[46%] drop-shadow-[0_10px_14px_rgba(0,0,0,0.38)] -rotate-[76deg]"
        />
        <img
          src="/images/veg-chili.png"
          alt=""
          className="absolute right-[2%] top-[34%] w-[30%] drop-shadow-[0_8px_12px_rgba(0,0,0,0.35)] -rotate-[72deg]"
        />

        {/* Brown Kraft Paper Grocery Bag Foreground */}
        <svg
          viewBox="0 0 320 225"
          className="absolute bottom-0 right-0 w-full h-auto drop-shadow-[0_20px_30px_rgba(0,0,0,0.48)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="kraftBagBody" x1="20" y1="30" x2="305" y2="225" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a97e57" />
              <stop offset="45%" stopColor="#8d6542" />
              <stop offset="100%" stopColor="#6c492d" />
            </linearGradient>
            <linearGradient id="kraftFoldShade" x1="0" y1="25" x2="0" y2="225" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5c3d24" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#3c2614" stopOpacity="0.1" />
            </linearGradient>
          </defs>

          {/* Deep bag interior shadow */}
          <ellipse cx="165" cy="36" rx="142" ry="18" fill="#3a2413" opacity="0.72" />

          {/* Crinkled top kraft rim & bag front */}
          <path
            d="M14 42 L42 34 L74 44 L106 32 L144 43 L182 31 L220 42 L258 33 L296 42 L310 225 L16 225 Z"
            fill="url(#kraftBagBody)"
          />

          {/* Subtle paper crinkle highlights & folds */}
          <path d="M74 44 L86 225" stroke="#5c3d24" strokeWidth="2.5" opacity="0.28" />
          <path d="M144 43 L152 225" stroke="#c89e75" strokeWidth="2.5" opacity="0.22" />
          <path d="M220 42 L208 225" stroke="#53361f" strokeWidth="3" opacity="0.3" />
          <path d="M14 42 L68 58 L16 225 Z" fill="url(#kraftFoldShade)" opacity="0.45" />
        </svg>
      </div>
    </div>
  );
}
