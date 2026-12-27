/// <reference types="vite/client" />
/** Set at build time: true in the game-portal builds (Playgama and CrazyGames), false for YouTube Playables. */
declare const __PORTAL__: boolean;
/** Set at build time: true only in the CrazyGames build (`npm run build:crazygames`). */
declare const __CRAZYGAMES__: boolean;
