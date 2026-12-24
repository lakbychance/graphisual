/// <reference types="vite/client" />

/** Whether this build includes the rework lab (`/rework-lab`): dev server and Vercel previews only (see vite.config.ts). */
declare const __REWORK_LAB__: boolean;
/** Whether this build includes the glass lab (`/liquid-lab`): dev server and Vercel previews only (see vite.config.ts). */
declare const __LIQUID_LAB__: boolean;
/** Whether this build has the Liquid theme (Settings entry and glass): dev server and Vercel previews only (see vite.config.ts). */
declare const __LIQUID_THEME__: boolean;

declare module "*.svg" {
  const content: string;
  export default content;
}

declare module "*.png" {
  const content: string;
  export default content;
}

declare module "*.jpg" {
  const content: string;
  export default content;
}
